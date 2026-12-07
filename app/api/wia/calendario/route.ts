import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { crearEventoVisita } from "@/lib/google-calendar";

/**
 * Crea en Google Calendar el evento de una visita que agendó WIA (asistente de WhatsApp).
 * Solo actúa sobre visitas recientes marcadas por WIA que todavía no tienen evento, y toma
 * los datos de la base: no se puede usar para crear eventos arbitrarios.
 */
const schema = z.object({
  visitaId: z.string().uuid(),
  proyectoNombre: z.string().trim().max(120).optional(),
  mapsUrl: z.string().trim().url().max(300).optional(),
});

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "datos inválidos" }, { status: 400 });

  const supabase = await getSupabaseAdminClient();
  if (!supabase) return NextResponse.json({ error: "sin base de datos" }, { status: 503 });

  const { data: v } = await supabase
    .from("visitas")
    .select("id, nombre, email, telefono, fecha, horario, proyecto_id, ip, creado_en, google_event_id")
    .eq("id", parsed.data.visitaId)
    .maybeSingle();
  if (!v || v.ip !== "Asistente WIA" || v.google_event_id) return NextResponse.json({ error: "no corresponde" }, { status: 404 });
  if (Date.now() - new Date(v.creado_en).getTime() > 15 * 60 * 1000) return NextResponse.json({ error: "vencida" }, { status: 410 });

  let proyectoNombre = parsed.data.proyectoNombre;
  let ubicacion: string | null = null;
  let mapsUrl: string | null = parsed.data.mapsUrl ?? null;
  if (v.proyecto_id) {
    const { data: p } = await supabase.from("proyectos").select("nombre, ubicacion, ubicacion_maps_url").eq("id", v.proyecto_id).maybeSingle();
    if (p) {
      proyectoNombre = proyectoNombre || p.nombre;
      ubicacion = p.ubicacion ?? null;
      mapsUrl = p.ubicacion_maps_url ?? mapsUrl;
    }
  }

  const horario = String(v.horario).slice(0, 5);
  const eventId = await crearEventoVisita({
    nombre: v.nombre,
    email: v.email || "—",
    telefono: v.telefono,
    fecha: v.fecha,
    horario,
    proyectoNombre,
    ubicacion,
    mapsUrl,
    etiqueta: "WIA",
  });
  if (eventId) await supabase.from("visitas").update({ google_event_id: eventId }).eq("id", v.id);
  return NextResponse.json({ ok: !!eventId });
}
