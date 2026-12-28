import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabasePublicClient, getSupabaseServerClient } from "@/lib/supabase/server";
import { filaABarrio, type BarrioLista, type ConfigLista } from "@/lib/lista-valores-tipos";

async function leer(supabase: SupabaseClient, soloVisibles: boolean): Promise<{ barrios: BarrioLista[]; config: ConfigLista | null }> {
  let q = supabase.from("lista_valores").select("*").order("orden").order("creado_en");
  if (soloVisibles) q = q.eq("visible", true);
  const [{ data, error }, { data: config }] = await Promise.all([q, supabase.from("lista_valores_config").select("periodo, nota").eq("id", 1).maybeSingle()]);
  if (error) throw new Error(error.message);
  return { barrios: (data ?? []).map(filaABarrio), config: (config as ConfigLista | null) ?? null };
}

/** Barrios visibles, para el PDF, el mapa y el asistente. */
export async function getListaValores(cliente?: SupabaseClient) {
  const supabase = cliente ?? ((await getSupabasePublicClient()) as SupabaseClient | null);
  if (!supabase) return { barrios: [], config: null };
  return leer(supabase, true);
}

/** Todos los barrios, para el panel (con la sesión del usuario). */
export async function getListaValoresAdmin() {
  const supabase = (await getSupabaseServerClient()) as SupabaseClient | null;
  if (!supabase) return { barrios: [], config: null };
  return leer(supabase, false);
}
