// Movimientos automáticos de "Gastos y flujo de caja": señas/reservas y honorarios
// que se cobran desde el sistema entran solos como ingresos. Cada uno tiene un
// origen_ref único, así al cambiar el cobro se actualiza la misma fila (no se duplica)
// y al anularlo se borra. Nunca lanzan: un problema acá no frena el cobro.
import type { SupabaseClient } from "@supabase/supabase-js";

type Moneda = "ARS" | "USD";

const hoyAr = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());

const MEDIOS = ["efectivo", "transferencia", "mercado_pago", "tarjeta", "cheque"];
function medioCaja(m: string | null | undefined): string | null {
  if (!m) return null;
  const v = m.toLowerCase().replace(/\s+/g, "_");
  if (v === "mercadopago" || v === "mp") return "mercado_pago";
  if (v.startsWith("transf")) return "transferencia";
  return MEDIOS.includes(v) ? v : null;
}

/** Crea o actualiza el ingreso automático (si monto ≤ 0, lo borra). Conserva la fecha original al actualizar. */
export async function sincronizarIngresoCaja(
  a: SupabaseClient,
  m: {
    ref: string;
    categoria: string;
    monto: number | null | undefined;
    moneda: Moneda;
    medio?: string | null;
    concepto: string;
    leadId?: string | null;
    proyectoId?: string | null;
    fecha?: string | null;
  }
): Promise<void> {
  try {
    const monto = Math.round((Number(m.monto) || 0) * 100) / 100;
    if (!(monto > 0)) {
      await borrarIngresoCaja(a, m.ref);
      return;
    }
    const fila = {
      tipo: "ingreso",
      categoria: m.categoria,
      monto,
      moneda: m.moneda,
      medio: medioCaja(m.medio),
      concepto: m.concepto.slice(0, 300),
      lead_id: m.leadId ?? null,
      proyecto_id: m.proyectoId ?? null,
    };
    const { data: existente, error: e1 } = await a.from("caja_movimientos").select("id").eq("origen_ref", m.ref).maybeSingle();
    if (e1) throw e1;
    if (existente) {
      const { error } = await a.from("caja_movimientos").update(fila).eq("id", existente.id);
      if (error) throw error;
    } else {
      const { error } = await a.from("caja_movimientos").insert({ ...fila, origen_ref: m.ref, fecha: m.fecha || hoyAr() });
      if (error && !/duplicate key/.test(error.message)) throw error;
    }
  } catch (err) {
    console.error("No se pudo registrar el ingreso en caja", m.ref, err);
  }
}

export async function borrarIngresoCaja(a: SupabaseClient, ref: string): Promise<void> {
  try {
    await a.from("caja_movimientos").delete().eq("origen_ref", ref);
  } catch (err) {
    console.error("No se pudo borrar el ingreso de caja", ref, err);
  }
}

async function datosLead(a: SupabaseClient, leadId: string) {
  const { data } = await a
    .from("leads")
    .select("nombre, apellido, manzana, proyecto_id, importe_cobrado, medio_pago_sena, honorarios_usd, honorarios_ars, proyectos(nombre)")
    .eq("id", leadId)
    .maybeSingle();
  if (!data) return null;
  const proyecto = (data.proyectos as unknown as { nombre: string } | null)?.nombre ?? "";
  const cliente = `${data.nombre ?? ""} ${data.apellido ?? ""}`.trim();
  const detalle = [cliente, proyecto, data.manzana ? `Mz. ${data.manzana}` : ""].filter(Boolean).join(" · ");
  return { ...data, detalle };
}

/**
 * Seña / reserva de una ficha del CRM. Sin "pago", toma lo que tiene la ficha (importe cobrado en pesos).
 * Con "pago", usa ese monto y moneda (reservas en dólares).
 */
export async function sincronizarSenaLead(
  a: SupabaseClient,
  leadId: string,
  pago?: { monto: number | null; moneda: Moneda; medio?: string | null }
): Promise<void> {
  try {
    const l = await datosLead(a, leadId);
    if (!l) return;
    await sincronizarIngresoCaja(a, {
      ref: `sena-lead:${leadId}`,
      categoria: "Señas / Reservas",
      monto: pago ? pago.monto : (l.importe_cobrado as number | null),
      moneda: pago ? pago.moneda : "ARS",
      medio: pago?.medio ?? (l.medio_pago_sena as string | null),
      concepto: `Seña / reserva · ${l.detalle}`,
      leadId,
      proyectoId: l.proyecto_id as string | null,
    });
  } catch (err) {
    console.error("No se pudo sincronizar la seña en caja", err);
  }
}

/** Honorarios de la venta cargados en la ficha del CRM (en USD y/o en pesos). */
export async function sincronizarHonorariosLead(a: SupabaseClient, leadId: string): Promise<void> {
  try {
    const l = await datosLead(a, leadId);
    if (!l) return;
    for (const moneda of ["USD", "ARS"] as const) {
      await sincronizarIngresoCaja(a, {
        ref: `honorarios-lead:${leadId}:${moneda}`,
        categoria: "Honorarios",
        monto: (moneda === "USD" ? l.honorarios_usd : l.honorarios_ars) as number | null,
        moneda,
        concepto: `Honorarios venta · ${l.detalle}`,
        leadId,
        proyectoId: l.proyecto_id as string | null,
      });
    }
  } catch (err) {
    console.error("No se pudo sincronizar los honorarios en caja", err);
  }
}
