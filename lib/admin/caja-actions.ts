"use server";

import { revalidatePath } from "next/cache";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { getPerfilActual, requireRole, AdminActionError } from "@/lib/admin/auth";
import { registrarActividad } from "@/lib/admin/activity";
import {
  CATEGORIAS_POR_TIPO,
  MEDIOS_CAJA,
  TIPOS_MOVIMIENTO,
  mapMovimientoCaja,
  type MovimientoCaja,
  type TipoMovimiento,
} from "@/lib/caja";

type Resultado = { ok: true } | { ok: false; error: string };

function fail(err: unknown): { ok: false; error: string } {
  if (err instanceof AdminActionError) return { ok: false, error: err.message };
  if (err instanceof Error && /caja_movimientos/.test(err.message)) {
    return { ok: false, error: "Falta crear la tabla: corré sql-caja.sql en Supabase → SQL Editor." };
  }
  console.error(err);
  return { ok: false, error: "Ocurrió un error inesperado. Intentá nuevamente." };
}

export type DatosMovimiento = {
  fecha: string;
  tipo: string;
  categoria: string;
  monto: string;
  moneda: string;
  medio: string;
  concepto: string;
  notas: string;
  proyectoId: string;
};

/** Valida y arma la fila para guardar. */
function armarFila(d: DatosMovimiento) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.fecha)) throw new AdminActionError("Elegí una fecha válida.");
  if (!TIPOS_MOVIMIENTO.some((t) => t.value === d.tipo)) throw new AdminActionError("Elegí el tipo de movimiento.");
  const tipo = d.tipo as TipoMovimiento;
  const categoria = d.categoria.trim().slice(0, 80);
  if (!categoria) throw new AdminActionError("Elegí una categoría.");
  // Acepta "150000", "150.000" o "150.000,50"
  const limpio = d.monto.trim().includes(",") ? d.monto.trim().replace(/\./g, "").replace(",", ".") : d.monto.trim();
  const monto = Number(limpio);
  if (!Number.isFinite(monto) || monto <= 0) throw new AdminActionError("Ingresá un monto mayor a cero.");
  const medio = MEDIOS_CAJA.some((m) => m.value === d.medio) ? d.medio : null;
  return {
    fecha: d.fecha,
    tipo,
    categoria: tipo === "extraccion" ? CATEGORIAS_POR_TIPO.extraccion[0] : categoria,
    monto: Math.round(monto * 100) / 100,
    moneda: d.moneda === "USD" ? "USD" : "ARS",
    medio,
    concepto: d.concepto.trim().slice(0, 300) || null,
    notas: d.notas.trim().slice(0, 2000) || null,
    proyecto_id: d.proyectoId || null,
  };
}

/** Todos los movimientos (más nuevos primero). faltaTabla = todavía no se corrió sql-caja.sql. */
export async function getMovimientosCaja(): Promise<{ movimientos: MovimientoCaja[]; faltaTabla: boolean }> {
  const admin = await getSupabaseAdminClient();
  if (!admin) return { movimientos: [], faltaTabla: false };
  // Este archivo es "use server": cualquiera podría invocarlo, así que se valida el rol.
  const perfil = await getPerfilActual();
  if (!perfil || !["administrador", "supervisor"].includes(perfil.rol)) return { movimientos: [], faltaTabla: false };
  const { data, error } = await admin
    .from("caja_movimientos")
    .select("*, proyectos(nombre)")
    .order("fecha", { ascending: false })
    .order("creado_en", { ascending: false })
    .limit(10000);
  if (error) return { movimientos: [], faltaTabla: /caja_movimientos/.test(error.message) };
  return { movimientos: (data ?? []).map((f) => mapMovimientoCaja(f as Record<string, unknown>)), faltaTabla: false };
}

export async function crearMovimientoCajaAction(d: DatosMovimiento): Promise<Resultado> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const fila = armarFila(d);
    const admin = (await getSupabaseAdminClient())!;
    const { data, error } = await admin
      .from("caja_movimientos")
      .insert({ ...fila, creado_por: actor.id })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "crear", "movimiento_caja", data.id, fila);
    revalidatePath("/admin/caja");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function actualizarMovimientoCajaAction(id: string, d: DatosMovimiento): Promise<Resultado> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const fila = armarFila(d);
    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin.from("caja_movimientos").update(fila).eq("id", id);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "actualizar", "movimiento_caja", id, fila);
    revalidatePath("/admin/caja");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function eliminarMovimientoCajaAction(id: string): Promise<Resultado> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin.from("caja_movimientos").delete().eq("id", id);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "eliminar", "movimiento_caja", id);
    revalidatePath("/admin/caja");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}
