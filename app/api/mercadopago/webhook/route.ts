import { volcarSenaEnLead } from "@/lib/docs-clientes/sena-lead";
import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { getPaymentClient, isMercadoPagoConfigured } from "@/lib/mercadopago";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { sendEmail, sendNotificationEmail } from "@/lib/email";
import { generarComprobantePdf } from "@/lib/pdf-comprobante";
import { registrarActividadSistema } from "@/lib/admin/activity";
import { enviarEventoConversion } from "@/lib/meta-capi";
import { mapDoc, monto as montoDoc, registrarEvento as registrarEventoDoc } from "@/lib/docs-clientes/core";
import { mailAvisoInterno, mailPagoReservaRecibido } from "@/lib/docs-clientes/emails";

export const runtime = "nodejs";

const WEBHOOK_SECRET = process.env.MERCADOPAGO_WEBHOOK_SECRET;

// Estados en los que todavía tiene sentido avanzar automáticamente a "pago_confirmado"
// al confirmarse el pago; si el lead ya avanzó más allá (por ejemplo el equipo ya lo
// pasó a firma), no lo retrocedemos.
const ESTADOS_ANTERIORES_A_PAGO = ["nuevo", "contactado", "visita_programada", "visita_realizada", "reservado"];

function firmaValida(request: Request, dataId: string): boolean {
  if (!WEBHOOK_SECRET) return false;

  const firmaHeader = request.headers.get("x-signature");
  const requestId = request.headers.get("x-request-id");
  if (!firmaHeader || !requestId) return false;

  const partes = Object.fromEntries(
    firmaHeader.split(",").map((par) => {
      const [clave, valor] = par.split("=");
      return [clave?.trim(), valor?.trim()];
    })
  );
  const ts = partes.ts;
  const v1 = partes.v1;
  if (!ts || !v1) return false;

  const manifest = `id:${dataId.toLowerCase()};request-id:${requestId};ts:${ts};`;
  const esperada = crypto.createHmac("sha256", WEBHOOK_SECRET).update(manifest).digest("hex");

  const a = Buffer.from(esperada);
  const b = Buffer.from(v1);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  if (!isMercadoPagoConfigured() || !WEBHOOK_SECRET) {
    return NextResponse.json({ error: "Mercado Pago no está configurado" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  let payload: { data?: { id?: string }; type?: string } = {};
  try {
    payload = await request.json();
  } catch {
    // Algunas notificaciones de MP llegan sin body, solo con query params.
  }

  const dataId = searchParams.get("data.id") ?? payload.data?.id;
  const tipo = searchParams.get("type") ?? payload.type;

  if (tipo !== "payment" || !dataId) {
    return NextResponse.json({ ok: true });
  }

  if (!firmaValida(request, dataId)) {
    return NextResponse.json({ error: "Firma inválida" }, { status: 401 });
  }

  const paymentClient = getPaymentClient();
  if (!paymentClient) return NextResponse.json({ ok: true });

  try {
    const payment = await paymentClient.get({ id: dataId });

    if (payment.status !== "approved") {
      return NextResponse.json({ ok: true });
    }

    const leadId = payment.external_reference;
    if (!leadId) return NextResponse.json({ ok: true });

    // Pago de una reserva emitida desde "Reservas y certificados": external_reference = "docres:<id>".
    if (leadId.startsWith("docres:")) {
      await registrarPagoReservaMp(leadId.slice(7), String(payment.id ?? dataId), Number(payment.transaction_amount ?? 0));
      return NextResponse.json({ ok: true });
    }

    // Pago de un alquiler (administración de alquileres): external_reference = "alq:<id del mes>".
    if (leadId.startsWith("alq:")) {
      await registrarPagoAlquilerMp(leadId.slice(4), String(payment.id ?? dataId), Number(payment.transaction_amount ?? 0));
      return NextResponse.json({ ok: true });
    }

    const supabase = await getSupabaseAdminClient();
    if (!supabase) return NextResponse.json({ ok: true });

    const { data: lead } = await supabase
      .from("leads")
      .select(
        "nombre, apellido, dni, email, telefono, estado, manzana, pago_confirmado_en, proyectos(nombre), lead_lotes(lotes(numero, superficie_m2))"
      )
      .eq("id", leadId)
      .maybeSingle();

    if (!lead || lead.pago_confirmado_en) {
      // Ya procesado antes (Mercado Pago puede reenviar la misma notificación) o el lead no existe.
      return NextResponse.json({ ok: true });
    }

    const importe = payment.transaction_amount ?? 0;
    const ahora = new Date().toISOString();

    const nuevoEstado = ESTADOS_ANTERIORES_A_PAGO.includes(lead.estado) ? "pago_confirmado" : lead.estado;

    await supabase
      .from("leads")
      .update({
        pago_confirmado_en: ahora,
        pago_mercadopago_id: String(dataId),
        numero_transaccion: String(dataId),
        importe_cobrado: importe,
        estado: nuevoEstado,
        actualizado_en: ahora,
      })
      .eq("id", leadId);

    // Gastos y flujo de caja: la seña entra como ingreso.
    {
      const { sincronizarSenaLead } = await import("@/lib/caja-auto");
      await sincronizarSenaLead(supabase, leadId, { monto: Number(importe) || 0, moneda: "ARS", medio: "mercadopago" });
    }

    // Facturación ARCA de la seña pagada por Mercado Pago (borrador o emitida según configuración).
    {
      const { registrarCobroFacturable } = await import("@/lib/arca/facturas");
      await registrarCobroFacturable(supabase, {
        origen: "sena",
        origenRef: `sena-lead:${leadId}`,
        leadId,
        receptor: { nombre: `${lead.apellido ?? ""} ${lead.nombre}`.trim(), dni: lead.dni, email: lead.email, telefono: lead.telefono },
        moneda: "PES",
        importe: Number(importe) || 0,
        descripcion: "Seña / reserva",
        detalle: `${(lead.proyectos as unknown as { nombre: string } | null)?.nombre ?? ""}${lead.manzana ? ` · Mz. ${lead.manzana}` : ""} · Pago MP ${dataId}`,
        medioPago: "mercadopago",
      });
    }

    const lotes = ((lead.lead_lotes ?? []) as unknown as { lotes: { numero: string; superficie_m2: number } | null }[])
      .map((ll) => ll.lotes)
      .filter((l): l is { numero: string; superficie_m2: number } => l !== null)
      .map((l) => ({ numero: l.numero, superficieM2: l.superficie_m2 }));

    const proyectoNombre = (lead.proyectos as unknown as { nombre: string } | null)?.nombre ?? "";
    const nombreCompleto = `${lead.nombre} ${lead.apellido ?? ""}`.trim();

    await registrarActividadSistema("confirmar-pago", "lead", leadId, {
      ...(lead.manzana ? { manzana: lead.manzana } : {}),
      ...(lotes.length > 0 ? { lote: lotes.map((l) => l.numero).join(", ") } : {}),
      pagoId: String(dataId),
      importe,
    });

    try {
      await enviarEventoConversion({
        nombreEvento: "Purchase",
        email: lead.email,
        telefono: lead.telefono,
        valor: importe,
        moneda: "ARS",
      });
    } catch (err) {
      console.error("No se pudo enviar el evento de conversión a Meta", err);
    }

    try {
      const comprobante = await generarComprobantePdf({
        nombreCliente: nombreCompleto,
        dni: lead.dni ?? "",
        email: lead.email,
        telefono: lead.telefono,
        proyectoNombre,
        manzana: lead.manzana ?? "",
        lotes,
        importeArs: importe,
        pagoId: String(dataId),
        fecha: new Date(),
      });

      await sendEmail(
        lead.email,
        `Confirmamos tu pago — ${proyectoNombre}`,
        `<h2>¡Pago confirmado, ${lead.nombre}!</h2>
         <p style="color: #333;">Recibimos correctamente el pago de tu seña. Adjuntamos el comprobante.</p>
         <p style="margin: 16px 0 4px; color: #333;"><b>PROYECTO:</b> ${proyectoNombre}</p>
         <p style="margin: 0 0 4px; color: #333;"><b>MANZANA:</b> ${lead.manzana ?? ""}</p>
         <p style="margin: 0 0 4px; color: #333;"><b>LOTES:</b> ${lotes.map((l) => `Lote ${l.numero} (${l.superficieM2} m²)`).join(", ")}</p>
         <p style="margin: 0 0 4px; color: #333;"><b>Importe abonado:</b> $ ${importe.toLocaleString("es-AR")}</p>
         <p style="margin: 16px 0 4px; color: #333;">Nuestro equipo se va a comunicar para coordinar los próximos pasos de la operación.</p>`,
        [{ filename: "comprobante.pdf", content: comprobante.toString("base64") }]
      );
    } catch (err) {
      console.error("No se pudo generar/enviar el comprobante de pago", err);
    }

    try {
      await sendNotificationEmail(
        `Pago confirmado: ${nombreCompleto}`,
        `<h2>Pago de seña confirmado</h2>
         <ul>
           <li><b>Cliente:</b> ${nombreCompleto}</li>
           <li><b>Proyecto:</b> ${proyectoNombre}</li>
           <li><b>Importe:</b> $ ${importe.toLocaleString("es-AR")}</li>
           <li><b>ID de pago:</b> ${dataId}</li>
         </ul>`
      );
    } catch (err) {
      console.error("No se pudo enviar el email de notificación de pago", err);
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Error procesando webhook de Mercado Pago", err);
    return NextResponse.json({ ok: true });
  }
}


/** Registra (una sola vez) el pago de un mes de alquiler hecho por Mercado Pago y avisa por mail. */
async function registrarPagoAlquilerMp(cuotaId: string, pagoId: string, monto: number) {
  const supabase = await getSupabaseAdminClient();
  if (!supabase) return;
  const { data: cuota } = await supabase
    .from("alq_cuotas")
    .select("id, periodo, pagado_en, recibo_numero, mp_pago_id, alq_contratos(direccion, inquilino:alq_personas!alq_contratos_inquilino_id_fkey(nombre, email, token))")
    .eq("id", cuotaId)
    .maybeSingle();
  if (!cuota || cuota.pagado_en || cuota.mp_pago_id === pagoId) return;

  let recibo = cuota.recibo_numero as number | null;
  if (!recibo) {
    const { data: nro } = await supabase.rpc("alq_siguiente_recibo");
    recibo = nro ? Number(nro) : null;
  }
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
  await supabase
    .from("alq_cuotas")
    .update({ pagado_en: hoy, pagado_monto: monto, medio_pago: "mercadopago", mp_pago_id: pagoId, recibo_numero: recibo })
    .eq("id", cuotaId)
    .is("pagado_en", null);
  await registrarActividadSistema("cobrar", "alquiler_cuota", cuotaId, { monto, medio: "mercadopago", pagoId });

  const contrato = cuota.alq_contratos as unknown as { direccion: string; inquilino: { nombre: string; email: string | null; token: string } } | null;
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://matulotes.app").replace(/\/+$/, "");
  const periodo = String(cuota.periodo).slice(0, 7);
  try {
    await sendNotificationEmail(
      `Alquiler cobrado por Mercado Pago: ${contrato?.direccion ?? ""} (${periodo})`,
      `<p>${contrato?.inquilino?.nombre ?? "El inquilino"} pagó el alquiler de ${periodo} de <b>${contrato?.direccion ?? ""}</b> por Mercado Pago: $ ${monto.toLocaleString("es-AR")}.</p>
       <p><a href="${site}/admin/alquileres">Ver en el panel → Administración de alquileres</a></p>`
    );
    if (contrato?.inquilino?.email) {
      await sendEmail(
        contrato.inquilino.email,
        `Recibimos tu pago del alquiler (${periodo})`,
        `<p>Hola ${contrato.inquilino.nombre}, recibimos tu pago del alquiler de ${periodo} de ${contrato.direccion}: $ ${monto.toLocaleString("es-AR")}.</p>
         <p><a href="${site}/api/alquileres/recibo/${cuotaId}?t=${contrato.inquilino.token}">Descargar recibo</a> · <a href="${site}/mi-alquiler/${contrato.inquilino.token}">Ver mi cuenta</a></p>`
      );
    }
  } catch (err) {
    console.error("No se pudo avisar el pago del alquiler", err);
  }
}

/** Marca como abonada una reserva de "Reservas y certificados" (idempotente: MP puede reenviar el aviso). */
async function registrarPagoReservaMp(docId: string, pagoId: string, importe: number) {
  const supabase = await getSupabaseAdminClient();
  if (!supabase) return;
  const { data: actualizado } = await supabase
    .from("doc_emitidos")
    .update({ pago_estado: "abonado", pago_mp_id: pagoId, pago_monto: importe, pago_medio: "mercadopago", pago_en: new Date().toISOString() })
    .eq("id", docId)
    .or("pago_estado.is.null,pago_estado.eq.pendiente")
    .select("*")
    .maybeSingle();
  if (!actualizado) return; // ya estaba abonada o no existe
  const doc = mapDoc(actualizado);
  await registrarEventoDoc(supabase, docId, "pago_mp_aprobado", { pagoId, importe }, "mercadopago");
  if (await volcarSenaEnLead(supabase, doc, { importe, medio: "mercadopago", numeroOperacion: pagoId, mpId: pagoId })) {
    await registrarEventoDoc(supabase, docId, "sena_en_crm", { pagoId, importe }, "mercadopago");
  }
  const importeTxt = montoDoc(importe, "ARS");
  try {
    if (doc.clienteEmail) {
      const m = mailPagoReservaRecibido(doc, importeTxt);
      await sendEmail(doc.clienteEmail, m.asunto, m.html);
    }
    const aviso = mailAvisoInterno("💰 Reserva pagada por Mercado Pago", doc, `<p><b>Importe:</b> ${importeTxt} · Pago N.º ${pagoId}</p>`);
    await sendNotificationEmail(aviso.asunto, aviso.html);
  } catch (err) {
    console.error("No se pudo avisar el pago de la reserva", err);
  }
}
