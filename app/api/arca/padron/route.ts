import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { getPerfilActual } from "@/lib/admin/auth";
import { consultarPadron } from "@/lib/arca/padron";

export const runtime = "nodejs";

/** Consulta al Padrón de ARCA por DNI o CUIT. Acceso: admin logueado o ?token=ARCA_DIAG_TOKEN. */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const token = params.get("token");
  const diag = process.env.ARCA_DIAG_TOKEN;
  const conToken = !!(token && diag && token === diag);
  if (!conToken) {
    const perfil = await getPerfilActual();
    if (!perfil || perfil.rol !== "administrador") return NextResponse.json({ ok: false, error: "No autorizado" }, { status: 401 });
  }
  const a = await getSupabaseAdminClient();
  if (!a) return NextResponse.json({ ok: false, error: "Supabase no configurado" }, { status: 503 });
  const res = await consultarPadron(a, params.get("doc") ?? "");
  return NextResponse.json(res, { status: res.ok ? 200 : 400 });
}
