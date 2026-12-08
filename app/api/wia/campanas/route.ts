import { NextResponse } from "next/server";
import { z } from "zod";
import { getPerfilActual } from "@/lib/admin/auth";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { GRAPH } from "@/lib/mensajeria";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Campañas de Meta "clic a WhatsApp" creadas desde la extensión WIA.
 * Todo se crea EN PAUSA: Matías la revisa en el Administrador de anuncios y la activa él.
 * Acceso: clave de WIA (x-wia-token, la misma de la extensión) o sesión de administrador del panel.
 */

const CUENTA = process.env.META_AD_ACCOUNT_ID || "3091439134362519"; // Nunzio Neg Inmobiliarios
const PAGINA = process.env.META_PAGE_ID || "866523556534525"; // página de Facebook (WhatsApp vinculado)

/** Zonas con centro y radio sugerido (km). */
const ZONAS: Record<string, { nombre: string; lat: number; lng: number; radio: number }> = {
  guernica: { nombre: "Guernica / Presidente Perón", lat: -34.9139, lng: -58.3822, radio: 20 },
  "san-vicente": { nombre: "San Vicente", lat: -35.0249, lng: -58.423, radio: 25 },
  glew: { nombre: "Glew / Almirante Brown", lat: -34.8889, lng: -58.3842, radio: 20 },
  "ministro-rivadavia": { nombre: "Ministro Rivadavia / Burzaco", lat: -34.8442, lng: -58.3556, radio: 15 },
  canuelas: { nombre: "Cañuelas", lat: -35.0519, lng: -58.7606, radio: 25 },
  brandsen: { nombre: "Brandsen", lat: -35.1683, lng: -58.2342, radio: 25 },
  "la-plata": { nombre: "La Plata", lat: -34.9214, lng: -57.9545, radio: 20 },
  "zona-sur": { nombre: "Zona Sur completa (Lomas, Adrogué, Quilmes, Ezeiza)", lat: -34.8, lng: -58.39, radio: 30 },
  caba: { nombre: "CABA", lat: -34.6037, lng: -58.3816, radio: 15 },
};

async function wiaValida(token: string | null): Promise<boolean> {
  if (!token) return false;
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base) return false;
  // La clave se valida contra la misma función del CRM que usa la extensión (no se duplica el secreto).
  const r = await fetch(`${base}/functions/v1/wia-cat`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-wia-token": token },
    body: JSON.stringify({ action: "opciones", presupuesto: 0 }),
  }).catch(() => null);
  return !!r && r.status === 200;
}

async function autorizado(req: Request): Promise<boolean> {
  if (await wiaValida(req.headers.get("x-wia-token"))) return true;
  const perfil = await getPerfilActual().catch(() => null);
  return !!perfil && perfil.rol === "administrador";
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-wia-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (o: unknown, status = 200) => NextResponse.json(o, { status, headers: CORS });

export function OPTIONS() {
  return new NextResponse(null, { headers: CORS });
}

type GraphRes = { id?: string; error?: { message?: string; error_user_msg?: string; error_user_title?: string }; [k: string]: unknown };
async function graph(path: string, params: Record<string, unknown>, method: "POST" | "GET" = "POST"): Promise<GraphRes> {
  const token = process.env.META_PAGE_ACCESS_TOKEN;
  if (!token) throw new Error("Falta el token de Meta en el servidor.");
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined) body.set(k, typeof v === "string" ? v : JSON.stringify(v));
  body.set("access_token", token);
  const r =
    method === "GET"
      ? await fetch(`${GRAPH}/${path}?${body.toString()}`)
      : await fetch(`${GRAPH}/${path}`, { method: "POST", body });
  const j = (await r.json().catch(() => ({}))) as GraphRes;
  if (j.error) throw new Error(j.error.error_user_msg || j.error.error_user_title || j.error.message || "Error de Meta");
  return j;
}

const crearSchema = z.object({
  action: z.literal("crear"),
  proyecto: z.string().trim().min(2).max(120),
  zona: z.string().refine((z) => z in ZONAS, "zona inválida"),
  radioKm: z.number().int().min(5).max(80).optional(),
  presupuestoDiario: z.number().int().min(1000).max(500000).default(1000),
  dias: z.number().int().min(1).max(60).default(7),
  texto: z.string().trim().min(20).max(1500),
  titulo: z.string().trim().max(40).optional(),
  imagenBase64: z.string().max(6_000_000).optional(),
  imagenUrl: z.string().url().max(500).optional(),
  edadMin: z.number().int().min(18).max(65).default(25),
  edadMax: z.number().int().min(18).max(65).default(65),
  mensajeInicial: z.string().trim().max(200).optional(),
});

export async function POST(req: Request) {
  if (!(await autorizado(req))) return json({ error: "Clave de acceso incorrecta" }, 401);
  const b = await req.json().catch(() => null);
  const action = b?.action;

  try {
    if (action === "opciones") {
      const admin = await getSupabaseAdminClient();
      const { data } = admin ? await admin.from("proyectos").select("nombre, slug, imagen_portada, publicado").order("orden") : { data: [] };
      return json({
        ok: true,
        cuenta: CUENTA,
        zonas: Object.entries(ZONAS).map(([id, z]) => ({ id, nombre: z.nombre, radio: z.radio })),
        proyectos: (data ?? []).map((p) => ({
          nombre: String(p.nombre).replace(/\s*(\||–\s|-\s).*$/, "").trim() || p.nombre,
          slug: p.slug,
          imagen: /^https:\/\/res\.cloudinary\.com\//.test(p.imagen_portada ?? "") ? p.imagen_portada : null,
          publicado: p.publicado,
        })),
      });
    }

    if (action === "verificar") {
      const yo = await graph("me", { fields: "id,name" }, "GET").catch((e) => ({ error: (e as Error).message }));
      const cuentas = await graph("me/adaccounts", { fields: "account_id,name,account_status" }, "GET").catch((e) => ({ error: (e as Error).message }));
      const cuenta = await graph(`act_${CUENTA}`, { fields: "name,account_status,currency,disable_reason" }, "GET").catch((e) => ({ error: (e as Error).message }));
      const pagina = await graph(PAGINA, { fields: "name" }, "GET").catch((e) => ({ error: { message: (e as Error).message } }));
      return json({ ok: true, yo, cuentas, cuenta, pagina });
    }

    if (action === "listar") {
      const r = await graph(
        `act_${CUENTA}/campaigns`,
        { fields: "name,status,effective_status,created_time", filtering: [{ field: "name", operator: "CONTAIN", value: "WIA –" }], limit: 15 },
        "GET"
      );
      return json({ ok: true, campanas: (r.data as unknown[]) ?? [] });
    }

    if (action === "crear") {
      const p = crearSchema.safeParse(b);
      if (!p.success) return json({ error: p.error.issues.map((i) => i.message).join(" · ") }, 400);
      const d = p.data;
      const zona = ZONAS[d.zona];
      const hoy = new Date();
      const fecha = hoy.toLocaleDateString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" });
      const nombre = `WIA – ${d.proyecto} – ${zona.nombre.split(" /")[0]} – ${fecha}`;

      // 1) Imagen
      let imagenB64 = d.imagenBase64?.replace(/^data:image\/\w+;base64,/, "");
      if (!imagenB64 && d.imagenUrl) {
        const r = await fetch(d.imagenUrl);
        if (!r.ok) throw new Error("No se pudo bajar la imagen del proyecto.");
        imagenB64 = Buffer.from(await r.arrayBuffer()).toString("base64");
      }
      if (!imagenB64) return json({ error: "Falta la imagen del anuncio." }, 400);
      const img = await graph(`act_${CUENTA}/adimages`, { bytes: imagenB64 });
      const images = img.images as Record<string, { hash: string }> | undefined;
      const hash = images ? Object.values(images)[0]?.hash : undefined;
      if (!hash) throw new Error("Meta no devolvió la imagen subida.");

      // 2) Campaña (en pausa)
      const camp = await graph(`act_${CUENTA}/campaigns`, {
        name: nombre,
        objective: "OUTCOME_ENGAGEMENT",
        status: "PAUSED",
        special_ad_categories: [],
        buying_type: "AUCTION",
        is_adset_budget_sharing_enabled: false,
      });

      // 3) Conjunto: conversaciones por WhatsApp, presupuesto diario en ARS (Meta usa centavos)
      const inicio = new Date(hoy.getTime() + 10 * 60 * 1000);
      const fin = new Date(inicio.getTime() + d.dias * 86400000);
      const conjunto = await graph(`act_${CUENTA}/adsets`, {
        name: `${d.proyecto} – ${zona.nombre} ${d.radioKm ?? zona.radio} km – WA`,
        campaign_id: camp.id,
        status: "PAUSED",
        daily_budget: String(d.presupuestoDiario * 100),
        billing_event: "IMPRESSIONS",
        optimization_goal: "CONVERSATIONS",
        bid_strategy: "LOWEST_COST_WITHOUT_CAP",
        destination_type: "WHATSAPP",
        promoted_object: { page_id: PAGINA },
        start_time: inicio.toISOString(),
        end_time: fin.toISOString(),
        targeting: {
          age_min: d.edadMin,
          age_max: Math.max(d.edadMin, d.edadMax),
          geo_locations: {
            custom_locations: [{ latitude: zona.lat, longitude: zona.lng, radius: d.radioKm ?? zona.radio, distance_unit: "kilometer" }],
            location_types: ["home", "recent"],
          },
          targeting_automation: { advantage_audience: 1 },
        },
      });

      // 4) Creatividad con botón "Enviar mensaje de WhatsApp"
      const creatividad = await graph(`act_${CUENTA}/adcreatives`, {
        name: nombre,
        object_story_spec: {
          page_id: PAGINA,
          link_data: {
            image_hash: hash,
            message: d.texto,
            name: d.titulo || d.proyecto,
            link: "https://api.whatsapp.com/send",
            call_to_action: { type: "WHATSAPP_MESSAGE", value: { app_destination: "WHATSAPP" } },
          },
        },
      });

      // 5) Anuncio (en pausa)
      const anuncio = await graph(`act_${CUENTA}/ads`, {
        name: nombre,
        adset_id: conjunto.id,
        creative: { creative_id: creatividad.id },
        status: "PAUSED",
      });

      const admin = await getSupabaseAdminClient();
      await admin
        ?.from("actividad")
        .insert({ actor_email: "WIA", accion: "crear", entidad: "campana_meta", entidad_id: camp.id, detalle: { nombre, zona: d.zona, presupuestoDiario: d.presupuestoDiario, dias: d.dias } })
        .then(() => null, () => null);

      return json({
        ok: true,
        nombre,
        campanaId: camp.id,
        conjuntoId: conjunto.id,
        anuncioId: anuncio.id,
        enlace: `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${CUENTA}&selected_campaign_ids=${camp.id}`,
      });
    }

    return json({ error: "acción desconocida" }, 400);
  } catch (e) {
    return json({ error: (e as Error).message }, 502);
  }
}
