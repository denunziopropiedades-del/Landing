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
/**
 * Token para la API de anuncios. Si existe META_ADS_ACCESS_TOKEN se usa ese (así no se toca el token de Messenger/WhatsApp);
 * si no, el de siempre (META_PAGE_ACCESS_TOKEN).
 */
const tokenAnuncios = () => process.env.META_ADS_ACCESS_TOKEN || process.env.META_PAGE_ACCESS_TOKEN;

/** Meta devuelve mensajes en inglés y poco claros: se traducen los casos que ya nos pasaron. */
function explicarError(msg: string): string {
  if (/#200|ads_management|ads_read|permission/i.test(msg) && /ad account|ads_management|ads_read/i.test(msg)) {
    return (
      `El usuario del sistema de Meta que usa el servidor no tiene acceso a la cuenta publicitaria ${CUENTA}. ` +
      "En Business Manager hay que agregar esa cuenta al negocio y asignársela al usuario del sistema con control total (Administrar cuenta publicitaria). " +
      `Detalle de Meta: ${msg}`
    );
  }
  if (/budget|presupuesto/i.test(msg) && /low|bajo|m[ií]nimo|minimum/i.test(msg)) return `El presupuesto diario es menor al mínimo que Meta pide para esta cuenta. Detalle de Meta: ${msg}`;
  return msg;
}

async function graph(path: string, params: Record<string, unknown>, method: "POST" | "GET" = "POST"): Promise<GraphRes> {
  const token = tokenAnuncios();
  if (!token) throw new Error("Falta el token de Meta en el servidor.");
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined) body.set(k, typeof v === "string" ? v : JSON.stringify(v));
  body.set("access_token", token);
  const r =
    method === "GET"
      ? await fetch(`${GRAPH}/${path}?${body.toString()}`)
      : await fetch(`${GRAPH}/${path}`, { method: "POST", body });
  const j = (await r.json().catch(() => ({}))) as GraphRes;
  if (j.error) throw new Error(explicarError(j.error.error_user_msg || j.error.error_user_title || j.error.message || "Error de Meta"));
  return j;
}

/** Presupuesto diario mínimo de la cuenta, en pesos (Meta lo informa en centavos). Si no se puede leer, 1.700. */
const MINIMO_DEFECTO = 1700;
async function minimoDiario(): Promise<number> {
  try {
    const c = await graph(`act_${CUENTA}`, { fields: "min_daily_budget" }, "GET");
    const v = Number(c.min_daily_budget);
    if (Number.isFinite(v) && v > 0) return Math.max(MINIMO_DEFECTO, Math.ceil(v / 100) + 1);
  } catch {
    /* sin acceso a la cuenta: se usa el valor por defecto */
  }
  return MINIMO_DEFECTO;
}

const crearSchema = z.object({
  action: z.literal("crear"),
  proyecto: z.string().trim().min(2).max(120),
  zona: z.string().refine((z) => z in ZONAS, "zona inválida"),
  radioKm: z.number().int().min(5).max(80).optional(),
  presupuestoDiario: z.number().int().min(1).max(500000).default(2000),
  dias: z.number().int().min(1).max(60).default(7),
  texto: z.string().trim().min(20).max(1500),
  titulo: z.string().trim().max(40).optional(),
  imagenBase64: z.string().max(6_000_000).optional(),
  imagenUrl: z.string().url().max(500).optional(),
  videoPath: z.string().max(300).regex(/^videos\/[\w.-]+$/).optional(),
  objetivo: z.enum(["mensajes", "ventas"]).default("mensajes"),
  telefono: z.enum(["5491127424512", "5491161365523"]).default("5491127424512"),
  publico: z.string().max(40).default("advantage"), // "advantage" o id de un público guardado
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
      const publicos = await graph(`act_${CUENTA}/saved_audiences`, { fields: "id,name", limit: 50 }, "GET").catch(() => ({ data: [] }));
      const minimoPresupuesto = await minimoDiario();
      return json({
        ok: true,
        cuenta: CUENTA,
        minimoPresupuesto,
        publicos: ((publicos.data as { id: string; name: string }[]) ?? []).map((p) => ({ id: p.id, nombre: p.name })),
        telefonos: [
          { id: "5491127424512", nombre: "11-2742-4512" },
          { id: "5491161365523", nombre: "11-6136-5523" },
        ],
        zonas: Object.entries(ZONAS).map(([id, z]) => ({ id, nombre: z.nombre, radio: z.radio })),
        proyectos: (data ?? []).map((p) => ({
          nombre: String(p.nombre).replace(/\s*(\||–\s|-\s).*$/, "").trim() || p.nombre,
          slug: p.slug,
          imagen: /^https:\/\/res\.cloudinary\.com\//.test(p.imagen_portada ?? "") ? p.imagen_portada : null,
          publicado: p.publicado,
        })),
      });
    }

    if (action === "subirVideo") {
      const admin = await getSupabaseAdminClient();
      if (!admin) throw new Error("Sin base de datos");
      const ruta = `videos/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.mp4`;
      const { data, error } = await admin.storage.from("wia-campanas").createSignedUploadUrl(ruta);
      if (error || !data) throw new Error("No se pudo preparar la subida del video.");
      return json({ ok: true, ruta, url: data.signedUrl });
    }

    if (action === "verificar") {
      const yo = await graph("me", { fields: "id,name" }, "GET").catch((e) => ({ error: (e as Error).message }));
      const cuentas = await graph("me/adaccounts", { fields: "account_id,name,account_status" }, "GET").catch((e) => ({ error: (e as Error).message }));
      const cuenta = await graph(`act_${CUENTA}`, { fields: "name,account_status,currency,disable_reason" }, "GET").catch((e) => ({ error: (e as Error).message }));
      const pagina = await graph(PAGINA, { fields: "name" }, "GET").catch((e) => ({ error: { message: (e as Error).message } }));
      const permisos = await graph("me/permissions", {}, "GET").catch((e) => ({ error: { message: (e as Error).message } }));
      const sinCuenta = !!(cuenta as GraphRes).error;
      return json({
        ok: true,
        usaTokenPropio: !!process.env.META_ADS_ACCESS_TOKEN,
        yo,
        cuentas,
        cuenta,
        pagina,
        permisos,
        diagnostico: sinCuenta
          ? `El token (${(yo as GraphRes & { name?: string }).name ?? "?"}) NO tiene acceso a la cuenta publicitaria ${CUENTA}.`
          : "El token tiene acceso a la cuenta publicitaria. Se pueden crear campañas.",
      });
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
      const minimo = await minimoDiario();
      if (d.presupuestoDiario < minimo) return json({ error: `El presupuesto diario mínimo para esta cuenta es $ ${minimo.toLocaleString("es-AR")}. Subilo y probá de nuevo.` }, 400);
      const zona = ZONAS[d.zona];
      const hoy = new Date();
      const fecha = hoy.toLocaleDateString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" });
      const nombre = `WIA – ${d.objetivo === "ventas" ? "Ventas" : "Mensajes"} – ${d.proyecto} – ${zona.nombre.split(" /")[0]} – WA ${d.telefono.slice(-4)} – ${fecha}`;

      const texto = d.texto.replace(/\*\*(.+?)\*\*/g, "$1").replace(/\*\*/g, "");

      // 1) Medio: video (sube a Meta desde nuestro almacenamiento) o imagen
      let hash: string | undefined;
      let videoId: string | undefined;
      let miniatura: string | undefined;
      if (d.videoPath) {
        const admin = await getSupabaseAdminClient();
        const { data: firmado } = admin ? await admin.storage.from("wia-campanas").createSignedUrl(d.videoPath, 3600) : { data: null };
        if (!firmado?.signedUrl) throw new Error("No se encontró el video subido.");
        const v = await graph(`act_${CUENTA}/advideos`, { file_url: firmado.signedUrl, name: nombre });
        videoId = v.id;
        // Espera a que Meta procese el video para tener la miniatura
        for (let i = 0; i < 12 && !miniatura; i++) {
          await new Promise((r) => setTimeout(r, 3500));
          const t = await graph(`${videoId}`, { fields: "status,thumbnails{uri,is_preferred}" }, "GET").catch(() => null);
          const th = (t?.thumbnails as { data?: { uri: string; is_preferred: boolean }[] } | undefined)?.data ?? [];
          miniatura = (th.find((x) => x.is_preferred) ?? th[0])?.uri;
        }
        if (!miniatura) throw new Error("Meta todavía está procesando el video. Probá de nuevo en un minuto.");
      } else {
        let imagenB64 = d.imagenBase64?.replace(/^data:image\/\w+;base64,/, "");
        if (!imagenB64 && d.imagenUrl) {
          const r = await fetch(d.imagenUrl);
          if (!r.ok) throw new Error("No se pudo bajar la imagen del proyecto.");
          imagenB64 = Buffer.from(await r.arrayBuffer()).toString("base64");
        }
        if (!imagenB64) return json({ error: "Falta la foto o el video del anuncio." }, 400);
        const img = await graph(`act_${CUENTA}/adimages`, { bytes: imagenB64 });
        const images = img.images as Record<string, { hash: string }> | undefined;
        hash = images ? Object.values(images)[0]?.hash : undefined;
        if (!hash) throw new Error("Meta no devolvió la imagen subida.");
      }

      // Público: Advantage+ (automático en la zona) o un público guardado
      let targeting: Record<string, unknown> = {
        age_min: d.edadMin,
        age_max: Math.max(d.edadMin, d.edadMax),
        geo_locations: {
          custom_locations: [{ latitude: zona.lat, longitude: zona.lng, radius: d.radioKm ?? zona.radio, distance_unit: "kilometer" }],
          location_types: ["home", "recent"],
        },
        targeting_automation: { advantage_audience: 1 },
      };
      let nombrePublico = "Advantage+";
      if (d.publico !== "advantage") {
        const sa = await graph(d.publico, { fields: "name,targeting" }, "GET");
        if (!sa.targeting) throw new Error("No se pudo leer el público guardado.");
        targeting = sa.targeting as Record<string, unknown>;
        nombrePublico = String(sa.name);
      }

      // 2) Campaña (en pausa)
      const camp = await graph(`act_${CUENTA}/campaigns`, {
        name: nombre,
        objective: d.objetivo === "ventas" ? "OUTCOME_SALES" : "OUTCOME_ENGAGEMENT",
        status: "PAUSED",
        special_ad_categories: [],
        buying_type: "AUCTION",
        is_adset_budget_sharing_enabled: false,
      });

      // 3) Conjunto: conversaciones por WhatsApp, presupuesto diario en ARS (Meta usa centavos)
      const inicio = new Date(hoy.getTime() + 10 * 60 * 1000);
      const fin = new Date(inicio.getTime() + d.dias * 86400000);
      const conjunto = await graph(`act_${CUENTA}/adsets`, {
        name: d.publico === "advantage" ? `${d.proyecto} – ${zona.nombre} ${d.radioKm ?? zona.radio} km – Advantage+ – WA` : `${d.proyecto} – ${nombrePublico} – WA`,
        campaign_id: camp.id,
        status: "PAUSED",
        daily_budget: String(d.presupuestoDiario * 100),
        billing_event: "IMPRESSIONS",
        optimization_goal: "CONVERSATIONS",
        bid_strategy: "LOWEST_COST_WITHOUT_CAP",
        destination_type: "WHATSAPP",
        promoted_object: { page_id: PAGINA, whatsapp_phone_number: `+${d.telefono}` },
        start_time: inicio.toISOString(),
        end_time: fin.toISOString(),
        targeting,
      });

      // 4) Creatividad con botón "Enviar mensaje de WhatsApp"
      const creatividad = await graph(`act_${CUENTA}/adcreatives`, {
        name: nombre,
        object_story_spec: videoId
          ? {
              page_id: PAGINA,
              video_data: {
                video_id: videoId,
                image_url: miniatura,
                message: texto,
                title: d.titulo || d.proyecto,
                call_to_action: { type: "WHATSAPP_MESSAGE", value: { app_destination: "WHATSAPP" } },
              },
            }
          : {
              page_id: PAGINA,
              link_data: {
                image_hash: hash,
                message: texto,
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
