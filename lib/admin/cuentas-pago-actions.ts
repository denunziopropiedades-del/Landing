"use server";

import { revalidatePath } from "next/cache";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { requireRole, AdminActionError } from "@/lib/admin/auth";
import { registrarActividad } from "@/lib/admin/activity";
import { filaACuenta, type CuentaPago } from "@/lib/cuentas-pago";

type Resultado<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const FALTA_TABLA = "Falta crear la tabla: corré sql-cuentas-pago.sql en Supabase → SQL Editor.";

function fail(err: unknown): { ok: false; error: string } {
  if (err instanceof AdminActionError) return { ok: false, error: err.message };
  console.error(err);
  return { ok: false, error: "Ocurrió un error inesperado. Intentá nuevamente." };
}

export async function guardarCuentaPagoAction(datos: {
  id?: string;
  proyectoId: string | null;
  moneda: string;
  titular: string;
  banco: string;
  cbu: string;
  alias: string;
  cuit: string;
}): Promise<Resultado<{ cuenta: CuentaPago }>> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const cbu = datos.cbu.replace(/\s/g, "");
    if (!datos.titular.trim()) return { ok: false, error: "Falta el titular de la cuenta." };
    if (!/^\d{22}$/.test(cbu)) return { ok: false, error: "El CBU/CVU tiene que tener 22 números." };
    const fila = {
      proyecto_id: datos.proyectoId || null,
      moneda: datos.moneda === "ARS" ? "ARS" : "USD",
      titular: datos.titular.trim(),
      banco: datos.banco.trim() || null,
      cbu,
      alias: datos.alias.trim() || null,
      cuit: datos.cuit.trim() || null,
    };
    const q = datos.id
      ? admin.from("cuentas_pago").update(fila).eq("id", datos.id).select("*").single()
      : admin.from("cuentas_pago").insert(fila).select("*").single();
    const { data, error } = await q;
    if (error) {
      if (/cuentas_pago/.test(error.message)) return { ok: false, error: FALTA_TABLA };
      throw new Error(error.message);
    }
    await registrarActividad(actor, datos.id ? "actualizar" : "crear", "cuenta_pago", data.id, {
      titular: fila.titular,
      moneda: fila.moneda,
    });
    revalidatePath("/admin/cobranzas");
    return { ok: true, cuenta: filaACuenta(data) };
  } catch (err) {
    return fail(err);
  }
}

export async function borrarCuentaPagoAction(id: string): Promise<Resultado> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin.from("cuentas_pago").delete().eq("id", id);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "eliminar", "cuenta_pago", id);
    revalidatePath("/admin/cobranzas");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}
