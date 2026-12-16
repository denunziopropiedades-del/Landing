// Integración con la API de integradores de Argenprop.
// Publica las propiedades y los desarrollos de la web como avisos, y trae las consultas al CRM.
//
// Variables de entorno (las carga el titular en Vercel):
//   ARGENPROP_CRM_TOKEN   → "Token CRM" del panel de integradores
//   ARGENPROP_USUARIO     → mail de la cuenta de Argenprop de la inmobiliaria
//   ARGENPROP_PASSWORD    → contraseña de esa cuenta (solo se usa para pedir el token de sesión)
//   ARGENPROP_ID_ANUNCIANTE (opcional, por defecto 312846)
import type { SupabaseClient } from "@supabase/supabase-js";
import { textoPlano } from "@/lib/texto-enriquecido";

const API = "https://integradores.api.sosiva451.com/v1";
export const ID_ANUNCIANTE = Number(process.env.ARGENPROP_ID_ANUNCIANTE ?? 312846);

export const CONTACTO_AVISO = {
  Nombre: "Matías",
  Apellido: "De Nunzio",
  Email: "contacto@matulotes.app",
  Telefono1: "1127424512",
  Celular: "1127424512",
  WhatsApp: "5491127424512",
  DisponibilidadAtencion: "Lunes a sábados de 9 a 20 hs",
};

export function argenpropConfigurado() {
  return Boolean(process.env.ARGENPROP_CRM_TOKEN && process.env.ARGENPROP_USUARIO && process.env.ARGENPROP_PASSWORD);
}

export class ErrorArgenprop extends Error {
  constructor(
    message: string,
    public status = 0,
    public detalle: unknown = null
  ) {
    super(message);
  }
}

// ---------- Sesión ----------

async function login(): Promise<string> {
  const res = await fetch(`${API}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", accept: "application/json", "X-Token-CRM": process.env.ARGENPROP_CRM_TOKEN ?? "" },
    body: JSON.stringify({ Usuario: process.env.ARGENPROP_USUARIO, Password: process.env.ARGENPROP_PASSWORD }),
  });
  const json = (await res.json().catch(() => null)) as { AuthenticationToken?: string } | null;
  if (!res.ok || !json?.AuthenticationToken) {
    throw new ErrorArgenprop("Argenprop rechazó el usuario o la contraseña de la cuenta.", res.status, json);
  }
  return json.AuthenticationToken;
}

async function tokenSesion(db: SupabaseClient, renovar = false): Promise<string> {
  if (!renovar) {
    const { data } = await db.from("argenprop_config").select("auth_token").eq("id", 1).maybeSingle();
    if (data?.auth_token) return data.auth_token as string;
  }
  const token = await login();
  await db.from("argenprop_config").upsert({ id: 1, auth_token: token, actualizado_en: new Date().toISOString() });
  return token;
}

/** Llamada autenticada a la API. Si el token venció, lo renueva una vez. */
export async function api<T = unknown>(db: SupabaseClient, metodo: string, ruta: string, body?: unknown): Promise<T> {
  if (!argenpropConfigurado()) throw new ErrorArgenprop("Falta cargar los datos de acceso de Argenprop en Vercel.");
  for (let intento = 0; intento < 2; intento++) {
    const token = await tokenSesion(db, intento > 0);
    const res = await fetch(`${API}${ruta}`, {
      method: metodo,
      headers: {
        accept: "application/json",
        "Content-Type": "application/json",
        "X-Token-CRM": process.env.ARGENPROP_CRM_TOKEN ?? "",
        Authorization: `Bearer ${token}`,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.status === 401 && intento === 0) continue;
    const texto = await res.text();
    let json: unknown = null;
    try {
      json = texto ? JSON.parse(texto) : null;
    } catch {
      json = texto;
    }
    const st = (json as { Status?: number } | null)?.Status;
    if (!res.ok || (typeof st === "number" && st >= 400)) {
      const j = json as { Detail?: string; Title?: string; ErrorCode?: string } | null;
      const msg = [j?.ErrorCode, j?.Detail ?? j?.Title].filter(Boolean).join(" · ") || `Error ${res.status}`;
      throw new ErrorArgenprop(msg, res.status, json);
    }
    return json as T;
  }
  throw new ErrorArgenprop("No se pudo iniciar sesión en Argenprop.");
}

// ---------- Catálogo y localidades (con caché) ----------

async function conCache<T>(db: SupabaseClient, clave: string, dias: number, cargar: () => Promise<T>): Promise<T> {
  const { data } = await db.from("argenprop_cache").select("valor, actualizado_en").eq("clave", clave).maybeSingle();
  if (data && Date.now() - new Date(data.actualizado_en as string).getTime() < dias * 86400000) return data.valor as T;
  const valor = await cargar();
  await db.from("argenprop_cache").upsert({ clave, valor, actualizado_en: new Date().toISOString() });
  return valor;
}

const norm = (s: unknown) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

type Item = Record<string, unknown>;
const lista = (v: unknown): Item[] =>
  Array.isArray(v) ? (v as Item[]) : Array.isArray((v as { Result?: unknown })?.Result) ? ((v as { Result: Item[] }).Result) : [];
const idDe = (x: Item) => String(x.Id ?? x.id ?? x.Codigo ?? x.Valor ?? "");
const nombreDe = (x: Item) => String(x.Nombre ?? x.nombre ?? x.Descripcion ?? x.Valor ?? x.Id ?? "");

function buscar(items: Item[], ...candidatos: string[]): Item | null {
  for (const c of candidatos.map(norm).filter(Boolean)) {
    const exacto = items.find((x) => norm(nombreDe(x)) === c || norm(idDe(x)) === c);
    if (exacto) return exacto;
  }
  for (const c of candidatos.map(norm).filter(Boolean)) {
    const parcial = items.find((x) => norm(nombreDe(x)).includes(c) || c.includes(norm(nombreDe(x))));
    if (parcial) return parcial;
  }
  return null;
}

async function categorias(db: SupabaseClient) {
  return conCache(db, "categorias", 30, async () => lista(await api(db, "GET", "/catalogo/categorias")));
}

/** Devuelve el valor exacto de la categoría de Argenprop para un tipo de la web. */
async function categoriaPara(db: SupabaseClient, tipo: string): Promise<string> {
  const cats = await categorias(db);
  const candidatos: Record<string, string[]> = {
    terreno: ["Terreno", "Lote"],
    campo: ["Campo", "Chacra", "Quinta"],
    casa: ["Casa"],
    departamento: ["Departamento"],
    ph: ["PH", "Departamento Tipo Casa", "Departamento_Tipo_Casa"],
    local: ["Local"],
    oficina: ["Oficina"],
    quinta: ["Quinta", "Casa"],
    galpon: ["Galpon", "Deposito"],
  };
  const c = buscar(cats, ...(candidatos[tipo] ?? [tipo]));
  if (!c) throw new ErrorArgenprop(`Argenprop no tiene la categoría "${tipo}".`);
  return idDe(c) || nombreDe(c);
}

async function caracteristicasDe(db: SupabaseClient, categoria: string): Promise<Set<string>> {
  const items = await conCache(db, `caract:${categoria}`, 30, async () =>
    lista(await api(db, "GET", `/catalogo/categorias/${encodeURIComponent(categoria)}/caracteristicas`))
  );
  return new Set(items.map((x) => idDe(x).toUpperCase()));
}

const PARTIDOS: Record<string, string> = {
  "san-vicente": "San Vicente",
  "presidente-peron": "Presidente Peron",
  "almirante-brown": "Almirante Brown",
  canuelas: "Canuelas",
  brandsen: "Coronel Brandsen",
  "esteban-echeverria": "Esteban Echeverria",
  "florencio-varela": "Florencio Varela",
};

/** Localidades conocidas de la zona → partido donde buscarlas en Argenprop. */
const LOCALIDADES_CONOCIDAS: [RegExp, string, string][] = [
  [/guernica|ayres/i, "Presidente Peron", "Guernica"],
  [/domselaar/i, "San Vicente", "Domselaar"],
  [/korn/i, "San Vicente", "Alejandro Korn"],
  [/canning/i, "San Vicente", "San Vicente"],
  [/glew/i, "Almirante Brown", "Glew"],
  [/rivadavia/i, "Almirante Brown", "Ministro Rivadavia"],
];

async function localidadId(db: SupabaseClient, partidoSlug: string | null, localidad: string | null): Promise<string> {
  let partidoNombre = PARTIDOS[partidoSlug ?? ""] ?? partidoSlug ?? "San Vicente";
  let locNombre = localidad ?? "";
  for (const [re, p, l] of LOCALIDADES_CONOCIDAS) {
    if (re.test(localidad ?? "")) {
      partidoNombre = p;
      locNombre = l;
      break;
    }
  }
  const clave = `loc:${norm(partidoNombre)}:${norm(locNombre)}`;
  const r = await conCache(db, clave, 90, async () => {
    const paises = lista(await api(db, "GET", "/localizacion/paises"));
    const ar = buscar(paises, "Argentina");
    if (!ar) throw new ErrorArgenprop("No se encontró Argentina en el catálogo de Argenprop.");
    const provs = lista(await api(db, "GET", `/localizacion/paises/${idDe(ar)}/provincias`));
    const prov = buscar(provs, "Buenos Aires", "Bs.As. G.B.A. Zona Sur", "GBA Sur", "Buenos Aires Costa Atlantica");
    const candidatasProv = prov ? [prov, ...provs.filter((p) => p !== prov)] : provs;
    for (const pv of candidatasProv) {
      if (!/buenos aires|bs ?as|gba/i.test(norm(nombreDe(pv)))) continue;
      const partidos = lista(await api(db, "GET", `/localizacion/provincias/${idDe(pv)}/partidos`));
      const pa = buscar(partidos, partidoNombre);
      if (!pa) continue;
      const locs = lista(await api(db, "GET", `/localizacion/partidos/${idDe(pa)}/localidades`));
      const lo = buscar(locs, locNombre, partidoNombre) ?? locs[0];
      if (lo) return { id: idDe(lo), nombre: nombreDe(lo) };
    }
    throw new ErrorArgenprop(`No se encontró la localidad "${locNombre || partidoNombre}" en Argenprop.`);
  });
  return (r as { id: string }).id;
}

// ---------- Armado de avisos ----------

/** Argenprop no permite teléfonos, mails ni webs en la descripción: se sacan. */
export function limpiarDescripcion(html: string): string {
  return textoPlano(html ?? "")
    .split("\n")
    .filter((l) => !/whats ?app|wa\.me|llam[aá]|tel[eé]fono|cel(ular)?[: ]|contact[aá]nos|escrib[ií]nos/i.test(l))
    .join("\n")
    .replace(/https?:\/\/\S+|www\.\S+|\S+\.(com|app|ar|net)(\.ar)?\b\S*/gi, "")
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "")
    .replace(/(\+?\d[\d\s().-]{7,}\d)/g, (m) => (m.replace(/\D/g, "").length >= 8 ? "" : m))
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function titulo(t: string) {
  const limpio = t.replace(/\s+/g, " ").trim();
  return limpio.length > 90 ? `${limpio.slice(0, 87)}...` : limpio;
}

type Caract = { Id: string; Valor: string };

function caracteristicas(disponibles: Set<string>, pares: [string[], number | string | null | undefined][]): Caract[] {
  const out: Caract[] = [];
  for (const [ids, v] of pares) {
    if (v === null || v === undefined || v === "" || (typeof v === "number" && !Number.isFinite(v))) continue;
    const id = ids.find((i) => disponibles.has(i));
    if (id) out.push({ Id: id, Valor: String(v) });
  }
  return out;
}

const fotosDe = (fotos: unknown): { Tipo: string; Url: string }[] =>
  (Array.isArray(fotos) ? (fotos as string[]) : [])
    .filter((u) => typeof u === "string" && /^https:\/\//.test(u) && !/ibb\.co\//.test(u))
    .slice(0, 30)
    .map((Url) => ({ Tipo: "FOTO", Url }));

export async function armarAvisoPropiedad(db: SupabaseClient, p: Item, codigo: string) {
  const tipo = String(p.tipo ?? "terreno");
  const categoria = await categoriaPara(db, tipo);
  const disp = await caracteristicasDe(db, categoria);
  const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));
  const supTotal = num(p.sup_total) ?? (num(p.hectareas) ? Number(p.hectareas) * 10000 : null);
  const precio = num(p.precio) ?? num(p.precio_contado);
  const operacion = p.operacion === "alquiler" ? "ALQUILER" : "VENTA";

  let descripcion = limpiarDescripcion(String(p.descripcion ?? ""));
  const extra: string[] = [];
  if (p.financiacion_directa) extra.push("Financiación directa.");
  if (num(p.anticipo)) extra.push(`Anticipo: ${p.moneda ?? "USD"} ${Number(p.anticipo).toLocaleString("es-AR")}.`);
  if (num(p.hectareas)) extra.push(`Superficie: ${p.hectareas} hectáreas.`);
  if (extra.length) descripcion = [descripcion, extra.join(" ")].filter(Boolean).join("\n\n");
  if (descripcion.length < 30) descripcion = `${p.titulo}. ${descripcion}`.trim();

  return {
    IdAnunciante: ID_ANUNCIANTE,
    Codigo: codigo,
    Titulo: titulo(String(p.titulo)),
    Descripcion: descripcion,
    AptoCredito: operacion === "VENTA" ? Boolean(p.apto_credito) : false,
    Categoria: { Tipo: categoria },
    Publicacion: { Visible: true },
    Precio: {
      ...(precio ? { Monto: precio } : {}),
      Moneda: p.moneda === "ARS" ? "ARS" : "USD",
      Operacion: operacion,
      Mostrar: Boolean(precio),
    },
    Caracteristicas: caracteristicas(disp, [
      [["SUPERFICIE_TOTAL", "SUPERFICIE_TERRENO", "SUPERFICIE"], supTotal],
      [["SUPERFICIE_CUBIERTA"], num(p.sup_cubierta)],
      [["CANTIDAD_AMBIENTES"], num(p.ambientes)],
      [["CANTIDAD_DORMITORIOS"], num(p.dormitorios)],
      [["CANTIDAD_BANOS", "CANTIDAD_BAÑOS"], num(p.banos)],
      [["EXPENSAS"], num(p.expensas)],
    ]),
    Multimedia: fotosDe(p.fotos),
    Localizacion: {
      ...(p.direccion && !/^https?:/i.test(String(p.direccion)) ? { Calle: { Nombre: String(p.direccion).slice(0, 80), Numero: "" } } : {}),
      Localidad: { Id: await localidadId(db, (p.partido as string) ?? null, (p.localidad as string) ?? null) },
    },
    Contacto: CONTACTO_AVISO,
  };
}

export async function armarAvisoProyecto(db: SupabaseClient, pr: Item, lotes: Item[], fotos: string[], codigo: string) {
  const categoria = await categoriaPara(db, "terreno");
  const disp = await caracteristicasDe(db, categoria);
  const precios = lotes.map((l) => Number(l.precio_usd)).filter((n) => n > 0);
  const sups = lotes.map((l) => Number(l.superficie_m2)).filter((n) => n > 0);
  const desde = precios.length ? Math.min(...precios) : null;
  const sup = sups.length ? Math.min(...sups) : null;
  let descripcion = limpiarDescripcion(String(pr.descripcion ?? ""));
  descripcion = [
    descripcion,
    `${lotes.length} lotes disponibles${sup ? ` desde ${sup} m²` : ""}${desde ? `, desde USD ${desde.toLocaleString("es-AR")}` : ""}.`,
  ]
    .filter(Boolean)
    .join("\n\n");
  const ubic = `${pr.ubicacion ?? ""} ${pr.nombre ?? ""}`;
  const partido = /san vicente|arroyos|liebres|perdices/i.test(ubic) ? "san-vicente" : "presidente-peron";
  return {
    IdAnunciante: ID_ANUNCIANTE,
    Codigo: codigo,
    Titulo: titulo(`Lotes en ${String(pr.nombre).split(/\s[-–|]\s/)[0]}${sup ? ` desde ${sup} m²` : ""}`),
    Descripcion: descripcion,
    AptoCredito: false,
    Categoria: { Tipo: categoria },
    Publicacion: { Visible: true },
    Precio: { ...(desde ? { Monto: desde } : {}), Moneda: "USD", Operacion: "VENTA", Mostrar: Boolean(desde) },
    Caracteristicas: caracteristicas(disp, [[["SUPERFICIE_TOTAL", "SUPERFICIE_TERRENO", "SUPERFICIE"], sup]]),
    Multimedia: fotosDe(fotos),
    Localizacion: { Localidad: { Id: await localidadId(db, partido, ubic) } },
    Contacto: CONTACTO_AVISO,
  };
}

// ---------- Sincronización ----------

export type ResultadoSync = { publicados: number; actualizados: number; dadosDeBaja: number; errores: { titulo: string; error: string }[] };

async function codigoPara(db: SupabaseClient, origen: "propiedad" | "proyecto", refId: string) {
  const { data } = await db.from("argenprop_avisos").select("codigo, id_argenprop, estado").eq("origen", origen).eq("ref_id", refId).maybeSingle();
  if (data) return { codigo: data.codigo as string, existe: Boolean(data.id_argenprop) || data.estado === "publicado", estado: data.estado as string };
  const codigo = `DNZ${origen === "proyecto" ? "D" : "P"}_${refId.replace(/-/g, "").slice(0, 10).toUpperCase()}`;
  await db.from("argenprop_avisos").insert({ origen, ref_id: refId, codigo });
  return { codigo, existe: false, estado: "pendiente" };
}

async function publicarOActualizar(
  db: SupabaseClient,
  origen: "propiedad" | "proyecto",
  refId: string,
  armar: (codigo: string) => Promise<unknown>,
  res: ResultadoSync,
  nombre: string,
  estadoFinal: "publicado" | "vendido" | "alquilado"
) {
  const { codigo, existe, estado } = await codigoPara(db, origen, refId);
  try {
    const aviso = await armar(codigo);
    let id: number | null = null;
    if (existe) {
      await api(db, "PUT", "/avisos", aviso);
      if (estado !== "publicado" && estadoFinal === "publicado") await api(db, "PUT", `/avisos/${codigo}/publicado`);
      res.actualizados++;
    } else {
      const r = await api<{ Result?: number }>(db, "POST", "/avisos", aviso);
      id = typeof r?.Result === "number" ? r.Result : null;
      res.publicados++;
    }
    if (estadoFinal !== "publicado") await api(db, "PUT", `/avisos/${codigo}/estado/${estadoFinal}`);
    await db
      .from("argenprop_avisos")
      .update({ estado: estadoFinal, ultimo_error: null, sincronizado_en: new Date().toISOString(), ...(id ? { id_argenprop: id } : {}) })
      .eq("codigo", codigo);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    res.errores.push({ titulo: nombre, error: msg });
    await db.from("argenprop_avisos").update({ ultimo_error: msg.slice(0, 500), sincronizado_en: new Date().toISOString() }).eq("codigo", codigo);
  }
}

async function suspender(db: SupabaseClient, codigo: string, res: ResultadoSync) {
  try {
    await api(db, "PUT", `/avisos/${codigo}/estado/suspendido`);
    await db.from("argenprop_avisos").update({ estado: "suspendido", ultimo_error: null, sincronizado_en: new Date().toISOString() }).eq("codigo", codigo);
    res.dadosDeBaja++;
  } catch (e) {
    res.errores.push({ titulo: codigo, error: e instanceof Error ? e.message : String(e) });
  }
}

/** Publica en Argenprop todo lo publicado en la web y suspende lo que se despublicó. */
export async function sincronizarArgenprop(db: SupabaseClient, soloRefId?: string): Promise<ResultadoSync> {
  const res: ResultadoSync = { publicados: 0, actualizados: 0, dadosDeBaja: 0, errores: [] };

  // Propiedades
  let qp = db.from("propiedades").select("*");
  if (soloRefId) qp = qp.eq("id", soloRefId);
  const { data: props } = await qp;
  for (const p of (props ?? []) as Item[]) {
    const id = String(p.id);
    if (!p.publicado) {
      const { data: a } = await db.from("argenprop_avisos").select("codigo, estado").eq("origen", "propiedad").eq("ref_id", id).maybeSingle();
      if (a && a.estado !== "suspendido" && a.estado !== "pendiente") await suspender(db, a.codigo as string, res);
      continue;
    }
    const estadoFinal = p.vendido ? (p.operacion === "alquiler" ? "alquilado" : "vendido") : "publicado";
    await publicarOActualizar(db, "propiedad", id, (c) => armarAvisoPropiedad(db, p, c), res, String(p.titulo), estadoFinal);
  }

  // Desarrollos (proyectos publicados con lotes disponibles)
  let qr = db.from("proyectos").select("*");
  if (soloRefId) qr = qr.eq("id", soloRefId);
  const { data: proys } = await qr;
  for (const pr of (proys ?? []) as Item[]) {
    const id = String(pr.id);
    const { data: lotes } = await db.from("lotes").select("precio_usd, superficie_m2").eq("proyecto_id", id).eq("estado", "disponible");
    if (!pr.publicado || !lotes?.length) {
      const { data: a } = await db.from("argenprop_avisos").select("codigo, estado").eq("origen", "proyecto").eq("ref_id", id).maybeSingle();
      if (a && a.estado !== "suspendido" && a.estado !== "pendiente") await suspender(db, a.codigo as string, res);
      continue;
    }
    const { data: gal } = await db.from("galeria").select("url").eq("proyecto_id", id).order("orden");
    const fotos = [pr.imagen_portada as string, ...((gal ?? []).map((g) => g.url as string))].filter(Boolean);
    await publicarOActualizar(db, "proyecto", id, (c) => armarAvisoProyecto(db, pr, lotes as Item[], fotos, c), res, String(pr.nombre), "publicado");
  }
  return res;
}

// ---------- Perfil de la inmobiliaria ----------

export const PERFIL_INMOBILIARIA = {
  Nombre: "Matías",
  Apellido: "De Nunzio",
  Email: "contacto@matulotes.app",
  Celular: "1127424512",
  Telefono: "1127424512",
  TelefonoWhatsApp: "1127424512",
  DisponibilidadAtencion: "Lunes a sábados de 9 a 20 hs",
};

export const INFORMACION_ADICIONAL =
  "DE NUNZIO NEGOCIOS INMOBILIARIOS — Matías De Nunzio, Martillero Público y Corredor Inmobiliario (Mat. 7886, Tomo XIV, Folio 149, Depto. Judicial La Plata). " +
  "Comercialización de lotes y desarrollos urbanos, compraventa, alquileres, tasaciones y asesoramiento en inversiones inmobiliarias en Zona Sur: " +
  "San Vicente, Presidente Perón, Guernica, Cañuelas, Brandsen y alrededores. Trabajamos con valores, ética, calidad humana y profesionalismo, " +
  "con transparencia, confianza y respaldo profesional en cada operación.";

export async function actualizarPerfilInmobiliaria(db: SupabaseClient) {
  await api(db, "PUT", "/inmobiliarias", PERFIL_INMOBILIARIA);
  await api(db, "PUT", `/inmobiliarias/${ID_ANUNCIANTE}/informacionadicional`, { InformacionAdicional: INFORMACION_ADICIONAL });
}

// ---------- Consultas (mensajes) ----------

/** Busca un valor en un objeto anidado por varios nombres posibles de clave. */
export function campo(obj: unknown, ...claves: string[]): string | null {
  const objetivo = claves.map((c) => c.toLowerCase());
  const pila: unknown[] = [obj];
  while (pila.length) {
    const o = pila.shift();
    if (!o || typeof o !== "object") continue;
    for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
      if (objetivo.includes(k.toLowerCase()) && (typeof v === "string" || typeof v === "number") && String(v).trim()) return String(v).trim();
    }
    for (const v of Object.values(o as Record<string, unknown>)) if (v && typeof v === "object") pila.push(v);
  }
  return null;
}
