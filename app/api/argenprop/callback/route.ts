// Argenprop avisa acá cada consulta nueva de un aviso ("Callback Mensajería" del panel de integradores).
// No confiamos en el contenido del aviso: solo tomamos el número de mensaje y lo pedimos a la API con nuestra sesión.
import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { guardarLeadYContacto } from "@/lib/leads-servidor";
import { sendNotificationEmail } from "@/lib/email";
import { api, campo, argenpropConfigurado } from "@/lib/argenprop";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET() {
  return NextResponse.json({ ok: true, servicio: "Callback de consultas de Argenprop" });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { Recurso?: string } | null;
  const recurso = String(body?.Recurso ?? "");
  const m = recurso.match(/^\/?mensajes\/(\d{1,15})$/i);
  // Argenprop valida la URL con un POST de prueba: siempre respondemos 200 para no rechazarla.
  if (!m) return NextResponse.json({ ok: true, ignorado: "Sin mensaje" });
  if (!argenpropConfigurado()) return NextResponse.json({ ok: true, ignorado: "Argenprop sin configurar" });

  const db = await getSupabaseAdminClient();
  if (!db) return NextResponse.json({ error: "Base no disponible" }, { status: 503 });

  const idMensaje = m[1];
  const externalId = `argenprop:${idMensaje}`;
  const { data: ya } = await db.from("leads").select("id").eq("external_id", externalId).maybeSingle();
  if (ya) return NextResponse.json({ ok: true, duplicado: true });

  let msg: unknown;
  try {
    msg = await api(db, "GET", `/mensajes/${idMensaje}`);
  } catch (e) {
    console.error("Argenprop callback", idMensaje, e);
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "No se pudo leer el mensaje" });
  }

  const nombre = (campo(msg, "Nombre", "NombreContacto", "NombreInteresado", "Name") ?? "Consulta de Argenprop").slice(0, 120);
  const apellido = campo(msg, "Apellido", "ApellidoContacto");
  const email = campo(msg, "Email", "Mail", "EmailContacto", "EmailInteresado");
  const telefono = campo(msg, "Telefono", "Celular", "TelefonoContacto", "Telefono1", "WhatsApp");
  const texto = campo(msg, "Mensaje", "Texto", "Consulta", "Cuerpo", "Contenido");
  const codigoAviso = campo(msg, "CodigoAviso", "Codigo", "CodigoPublicacion");
  const tituloAviso = campo(msg, "TituloAviso", "Titulo");

  // Vincular con la propiedad o el desarrollo publicado
  let propiedadId: string | null = null;
  let proyectoId: string | null = null;
  if (codigoAviso) {
    const { data: a } = await db.from("argenprop_avisos").select("origen, ref_id").eq("codigo", codigoAviso).maybeSingle();
    if (a?.origen === "propiedad") propiedadId = a.ref_id as string;
    if (a?.origen === "proyecto") proyectoId = a.ref_id as string;
  }

  const observaciones = [
    "🏷️ ARGENPROP — Consulta recibida por Argenprop.",
    tituloAviso ? `Aviso: ${tituloAviso}` : null,
    codigoAviso ? `Código de aviso: ${codigoAviso}` : null,
    texto ? `Mensaje: ${texto}` : null,
  ]
    .filter(Boolean)
    .join("\n");

  const { id, unificado, error } = await guardarLeadYContacto(
    db,
    {
      tipo: "contacto",
      external_id: externalId,
      nombre,
      apellido: apellido ?? null,
      email: email || "sin-email@matulotes.app",
      telefono: telefono || "-",
      mensaje: texto ?? null,
      estado: "nuevo",
      observaciones,
      ...(propiedadId ? { propiedad_id: propiedadId } : {}),
      ...(proyectoId ? { proyecto_id: proyectoId } : {}),
    },
    { origen: "argenprop", utm_source: "argenprop", utm_medium: "portal", utm_campaign: codigoAviso ?? null }
  );
  if (error) return NextResponse.json({ error }, { status: 500 });

  await sendNotificationEmail(
    `CRM: nueva consulta de ARGENPROP - ${nombre}`,
    `<h2>Nueva consulta de Argenprop</h2><ul><li><b>Nombre:</b> ${[nombre, apellido].filter(Boolean).join(" ")}</li><li><b>Teléfono:</b> ${
      telefono ?? "—"
    }</li><li><b>Mail:</b> ${email ?? "—"}</li><li><b>Aviso:</b> ${tituloAviso ?? codigoAviso ?? "—"}</li></ul><p>${(texto ?? "").replace(
      /</g,
      "&lt;"
    )}</p><p>Ya está en el CRM con la etiqueta ARGENPROP.</p>`
  ).catch(() => null);

  return NextResponse.json({ ok: true, id, unificado });
}
