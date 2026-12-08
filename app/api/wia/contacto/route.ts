import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { ETIQUETA_WIA, guardarContactoWia } from "@/lib/google-contactos";

export const runtime = "nodejs";

/**
 * Guarda en Google Contactos, al instante, al cliente que WIA (asistente de WhatsApp) acaba de cargar en el CRM.
 * Solo actúa sobre fichas de WIA tocadas en los últimos 15 minutos y toma los datos de la base:
 * no sirve para crear contactos arbitrarios.
 */
const schema = z.object({ leadId: z.string().uuid() });

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "datos inválidos" }, { status: 400 });
  const a = await getSupabaseAdminClient();
  if (!a) return NextResponse.json({ error: "sin base de datos" }, { status: 503 });
  const { data: l } = await a.from("leads").select("id, observaciones, creado_en, actualizado_en").eq("id", parsed.data.leadId).maybeSingle();
  if (!l || !String(l.observaciones ?? "").includes(ETIQUETA_WIA)) return NextResponse.json({ error: "no corresponde" }, { status: 404 });
  const ultimo = Math.max(new Date(l.creado_en as string).getTime(), l.actualizado_en ? new Date(l.actualizado_en as string).getTime() : 0);
  if (Date.now() - ultimo > 15 * 60 * 1000) return NextResponse.json({ error: "vencida" }, { status: 410 });
  const r = await guardarContactoWia(l.id as string);
  return NextResponse.json(r, { status: r.ok ? 200 : 502 });
}
