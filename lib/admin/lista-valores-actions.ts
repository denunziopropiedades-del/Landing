"use server";

import { revalidatePath } from "next/cache";
import { AdminActionError, requireRole } from "@/lib/admin/auth";
import { registrarActividad } from "@/lib/admin/activity";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { normalizarLinkMaps } from "@/lib/geo";
import { coordsDe } from "@/lib/mapa";
import { nombreCompleto, type RenglonValor } from "@/lib/lista-valores-tipos";

type Resultado = { ok: true; aviso?: string } | { ok: false; error: string };

export type DatosBarrio = {
  id?: string;
  nombre: string;
  etapa: string;
  zona: string;
  medida: string;
  renglones: RenglonValor[];
  escritura: string;
  etiqueta: string;
  color: string;
  mapsUrl: string;
  visible: boolean;
};

const txt = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const slugDe = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "barrio";

async function conPermiso() {
  const perfil = await requireRole("administrador", "supervisor");
  const supabase = await getSupabaseServerClient();
  if (!supabase) throw new AdminActionError("No hay conexión con la base de datos.");
  return { perfil, supabase };
}

function refrescar() {
  revalidatePath("/ubicaciones");
  revalidatePath("/admin/lista-valores");
}

function fallo(err: unknown): Resultado {
  if (err instanceof AdminActionError) return { ok: false, error: err.message };
  console.error(err);
  return { ok: false, error: "No se pudo guardar. Probá de nuevo." };
}

export async function guardarBarrioListaAction(d: DatosBarrio): Promise<Resultado> {
  try {
    const { perfil, supabase } = await conPermiso();
    const nombre = txt(d.nombre, 60);
    const zona = txt(d.zona, 60);
    if (!nombre) throw new AdminActionError("Escribí el nombre del barrio.");
    if (!zona) throw new AdminActionError("Escribí la zona (por ejemplo: Guernica · Pte. Perón).");
    if (!/^#[0-9a-f]{6}$/i.test(d.color)) throw new AdminActionError("Elegí un color para el pin.");
    const renglones = (Array.isArray(d.renglones) ? d.renglones : [])
      .slice(0, 8)
      .map((r) => ({ titulo: txt(r?.titulo, 40), valor: txt(r?.valor, 140) }))
      .filter((r) => r.titulo || r.valor);
    if (renglones.some((r) => !r.titulo || !r.valor)) throw new AdminActionError("Hay un renglón incompleto: cada uno lleva título (Contado, Financiado…) y valor.");

    const mapsUrl = normalizarLinkMaps(txt(d.mapsUrl, 1000));
    if (mapsUrl && !/^https:\/\/([a-z0-9-]+\.)*(google\.[a-z.]+|goo\.gl)\//i.test(mapsUrl))
      throw new AdminActionError("El link tiene que ser de Google Maps, o las coordenadas (ej.: -34.8978, -58.3240).");

    const datos: Record<string, unknown> = {
      nombre,
      zona,
      etapa: txt(d.etapa, 30) || null,
      medida: txt(d.medida, 100),
      renglones,
      escritura: txt(d.escritura, 40) || null,
      etiqueta: txt(d.etiqueta, 25) || null,
      color: d.color.toLowerCase(),
      visible: !!d.visible,
      actualizado_en: new Date().toISOString(),
    };

    const { data: previo } = d.id ? await supabase.from("lista_valores").select("maps_url").eq("id", d.id).maybeSingle() : { data: null };
    if (d.id && !previo) throw new AdminActionError("Ese barrio ya no está en la lista. Recargá la página.");
    let aviso: string | undefined;
    if (!d.id || (previo?.maps_url ?? null) !== mapsUrl) {
      const c = mapsUrl ? await coordsDe(mapsUrl) : null;
      datos.maps_url = mapsUrl;
      datos.lat = c?.lat ?? null;
      datos.lng = c?.lng ?? null;
      if (mapsUrl && !c)
        aviso = "Se guardó, pero no pude leer el punto exacto de ese link y no aparece en el mapa. En Google Maps, tocá el lugar con el botón derecho, copiá las coordenadas y pegalas en lugar del link.";
    }

    if (d.id) {
      const { data, error } = await supabase.from("lista_valores").update(datos).eq("id", d.id).select("id");
      if (error) throw error;
      if (!data?.length) throw new AdminActionError("No se pudo guardar el cambio.");
    } else {
      const base = slugDe(nombreCompleto({ nombre, etapa: datos.etapa as string | null }));
      const { data: todos, error: e1 } = await supabase.from("lista_valores").select("slug, orden");
      if (e1) throw e1;
      const usados = new Set((todos ?? []).map((t) => t.slug as string));
      let slug = base;
      for (let i = 2; usados.has(slug); i++) slug = `${base}-${i}`;
      const orden = Math.max(0, ...(todos ?? []).map((t) => Number(t.orden))) + 1;
      const { error } = await supabase.from("lista_valores").insert({ ...datos, slug, orden });
      if (error) throw error;
    }
    await registrarActividad(perfil, d.id ? "editar" : "crear", "lista_valores", d.id ?? null, { nombre });
    refrescar();
    return { ok: true, aviso };
  } catch (err) {
    return fallo(err);
  }
}

export async function eliminarBarrioListaAction(id: string): Promise<Resultado> {
  try {
    const { perfil, supabase } = await conPermiso();
    const { data, error } = await supabase.from("lista_valores").delete().eq("id", id).select("nombre");
    if (error) throw error;
    await registrarActividad(perfil, "eliminar", "lista_valores", id, { nombre: data?.[0]?.nombre ?? null });
    refrescar();
    return { ok: true };
  } catch (err) {
    return fallo(err);
  }
}

export async function visibleBarrioListaAction(id: string, visible: boolean): Promise<Resultado> {
  try {
    const { supabase } = await conPermiso();
    const { error } = await supabase.from("lista_valores").update({ visible, actualizado_en: new Date().toISOString() }).eq("id", id);
    if (error) throw error;
    refrescar();
    return { ok: true };
  } catch (err) {
    return fallo(err);
  }
}

export async function ordenarListaAction(ids: string[]): Promise<Resultado> {
  try {
    const { supabase } = await conPermiso();
    const res = await Promise.all(ids.slice(0, 200).map((id, i) => supabase.from("lista_valores").update({ orden: i + 1 }).eq("id", id)));
    const mal = res.find((r) => r.error);
    if (mal?.error) throw mal.error;
    refrescar();
    return { ok: true };
  } catch (err) {
    return fallo(err);
  }
}

export async function guardarConfigListaAction(periodo: string, nota: string): Promise<Resultado> {
  try {
    const { perfil, supabase } = await conPermiso();
    const p = txt(periodo, 40);
    const n = txt(nota, 300);
    if (!p || !n) throw new AdminActionError("Completá la fecha y la nota.");
    const { error } = await supabase.from("lista_valores_config").update({ periodo: p, nota: n, actualizado_en: new Date().toISOString() }).eq("id", 1);
    if (error) throw error;
    await registrarActividad(perfil, "editar", "lista_valores_config", null, { periodo: p });
    refrescar();
    return { ok: true };
  } catch (err) {
    return fallo(err);
  }
}
