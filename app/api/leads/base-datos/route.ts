import { NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { armarBaseDatos, NOMBRE_ARCHIVO, type FilaBase } from "@/lib/base-datos-excel";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Descarga la base de leads armada en el momento: siempre incluye el último contacto del CRM. */
export async function GET() {
  const supabase = await getSupabaseServerClient();
  const {
    data: { user },
  } = (await supabase?.auth.getUser()) ?? { data: { user: null } };
  if (!supabase || !user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { data: visitas, error: errVisitas } = await supabase
    .from("visitas")
    .select("lead_id")
    .neq("estado", "cancelada")
    .not("lead_id", "is", null)
    .limit(20000);
  const conVisita = new Set((visitas ?? []).map((v) => v.lead_id as string));

  const filas: FilaBase[] = [];
  const TANDA = 1000;
  let error = errVisitas;
  for (let desde = 0; !error; desde += TANDA) {
    const res = await supabase
      .from("leads")
      .select("*")
      .order("creado_en", { ascending: false })
      .order("id")
      .range(desde, desde + TANDA - 1);
    error = res.error;
    for (const l of res.data ?? []) filas.push({ ...(l as unknown as FilaBase), con_visita: conVisita.has(l.id as string) });
    if ((res.data ?? []).length < TANDA) break;
  }
  if (error) {
    console.error("base-datos: no se pudieron leer los leads", error);
    return NextResponse.json({ error: "No se pudo leer el CRM. Probá de nuevo." }, { status: 503 });
  }

  const buffer = await armarBaseDatos(filas).xlsx.writeBuffer();
  return new NextResponse(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="BASE DE DATOS - LEADS INMOBILIARIOS.xlsx"; filename*=UTF-8''${encodeURIComponent(NOMBRE_ARCHIVO)}`,
      "Cache-Control": "no-store",
    },
  });
}
