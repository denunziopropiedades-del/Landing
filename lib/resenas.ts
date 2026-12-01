/** Pedido de reseñas (Google y Facebook) por mail. Se envía una sola vez por persona. */
import type { SupabaseClient } from "@supabase/supabase-js";

const LINK_GOOGLE = "https://g.page/r/Ceg4IKe9XuNhEBM/review";
const LINK_FACEBOOK = "https://www.facebook.com/61582453469204/reviews";
const FROM = process.env.EMAIL_FROM ?? "De Nunzio Negocios Inmobiliarios <no-reply@matulotes.app>";
const REPLY_TO = process.env.EMAIL_TO ?? "denunziopropiedades@gmail.com";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function boton(href: string, texto: string, color: string, pad: string) {
  return `<tr><td bgcolor="#ffffff" align="center" style="background:#ffffff;padding:${pad};">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:340px;"><tr><td align="center" bgcolor="${color}" style="background:${color};border-radius:10px;">
<a href="${href}" target="_blank" style="display:block;padding:15px 18px;color:#ffffff;text-decoration:none;font-size:16px;font-weight:bold;font-family:Arial,Helvetica,sans-serif;">${texto}</a>
</td></tr></table></td></tr>`;
}

function redes() {
  const r = [
    ["Instagram", "https://www.instagram.com/matulotes"],
    ["Facebook", "https://www.facebook.com/profile.php?id=61582453469204"],
    ["TikTok", "https://www.tiktok.com/@inmobiliaria.denunzio"],
    ["YouTube", "https://www.youtube.com/@inmobiliaria.denunzio"],
  ];
  return r.map(([n, h]) => `<a href="${h}" style="color:#1a73e8;text-decoration:none;font-weight:bold;">${n}</a>`).join(" &nbsp;·&nbsp; ");
}

export function htmlResena(nombre: string) {
  const pila = esc((nombre || "").trim().split(/\s+/)[0] || "");
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light"></head>
<body style="margin:0;padding:0;background:#eef1f5;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#eef1f5" style="background:#eef1f5;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;font-family:Arial,Helvetica,sans-serif;">
<tr><td align="center" bgcolor="#0b1f3a" style="background:#0b1f3a;border-radius:14px 14px 0 0;padding:28px 20px 22px;">
<img src="https://matulotes.app/iconos/logo-de-nunzio.png" width="120" height="120" alt="De Nunzio Negocios Inmobiliarios" style="display:block;border:0;width:120px;height:120px;border-radius:60px;">
<div style="color:#ffffff;font-size:22px;font-weight:bold;letter-spacing:2px;margin-top:14px;">DE NUNZIO</div>
<div style="color:#7fd36b;font-size:12px;font-weight:bold;letter-spacing:3px;margin-top:4px;">NEGOCIOS INMOBILIARIOS</div>
</td></tr>
<tr><td bgcolor="#ffffff" style="background:#ffffff;padding:30px 28px 10px;color:#1f2937;font-size:16px;line-height:1.6;">
<p style="margin:0 0 14px;">Hola${pila ? ` <b>${pila}</b>` : ""}, ¿cómo estás?</p>
<p style="margin:0 0 14px;">Te escribe Matías De Nunzio. Gracias por haberte comunicado con nosotros.</p>
<p style="margin:0 0 22px;">Si te gustó la atención o ya sos cliente, nos ayudaría muchísimo que dejes tu experiencia y calificación. <b>Te lleva un minuto.</b></p>
<p style="margin:0 0 6px;text-align:center;color:#f5a623;font-size:26px;letter-spacing:4px;">★★★★★</p>
</td></tr>
${boton(LINK_GOOGLE, "Calificar en Google", "#1a73e8", "6px 28px 8px")}
${boton(LINK_FACEBOOK, "Recomendar en Facebook", "#0b1f3a", "8px 28px 24px")}
<tr><td bgcolor="#ffffff" style="background:#ffffff;padding:0 28px 22px;color:#1f2937;font-size:15px;line-height:1.6;">
<p style="margin:0 0 6px;"><b>Seguinos en nuestras redes</b> para ver lotes nuevos y oportunidades antes que nadie:</p>
<p style="margin:0 0 18px;font-size:14px;">${redes()}</p>
<p style="margin:0;">¡Muchas gracias!</p>
</td></tr>
<tr><td bgcolor="#f6f8fb" style="background:#f6f8fb;border-top:1px solid #e5e9f0;border-radius:0 0 14px 14px;padding:20px 28px;color:#4b5563;font-size:13px;line-height:1.6;">
<b style="color:#0b1f3a;">Matías De Nunzio</b><br>Martillero Público y Corredor Inmobiliario · Mat. 7886<br>
WhatsApp: <a href="https://wa.me/5491127424512" style="color:#08743E;text-decoration:none;font-weight:bold;">11-2742-4512</a> · <a href="https://wa.me/5491161365523" style="color:#08743E;text-decoration:none;font-weight:bold;">11-6136-5523</a><br>
<a href="https://matulotes.app" style="color:#1a73e8;text-decoration:none;">matulotes.app</a>
</td></tr>
</table>
<p style="font-family:Arial,Helvetica,sans-serif;font-size:11px;color:#8a94a6;margin:14px 0 0;">Recibís este mail porque consultaste a De Nunzio Negocios Inmobiliarios. Si no querés recibir más mails, respondé "BAJA".</p>
</td></tr></table></body></html>`;
}

const EMAIL_OK = /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i;

export async function enviarResena(email: string, nombre: string) {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error("Falta RESEND_API_KEY");
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to: [email], reply_to: REPLY_TO, subject: "¿Nos ayudás con tu opinión? ⭐", html: htmlResena(nombre) }),
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

type Destino = { email: string; nombre: string; origen: string };

/** Personas con mail que todavía no recibieron el pedido de reseña. Con `soloVisitas`, solo visitas ya realizadas en los últimos 7 días. */
export async function destinatariosPendientes(a: SupabaseClient, soloVisitas: boolean): Promise<Destino[]> {
  const lista: Destino[] = [];
  const hoy = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" });
  const hace7 = new Date(Date.now() - 7 * 864e5).toLocaleDateString("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" });
  const { data: vis } = await a
    .from("visitas")
    .select("email,nombre,fecha,estado")
    .not("email", "is", null)
    .lt("fecha", hoy)
    .gte("fecha", soloVisitas ? hace7 : "2000-01-01");
  for (const v of vis ?? []) if (!/cancel|descart/i.test(v.estado ?? "")) lista.push({ email: v.email, nombre: v.nombre ?? "", origen: "visita" });
  if (!soloVisitas) {
    const fuentes: [string, string, string][] = [
      ["leads", "email", "nombre"],
      ["alq_personas", "email", "nombre"],
      ["tasaciones", "email", "nombre"],
      ["doc_emitidos", "cliente_email", "cliente_nombre"],
      ["arca_facturas", "receptor_email", "receptor_nombre"],
    ];
    for (const [tabla, colMail, colNombre] of fuentes) {
      let q = a.from(tabla).select(`${colMail},${colNombre}`).not(colMail, "is", null);
      // A las consultas se les pide la reseña recién 10 días después, para que ya hayan sido atendidas.
      if (tabla === "leads") q = q.lt("creado_en", new Date(Date.now() - 10 * 864e5).toISOString());
      const { data, error } = await q;
      const filas = error ? (await a.from(tabla).select(colMail).not(colMail, "is", null)).data : data;
      for (const f of (filas ?? []) as unknown as Record<string, string>[]) lista.push({ email: f[colMail], nombre: f[colNombre] ?? "", origen: tabla });
    }
  }
  const [{ data: env }, { data: bajas }] = await Promise.all([
    a.from("resenas_enviadas").select("email"),
    a.from("newsletter_bajas").select("email"),
  ]);
  const excluir = new Set([...(env ?? []), ...(bajas ?? [])].map((x: { email: string | null }) => (x.email ?? "").trim().toLowerCase()));
  const vistos = new Set<string>();
  const out: Destino[] = [];
  for (const d of lista) {
    const e = (d.email ?? "").trim().toLowerCase();
    if (!EMAIL_OK.test(e) || excluir.has(e) || vistos.has(e) || e.includes("matulotes") || e.startsWith("denunzio")) continue;
    vistos.add(e);
    out.push({ ...d, email: e });
  }
  return out;
}

/** Envía hasta `max` pedidos de reseña y los registra para no repetir. */
export async function enviarPendientes(a: SupabaseClient, soloVisitas: boolean, max = 90) {
  const lista = (await destinatariosPendientes(a, soloVisitas)).slice(0, max);
  let enviados = 0;
  const errores: string[] = [];
  for (const d of lista) {
    try {
      await enviarResena(d.email, d.nombre);
      await a.from("resenas_enviadas").insert({ email: d.email, nombre: d.nombre || null, origen: d.origen });
      enviados++;
    } catch (err) {
      errores.push(`${d.email}: ${String(err).slice(0, 120)}`);
      if (/Resend 429|daily|quota/i.test(String(err))) break;
    }
    await new Promise((r) => setTimeout(r, 600));
  }
  return { enviados, errores, intentados: lista.length };
}
