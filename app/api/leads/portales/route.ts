// Consultas de portales inmobiliarios (Argenprop, Zonaprop, Mercado Libre) que llegan por mail.
// Un script de Google Apps Script en el Gmail de la inmobiliaria manda cada mail nuevo acá;
// la IA saca nombre, teléfono, mail y propiedad, y se crea (o unifica) el lead en el CRM.
import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { guardarLeadYContacto } from "@/lib/leads-servidor";
import { sendNotificationEmail } from "@/lib/email";
import { completar, tokenGateway, MODELO_POR_DEFECTO } from "@/lib/asistente/llm";

export const runtime = "nodejs";
export const maxDuration = 60;

const SECRET = process.env.PORTALES_SECRET;

function secretValido(recibido: string): boolean {
  if (!SECRET || !recibido) return false;
  const a = Buffer.from(SECRET);
  const b = Buffer.from(recibido);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// El script de Gmail se identifica con el token de la propia cuenta de Google (sin claves guardadas).
const CUENTAS_GMAIL = (process.env.PORTALES_CUENTAS ?? "denunziopropiedades@gmail.com")
  .split(",")
  .map((x) => x.trim().toLowerCase())
  .filter(Boolean);

async function cuentaGoogleValida(idToken: unknown): Promise<boolean> {
  if (typeof idToken !== "string" || idToken.length < 50) return false;
  try {
    const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`);
    if (!res.ok) return false;
    const info = (await res.json()) as { email?: string; email_verified?: string | boolean; iss?: string; exp?: string };
    const verificado = info.email_verified === true || info.email_verified === "true";
    const emisor = info.iss === "https://accounts.google.com" || info.iss === "accounts.google.com";
    return verificado && emisor && !!info.email && CUENTAS_GMAIL.includes(info.email.toLowerCase());
  } catch {
    return false;
  }
}

function portalDe(remitente: string, asunto: string, cuerpo: string): "argenprop" | "zonaprop" | "mercadolibre" | null {
  const t = `${remitente} ${asunto} ${cuerpo.slice(0, 3000)}`.toLowerCase();
  if (t.includes("argenprop")) return "argenprop";
  if (t.includes("zonaprop")) return "zonaprop";
  if (t.includes("mercadolibre") || t.includes("mercado libre")) return "mercadolibre";
  return null;
}

type Extraido = {
  es_consulta: boolean;
  nombre: string | null;
  telefono: string | null;
  email: string | null;
  mensaje: string | null;
  propiedad: string | null;
  codigo_aviso: string | null;
};

async function extraer(token: string, asunto: string, cuerpo: string): Promise<Extraido | null> {
  const r = await completar({
    token,
    modelo: MODELO_POR_DEFECTO,
    maxTokens: 600,
    mensajes: [
      {
        role: "system",
        content:
          'Extraés datos de mails de portales inmobiliarios de Argentina. Respondé SOLO un JSON con estas claves: {"es_consulta": boolean (true si es una consulta de un interesado por una propiedad; false si es publicidad, facturación, aviso del sistema o newsletter), "nombre": string|null, "telefono": string|null (solo números, con código de área), "email": string|null (el del interesado, nunca el del portal ni el de la inmobiliaria), "mensaje": string|null (lo que escribió el interesado), "propiedad": string|null (título o dirección del aviso consultado), "codigo_aviso": string|null}. No inventes datos: si algo no está, null.',
      },
      { role: "user", content: `Asunto: ${asunto}\n\n${cuerpo.slice(0, 12000)}` },
    ],
  });
  const txt = (r.mensaje.content ?? "").trim();
  const json = txt.match(/\{[\s\S]*\}/)?.[0];
  if (!json) return null;
  try {
    return JSON.parse(json) as Extraido;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  let body: { secret?: string; idToken?: string; id?: string; remitente?: string; asunto?: string; cuerpo?: string; fecha?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }
  const autorizado =
    secretValido(String(body.secret ?? request.headers.get("x-portales-secret") ?? "")) || (await cuentaGoogleValida(body.idToken));
  if (!autorizado) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  const idMail = String(body.id ?? "").slice(0, 120);
  const asunto = String(body.asunto ?? "").slice(0, 500);
  const cuerpo = String(body.cuerpo ?? "");
  const remitente = String(body.remitente ?? "");
  if (!idMail || !cuerpo) return NextResponse.json({ error: "Faltan datos del mail" }, { status: 400 });

  // Nunca procesar los avisos que manda el propio CRM (evita un circuito infinito).
  if (/matulotes\.app|^nueva consulta de|ya está en el crm/i.test(`${remitente}\n${asunto}`) || /Ya está en el CRM de matulotes\.app/i.test(cuerpo)) {
    return NextResponse.json({ ok: true, ignorado: "Aviso del propio CRM" });
  }

  const portal = portalDe(remitente, asunto, cuerpo);
  if (!portal) return NextResponse.json({ ok: true, ignorado: "No es de un portal conocido" });

  const supabase = await getSupabaseAdminClient();
  if (!supabase) return NextResponse.json({ error: "Base no disponible" }, { status: 503 });

  const externalId = `mail:${idMail}`;
  const { data: ya } = await supabase.from("leads").select("id").eq("external_id", externalId).maybeSingle();
  if (ya) return NextResponse.json({ ok: true, duplicado: true });

  const token = tokenGateway(request.headers.get("x-vercel-oidc-token"));
  if (!token) return NextResponse.json({ error: "IA no configurada" }, { status: 500 });
  const d = await extraer(token, asunto, cuerpo).catch(() => null);
  if (!d) return NextResponse.json({ error: "No se pudo leer el mail" }, { status: 422 });
  if (!d.es_consulta) return NextResponse.json({ ok: true, ignorado: "No es una consulta" });
  if (!d.telefono && !d.email) return NextResponse.json({ ok: true, ignorado: "La consulta no trae teléfono ni mail" });

  const etiqueta = portal === "argenprop" ? "Argenprop" : portal === "zonaprop" ? "Zonaprop" : "Mercado Libre";
  const nombre = (d.nombre || `Consulta de ${etiqueta}`).slice(0, 120);
  const observaciones = [
    `Consulta recibida por ${etiqueta}${body.fecha ? ` (${body.fecha})` : ""}.`,
    d.propiedad ? `Propiedad: ${d.propiedad}` : null,
    d.codigo_aviso ? `Código de aviso: ${d.codigo_aviso}` : null,
    d.mensaje ? `Mensaje: ${d.mensaje}` : null,
  ]
    .filter(Boolean)
    .join("\n");

  const { id, unificado, error } = await guardarLeadYContacto(
    supabase,
    {
      tipo: "contacto",
      external_id: externalId,
      nombre,
      email: d.email || "sin-email@matulotes.app",
      telefono: d.telefono || "-",
      mensaje: d.mensaje ?? null,
      estado: "nuevo",
      observaciones,
    },
    { origen: portal, utm_source: portal, utm_medium: "portal", utm_campaign: d.codigo_aviso ?? null }
  );
  if (error) return NextResponse.json({ error }, { status: 500 });

  await sendNotificationEmail(
    `CRM: nuevo lead (${portal}) - ${nombre}`,
    `<h2>Nueva consulta de ${etiqueta}</h2><ul><li><b>Nombre:</b> ${nombre}</li><li><b>Teléfono:</b> ${d.telefono ?? "—"}</li><li><b>Mail:</b> ${
      d.email ?? "—"
    }</li><li><b>Propiedad:</b> ${d.propiedad ?? "—"}</li></ul><p>${(d.mensaje ?? "").replace(/</g, "&lt;")}</p><p>Ya está en el CRM de matulotes.app.</p>`
  ).catch(() => null);

  return NextResponse.json({ ok: true, id, unificado });
}
