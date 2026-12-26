import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { EMAIL_DUENO, sendEmail, sendNotificationEmail, type AdjuntoEmail } from "@/lib/email";
import { BUCKET, NOMBRE_CORTO, admiteDecision, estadoEfectivo, otpCoincide, registrarEvento, resolverToken, sha256, sitio, textoConsentimiento } from "@/lib/docs-clientes/core";
import { mailAvisoInterno, mailConstancia } from "@/lib/docs-clientes/emails";
import { asegurarLeadDeReserva, volcarSenaEnLead } from "@/lib/docs-clientes/sena-lead";
import { generarPdfDocumento } from "@/lib/docs-clientes/pdf";

export const maxDuration = 60;

export const runtime = "nodejs";

/** El cliente acepta o rechaza la reserva, validando el código que le llegó por mail. */
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const rate = await checkRateLimit(request, "doc-cliente-decision", 10, 900);
  if (!rate.success) return NextResponse.json({ error: "Demasiados intentos. Esperá unos minutos." }, { status: 429 });
  const { token } = await params;
  const body = (await request.json().catch(() => null)) as { codigo?: string; decision?: string; consentimiento?: boolean; motivo?: string; firma?: string } | null;
  const decision = body?.decision === "aceptado" ? "aceptado" : body?.decision === "rechazado" ? "rechazado" : null;
  const codigo = String(body?.codigo ?? "").replace(/\D/g, "");
  if (!decision) return NextResponse.json({ error: "Elegí aceptar o rechazar." }, { status: 400 });
  if (!body?.consentimiento) return NextResponse.json({ error: "Tenés que marcar la casilla de confirmación." }, { status: 400 });
  if (codigo.length !== 6) return NextResponse.json({ error: "Ingresá el código de 6 dígitos que te llegó por mail." }, { status: 400 });
  // Firma manuscrita (dibujada con el dedo o el mouse): obligatoria para aceptar.
  const firmaB64 = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(body?.firma ?? ""))?.[1] ?? null;
  const firmaPng = firmaB64 ? Buffer.from(firmaB64, "base64") : null;
  if (decision === "aceptado" && (!firmaPng || firmaPng.length < 800 || firmaPng.length > 400_000)) {
    return NextResponse.json({ error: "Firmá dentro del recuadro para aceptar." }, { status: 400 });
  }

  const admin = await getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "No disponible." }, { status: 503 });
  const acceso = await resolverToken(admin, token);
  if (!acceso.ok) return NextResponse.json({ error: "El enlace no es válido o venció." }, { status: 404 });
  const { doc } = acceso;
  const estado = estadoEfectivo(doc);
  if (!admiteDecision(doc.tipo) || !doc.aceptaHabilitada || (estado !== "emitido" && estado !== "enviado")) {
    return NextResponse.json({ error: `Esta ${NOMBRE_CORTO[doc.tipo]} ya no admite aceptación o rechazo online.` }, { status: 409 });
  }

  const { data: otp } = await admin
    .from("doc_otp")
    .select("*")
    .eq("documento_id", doc.id)
    .is("usado_en", null)
    .gt("vence_en", new Date().toISOString())
    .order("creado_en", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!otp) return NextResponse.json({ error: "El código venció o no existe. Pedí uno nuevo." }, { status: 400 });
  if (Number(otp.intentos) >= 5) return NextResponse.json({ error: "Demasiados intentos con ese código. Pedí uno nuevo." }, { status: 429 });
  if (!otpCoincide(doc.id, codigo, String(otp.codigo_hash))) {
    await admin.from("doc_otp").update({ intentos: Number(otp.intentos) + 1 }).eq("id", otp.id);
    await registrarEvento(admin, doc.id, "codigo_fallido", { intento: Number(otp.intentos) + 1 }, "cliente");
    return NextResponse.json({ error: "El código no es correcto." }, { status: 400 });
  }

  const ahora = new Date().toISOString();
  // Se marca el código como usado y se cambia el estado solo si seguía pendiente (evita dobles decisiones).
  const { data: usado } = await admin.from("doc_otp").update({ usado_en: ahora }).eq("id", otp.id).is("usado_en", null).select("id").maybeSingle();
  if (!usado) return NextResponse.json({ error: "Ese código ya se usó." }, { status: 409 });
  const { data: actualizado } = await admin
    .from("doc_emitidos")
    .update({ estado: decision })
    .eq("id", doc.id)
    .in("estado", ["emitido", "enviado"])
    .select("id")
    .maybeSingle();
  if (!actualizado) return NextResponse.json({ error: "El documento ya tenía una decisión registrada." }, { status: 409 });

  const motivo = String(body?.motivo ?? "").trim().slice(0, 500) || null;
  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || request.headers.get("x-real-ip") || null;
  await admin.from("doc_decisiones").insert({
    documento_id: doc.id,
    decision,
    version: doc.version,
    pdf_sha256: doc.pdfSha256,
    email_verificado: otp.enviado_a,
    consentimiento: textoConsentimiento(doc.numero, doc.version, doc.pdfSha256, decision, doc.tipo),
    motivo,
    ip,
    user_agent: (request.headers.get("user-agent") ?? "").slice(0, 300),
    creado_en: ahora,
    firma_png: decision === "aceptado" && firmaB64 ? firmaB64 : null,
  });

  // PDF con la firma del cliente estampada en su lugar de firma.
  let pdfFirmado: Buffer | null = null;
  if (decision === "aceptado" && firmaPng && doc.pdfPath) {
    try {
      pdfFirmado = await generarPdfDocumento(doc, { png: firmaPng, fecha: ahora, email: otp.enviado_a ?? null, ip, userAgent: request.headers.get("user-agent") });
      const ruta = doc.pdfPath.replace(/\.pdf$/i, "") + "-firmado.pdf";
      const { error: eUp } = await admin.storage.from(BUCKET).upload(ruta, pdfFirmado, { contentType: "application/pdf", upsert: true });
      if (eUp) throw eUp;
      await admin.from("doc_emitidos").update({ pdf_firmado_path: ruta }).eq("id", doc.id);
      await registrarEvento(admin, doc.id, "pdf_firmado", { ruta }, "sistema");
    } catch (err) {
      console.error("No se pudo generar el PDF firmado", err);
      pdfFirmado = null;
    }
  }
  await registrarEvento(admin, doc.id, decision === "aceptado" ? "cliente_acepto" : "cliente_rechazo", { motivo, ip }, "cliente");

  // Reserva aceptada: el cliente pasa al CRM como cliente nuevo en "Reservado" (se crea la ficha si no existía).
  let enCrm = false;
  if (decision === "aceptado" && doc.tipo === "autorizacion_venta") {
    // Autorización firmada: la tasación de origen pasa a "Autorización firmada".
    const tasacionId = (doc.datos as { tasacionId?: string | null }).tasacionId;
    if (tasacionId) await admin.from("tasaciones").update({ estado: "autorizada" }).eq("id", tasacionId);
  }
  if (decision === "aceptado" && doc.tipo === "reserva") {
    const leadId = await asegurarLeadDeReserva(admin, doc, "aceptada");
    if (leadId) {
      enCrm = true;
      await registrarEvento(admin, doc.id, "cliente_en_crm", { leadId, nuevo: !doc.leadId }, "sistema");
      // Si la seña ya estaba pagada antes de aceptar, se vuelca también en la ficha.
      if (doc.pagoEstado === "abonado" && !doc.leadId) {
        await volcarSenaEnLead(admin, { ...doc, leadId }, {
          importe: doc.pagoMonto,
          medio: (["mercadopago", "transferencia", "efectivo"].includes(doc.pagoMedio ?? "") ? doc.pagoMedio : "transferencia") as "mercadopago" | "transferencia" | "efectivo",
          numeroOperacion: doc.pagoMpId ?? null,
        });
      }
    }
  }

  const link = `${sitio()}/cliente/documentos/${token}`;
  try {
    if (doc.clienteEmail) {
      const c = mailConstancia(doc, decision, { fecha: ahora, hash: doc.pdfSha256, motivo, link });
      await sendEmail(
        doc.clienteEmail,
        c.asunto,
        c.html,
        pdfFirmado ? [{ filename: `${doc.numero}-firmado.pdf`, content: pdfFirmado.toString("base64") }] : undefined
      );
      await registrarEvento(admin, doc.id, "constancia_enviada", { a: doc.clienteEmail }, "sistema");
    }
  } catch (err) {
    console.error("No se pudo enviar la constancia", err);
  }
  // Copia para el archivo de la inmobiliaria: aviso + evidencia completa de la firma electrónica
  // (PDF original y firmado, firma manuscrita, IP completa, dispositivo, huellas SHA-256 e historial).
  const userAgent = (request.headers.get("user-agent") ?? "").slice(0, 300);
  const textoCons = textoConsentimiento(doc.numero, doc.version, doc.pdfSha256, decision, doc.tipo);
  const fechaAr = new Date(ahora).toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" });
  const esc = (v: unknown) => String(v ?? "—").replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const adjuntos: AdjuntoEmail[] = [];
  let shaOriginal: string | null = null;
  let shaFirmado: string | null = null;
  const shaFirma = decision === "aceptado" && firmaPng ? sha256(firmaPng) : null;
  try {
    if (doc.pdfPath) {
      const { data: orig } = await admin.storage.from(BUCKET).download(doc.pdfPath);
      if (orig) {
        const b = Buffer.from(await orig.arrayBuffer());
        shaOriginal = sha256(b);
        adjuntos.push({ filename: `${doc.numero}-original.pdf`, content: b.toString("base64") });
      }
    }
    if (pdfFirmado) {
      shaFirmado = sha256(pdfFirmado);
      adjuntos.push({ filename: `${doc.numero}-firmado.pdf`, content: pdfFirmado.toString("base64") });
    }
    if (shaFirma && firmaPng) adjuntos.push({ filename: `${doc.numero}-firma-manuscrita.png`, content: firmaPng.toString("base64") });
    const { data: eventos } = await admin
      .from("doc_eventos")
      .select("tipo, detalle, actor, creado_en")
      .eq("documento_id", doc.id)
      .order("creado_en", { ascending: true });
    const evidencia = {
      documento: { numero: doc.numero, tipo: doc.tipo, version: doc.version, codigoVerificacion: doc.codigoVerificacion, emitidoEn: doc.emitidoEn, emitidoPor: doc.emitidoPorEmail },
      cliente: { nombre: doc.clienteNombre, dni: doc.clienteDni, email: doc.clienteEmail, telefono: doc.clienteTelefono },
      decision,
      fechaHoraUtc: ahora,
      fechaHoraArgentina: fechaAr,
      identidad: { metodo: "Código de un solo uso (OTP) enviado por mail", emailVerificado: otp.enviado_a, otpId: otp.id, otpEmitido: otp.creado_en, intentosFallidos: Number(otp.intentos) },
      conexion: { ip, userAgent, linkId: acceso.linkId },
      consentimiento: textoCons,
      motivo,
      huellasSha256: { pdfEmitidoRegistrado: doc.pdfSha256, pdfOriginalAdjunto: shaOriginal, pdfFirmadoAdjunto: shaFirmado, firmaManuscritaPng: shaFirma },
      verificacion: `${sitio()}/verificar`,
      historial: eventos ?? [],
    };
    adjuntos.push({ filename: `${doc.numero}-evidencia-firma.json`, content: Buffer.from(JSON.stringify(evidencia, null, 2)).toString("base64") });
  } catch (err) {
    console.error("No se pudo armar la evidencia completa", err);
  }
  const filaEv = (k: string, v: unknown) => `<tr><td style="padding:4px 10px 4px 0;color:#666;vertical-align:top">${k}</td><td style="padding:4px 0;font-family:monospace;font-size:12px;word-break:break-all">${esc(v)}</td></tr>`;
  const tablaEvidencia = `<h3 style="margin:16px 0 6px">Evidencia de la firma electrónica</h3>
    <table style="border-collapse:collapse;font-size:13px">
      ${filaEv("Fecha y hora", `${fechaAr} hs (Argentina) · ${ahora} UTC`)}
      ${filaEv("Decisión", decision === "aceptado" ? "ACEPTÓ / FIRMÓ" : "RECHAZÓ")}
      ${filaEv("Email verificado (código)", otp.enviado_a)}
      ${filaEv("Dirección IP", ip)}
      ${filaEv("Dispositivo / navegador", userAgent)}
      ${filaEv("Huella PDF emitido (SHA-256)", doc.pdfSha256)}
      ${filaEv("Huella PDF firmado (SHA-256)", shaFirmado)}
      ${filaEv("Huella firma manuscrita (SHA-256)", shaFirma)}
      ${filaEv("Código de verificación", doc.codigoVerificacion)}
      ${filaEv("Consentimiento", textoCons)}
    </table>
    <p style="color:#666;font-size:12px">Adjuntos: PDF original, PDF firmado, firma manuscrita (PNG) y archivo de evidencia con el historial completo. Guardá este mail como archivo.</p>`;
  try {
    const m = mailAvisoInterno(
      decision === "aceptado" ? `✅ El cliente ACEPTÓ la ${NOMBRE_CORTO[doc.tipo]}` : `❌ El cliente RECHAZÓ la ${NOMBRE_CORTO[doc.tipo]}`,
      doc,
      [
        motivo ? `<p><b>Motivo:</b> ${motivo.replace(/</g, "&lt;")}</p>` : "",
        enCrm ? `<p>📋 El cliente ${doc.leadId ? "pasó" : "se cargó"} en el CRM en la etapa <b>Reservado</b>: <a href="${sitio()}/admin/crm">abrir CRM</a>.</p>` : "",
        tablaEvidencia,
      ].join("")
    );
    const r = await sendEmail(EMAIL_DUENO, m.asunto, m.html, adjuntos.length ? adjuntos : undefined);
    if ("skipped" in r && r.skipped) await sendNotificationEmail(m.asunto, m.html);
    await registrarEvento(admin, doc.id, "evidencia_archivada", { a: EMAIL_DUENO, adjuntos: adjuntos.map((a) => a.filename) }, "sistema");
  } catch (err) {
    console.error("No se pudo enviar la copia con evidencia", err);
    // Si falló con adjuntos, al menos llega el aviso con la tabla de evidencia (los PDF quedan en el panel).
    try {
      const m = mailAvisoInterno(decision === "aceptado" ? `✅ El cliente ACEPTÓ la ${NOMBRE_CORTO[doc.tipo]}` : `❌ El cliente RECHAZÓ la ${NOMBRE_CORTO[doc.tipo]}`, doc, tablaEvidencia);
      await sendNotificationEmail(m.asunto, m.html);
    } catch {}
  }
  return NextResponse.json({ ok: true, decision, fecha: ahora });
}
