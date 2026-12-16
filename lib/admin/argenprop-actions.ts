"use server";

import { revalidatePath } from "next/cache";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { requireRole, AdminActionError } from "@/lib/admin/auth";
import { registrarActividad } from "@/lib/admin/activity";
import { actualizarPerfilInmobiliaria, argenpropConfigurado, sincronizarArgenprop, type ResultadoSync } from "@/lib/argenprop";

export type EstadoArgenprop = {
  configurado: boolean;
  avisos: { codigo: string; origen: string; refId: string; estado: string; error: string | null; sincronizadoEn: string | null }[];
};

export async function getEstadoArgenprop(): Promise<EstadoArgenprop> {
  const db = await getSupabaseAdminClient();
  const { data } = db
    ? await db.from("argenprop_avisos").select("codigo, origen, ref_id, estado, ultimo_error, sincronizado_en")
    : { data: [] as Record<string, unknown>[] };
  return {
    configurado: argenpropConfigurado(),
    avisos: (data ?? []).map((a) => ({
      codigo: a.codigo as string,
      origen: a.origen as string,
      refId: a.ref_id as string,
      estado: a.estado as string,
      error: (a.ultimo_error as string) ?? null,
      sincronizadoEn: (a.sincronizado_en as string) ?? null,
    })),
  };
}

type R = { ok: true; resultado?: ResultadoSync; aviso?: string } | { ok: false; error: string };

export async function sincronizarArgenpropAction(refId?: string): Promise<R> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const db = await getSupabaseAdminClient();
    if (!db) throw new AdminActionError("Base no disponible.");
    if (!argenpropConfigurado()) throw new AdminActionError("Falta cargar los datos de acceso de Argenprop en Vercel.");
    const resultado = await sincronizarArgenprop(db, refId);
    await registrarActividad(actor, "argenprop_sincronizar", "argenprop", refId ?? null, {
      publicados: resultado.publicados,
      actualizados: resultado.actualizados,
      errores: resultado.errores.length,
    }).catch(() => null);
    revalidatePath("/admin/propiedades");
    return { ok: true, resultado };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Error inesperado" };
  }
}

export async function actualizarPerfilArgenpropAction(): Promise<R> {
  try {
    await requireRole("administrador");
    const db = await getSupabaseAdminClient();
    if (!db) throw new AdminActionError("Base no disponible.");
    await actualizarPerfilInmobiliaria(db);
    return { ok: true, aviso: "Perfil de la inmobiliaria actualizado en Argenprop." };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Error inesperado" };
  }
}
