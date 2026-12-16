import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { argenpropConfigurado, sincronizarArgenprop } from "@/lib/argenprop";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Todos los días: publica en Argenprop lo nuevo de la web, actualiza precios/fotos y suspende lo despublicado. */
export async function GET(request: Request) {
  const auth = request.headers.get("authorization");
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  if (!argenpropConfigurado()) return NextResponse.json({ ok: true, omitido: "Argenprop sin configurar" });
  const db = await getSupabaseAdminClient();
  if (!db) return NextResponse.json({ error: "Sin base de datos" }, { status: 500 });
  return NextResponse.json(await sincronizarArgenprop(db));
}
