import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { enviarPendientes, destinatariosPendientes } from "@/lib/resenas";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * Pedido de reseñas por mail (una sola vez por persona): visitas ya realizadas, clientes y consultas con más de 10 días.
 * Corre todos los días; manda hasta 90 por día (límite diario del proveedor de mails).
 * `?ver=1` solo cuenta los pendientes sin enviar.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const auth = request.headers.get("authorization");
  const ok =
    (process.env.CRON_SECRET && auth === `Bearer ${process.env.CRON_SECRET}`) ||
    (process.env.RESENAS_TOKEN && searchParams.get("token") === process.env.RESENAS_TOKEN);
  if (!ok) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const a = await getSupabaseAdminClient();
  if (!a) return NextResponse.json({ error: "Sin base de datos" }, { status: 500 });
  if (searchParams.get("ver")) {
    const p = await destinatariosPendientes(a, false);
    return NextResponse.json({ pendientes: p.length, porOrigen: p.reduce<Record<string, number>>((m, d) => ((m[d.origen] = (m[d.origen] ?? 0) + 1), m), {}) });
  }
  const r = await enviarPendientes(a, false, Number(searchParams.get("max") ?? 90));
  return NextResponse.json(r);
}
