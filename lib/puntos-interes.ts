import type { PuntoInteres } from "@/lib/tasador";

/**
 * Puntos de interés cercanos a unas coordenadas, combinando dos fuentes reales:
 * - OpenStreetMap (Overpass API): escuelas, salud, plazas, comercios, estaciones y paradas, y además
 *   las líneas de tren (con recorrido) y de colectivo, y las avenidas y rutas cercanas.
 * - Google Maps (Places API), si está configurada GOOGLE_MAPS_API_KEY: los mismos rubros.
 * Lo que aparece en las dos fuentes se une en un solo punto. Distancias en línea recta.
 * Si una fuente no responde se usa la otra; si no responde ninguna, la lista queda vacía: nunca se inventan datos.
 */

const USER_AGENT = "matulotes.app tasador (+https://matulotes.app)";

const SERVIDORES_OVERPASS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
];

/** Orden de los grupos en el informe. */
export const GRUPOS_PUNTOS = ["Transporte", "Accesos y calles principales", "Educación", "Salud", "Plazas, parques y recreación", "Turismo", "Comercios", "Seguridad", "Bancos"] as const;

type Rubro = { categoria: string; grupo: string; max: number };
const R = {
  estacion: { categoria: "Estación de tren", grupo: "Transporte", max: 2 },
  terminal: { categoria: "Terminal de ómnibus", grupo: "Transporte", max: 1 },
  parada: { categoria: "Parada de colectivo", grupo: "Transporte", max: 2 },
  escuela: { categoria: "Escuela", grupo: "Educación", max: 3 },
  jardin: { categoria: "Jardín de infantes", grupo: "Educación", max: 1 },
  universidad: { categoria: "Universidad / instituto", grupo: "Educación", max: 1 },
  hospital: { categoria: "Hospital", grupo: "Salud", max: 2 },
  salud: { categoria: "Centro de salud", grupo: "Salud", max: 2 },
  farmacia: { categoria: "Farmacia", grupo: "Salud", max: 1 },
  plaza: { categoria: "Plaza / parque", grupo: "Plazas, parques y recreación", max: 3 },
  recreacion: { categoria: "Zona recreativa / reserva", grupo: "Plazas, parques y recreación", max: 2 },
  laguna: { categoria: "Laguna / espejo de agua", grupo: "Plazas, parques y recreación", max: 2 },
  super: { categoria: "Supermercado", grupo: "Comercios", max: 2 },
  policia: { categoria: "Comisaría", grupo: "Seguridad", max: 1 },
  banco: { categoria: "Banco", grupo: "Bancos", max: 1 },
  turismo: { categoria: "Atractivo turístico", grupo: "Turismo", max: 3 },
  museo: { categoria: "Museo", grupo: "Turismo", max: 2 },
  historico: { categoria: "Sitio histórico", grupo: "Turismo", max: 2 },
} satisfies Record<string, Rubro>;
type ClaveRubro = keyof typeof R;

const RADIO_M = 4000;
const RADIO_TURISMO_M = 10000;
const RADIO_COLECTIVO_M = 1500;
const RADIO_TREN_M = 4000;
const RADIO_RUTAS_M = 3000;
const VIAS = /^(motorway|trunk|primary|secondary)$/;

type Candidato = { nombre: string; rubro: ClaveRubro; lat: number; lng: number; distancia: number; fuentes: Set<string> };

function distanciaM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const radio = 6371000;
  const rad = (g: number) => (g * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * radio * Math.asin(Math.sqrt(a));
}

/* ───────── OpenStreetMap ───────── */

type Elemento = {
  type: "node" | "way" | "relation";
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  geometry?: { lat: number; lon: number }[];
  tags?: Record<string, string>;
};

const FILTROS_OSM: { filtro: string; radio?: number; aparte?: boolean; rubro: (t: Record<string, string>) => ClaveRubro | null }[] = [
  { filtro: '["railway"="station"]', rubro: (t) => (t.railway === "station" ? "estacion" : null) },
  { filtro: '["amenity"="bus_station"]', rubro: (t) => (t.amenity === "bus_station" ? "terminal" : null) },
  { filtro: '["highway"="bus_stop"]', radio: 1500, rubro: (t) => (t.highway === "bus_stop" ? "parada" : null) },
  { filtro: '["amenity"="school"]', radio: 3000, rubro: (t) => (t.amenity === "school" ? "escuela" : null) },
  { filtro: '["amenity"="kindergarten"]', radio: 3000, rubro: (t) => (t.amenity === "kindergarten" ? "jardin" : null) },
  { filtro: '["amenity"~"^(university|college)$"]', rubro: (t) => (t.amenity === "university" || t.amenity === "college" ? "universidad" : null) },
  { filtro: '["amenity"="hospital"]', rubro: (t) => (t.amenity === "hospital" ? "hospital" : null) },
  { filtro: '["amenity"~"^(clinic|doctors)$"]', rubro: (t) => (t.amenity === "clinic" || t.amenity === "doctors" ? "salud" : null) },
  { filtro: '["amenity"="pharmacy"]', radio: 2500, rubro: (t) => (t.amenity === "pharmacy" ? "farmacia" : null) },
  { filtro: '["leisure"="park"]', radio: 2000, rubro: (t) => (t.leisure === "park" ? "plaza" : null) },
  { filtro: '["place"="square"]', radio: 2000, rubro: (t) => (t.place === "square" ? "plaza" : null) },
  { filtro: '["leisure"~"^(nature_reserve|recreation_ground)$"]', radio: 5000, rubro: (t) => (t.leisure === "nature_reserve" || t.leisure === "recreation_ground" ? "recreacion" : null) },
  { filtro: '["natural"="water"]["name"]', radio: 5000, rubro: (t) => (t.natural === "water" ? "laguna" : null) },
  { filtro: '["shop"="supermarket"]', rubro: (t) => (t.shop === "supermarket" ? "super" : null) },
  { filtro: '["amenity"="police"]', rubro: (t) => (t.amenity === "police" ? "policia" : null) },
  { filtro: '["amenity"="bank"]', rubro: (t) => (t.amenity === "bank" ? "banco" : null) },
  // Turismo: hasta 10 km.
  { filtro: '["tourism"="museum"]', radio: RADIO_TURISMO_M, aparte: true, rubro: (t) => (t.tourism === "museum" ? "museo" : null) },
  { filtro: '["tourism"~"^(attraction|viewpoint|zoo|theme_park|aquarium)$"]', radio: RADIO_TURISMO_M, aparte: true, rubro: (t) => (/^(attraction|viewpoint|zoo|theme_park|aquarium)$/.test(t.tourism ?? "") ? "turismo" : null) },
  { filtro: '["historic"~"^(monument|castle|ruins|archaeological_site|building|manor|church|fort)$"]["name"]', radio: RADIO_TURISMO_M, aparte: true, rubro: (t) => (t.historic ? "historico" : null) },
];

export type LineaColectivoOsm = { ref: string; recorridos: string[] };
type ResultadoOsm = {
  candidatos: Candidato[];
  trenes: string[];
  colectivos: LineaColectivoOsm[];
  vias: { nombre: string; distancia: number }[];
  avenidas: { nombre: string; distancia: number }[];
  peatonales: { nombre: string; distancia: number }[];
};


/** "Glew → San Vicente" y "San Vicente → Glew" se muestran como "Glew ↔ San Vicente". */
function unirSentidos(recorridos: string[]): string[] {
  const salida: string[] = [];
  const vistos = new Set<string>();
  for (const r of recorridos) {
    const partes = r.split(/\s*(?:→|->|=>)\s*/).map((x) => x.trim()).filter(Boolean);
    if (partes.length === 2) {
      const clave = [...partes].sort().join("|").toLowerCase();
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      const inverso = recorridos.some((o) => o !== r && o.split(/\s*(?:→|->|=>)\s*/).map((x) => x.trim()).join("|").toLowerCase() === [partes[1], partes[0]].join("|").toLowerCase());
      salida.push(inverso ? `${partes[0]} ↔ ${partes[1]}` : `${partes[0]} → ${partes[1]}`);
    } else if (!vistos.has(r.toLowerCase())) {
      vistos.add(r.toLowerCase());
      salida.push(r);
    }
  }
  return salida;
}

async function buscarOsm(lat: number, lng: number): Promise<ResultadoOsm | null> {
  const aqui = `${lat},${lng}`;
  // Radios acotados por rubro para que la consulta sea liviana y responda rápido.
  const pois = FILTROS_OSM.filter((f) => !f.aparte).map((f) => `nwr${f.filtro}(around:${f.radio ?? RADIO_M},${aqui});`).join("");
  // Turismo (radio amplio) va en la segunda consulta para no cargar la principal.
  const turismo = FILTROS_OSM.filter((f) => f.aparte).map((f) => `nwr${f.filtro}(around:${f.radio ?? RADIO_M},${aqui});`).join("");
  // Dos consultas en paralelo (más livianas): lugares, trenes y rutas; y aparte colectivos, avenidas y peatonales.
  const principal =
    `[out:json][timeout:25];` +
    `(${pois})->.p;.p out center tags;` +
    `rel["route"="train"](around:${RADIO_TREN_M},${aqui})->.t;.t out tags;` +
    `way["highway"~"^(motorway|trunk|primary)$"](around:${RADIO_RUTAS_M},${aqui})->.r;.r out tags geom;`;
  const calles =
    `[out:json][timeout:25];` +
    `rel["route"="bus"](around:${RADIO_COLECTIVO_M},${aqui})->.b;.b out tags;` +
    `way["highway"~"^(secondary|tertiary)$"]["name"~"^(Av|Avda|Avenida|Bv|Boulevard|Bulevar|Diagonal)",i](around:2000,${aqui})->.a;.a out tags geom;` +
    `way["highway"="pedestrian"]["name"](around:3000,${aqui})->.pe;.pe out tags center;` +
    `(${turismo})->.tu;.tu out center tags;`;
  // El servidor principal de Overpass suele estar saturado: se consulta en paralelo a varios
  // servidores públicos y se usa la primera respuesta válida.
  const consultar = (query: string) =>
    Promise.any(
      SERVIDORES_OVERPASS.map(async (url) => {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": USER_AGENT },
          body: `data=${encodeURIComponent(query)}`,
          signal: AbortSignal.timeout(30_000),
        });
        if (!res.ok) throw new Error(`${url} ${res.status}`);
        const json = (await res.json()) as { elements?: Elemento[]; remark?: string };
        if (!json.elements) throw new Error(`${url} sin datos`);
        return json.elements;
      })
    );
  const [r1, r2] = await Promise.allSettled([consultar(principal), consultar(calles)]);
  if (r1.status === "rejected" && r2.status === "rejected") {
    console.error("Puntos de interés: ningún servidor de OpenStreetMap respondió", r1.reason instanceof AggregateError ? r1.reason.errors.map(String) : r1.reason);
    return null;
  }
  const elementos: Elemento[] = [...(r1.status === "fulfilled" ? r1.value : []), ...(r2.status === "fulfilled" ? r2.value : [])];

  // Las líneas vienen cargadas por sentido (ida y vuelta) y por servicio: se unen por sus cabeceras.
  const trenes = new Map<string, string>();
  const cabecera = (x: string) => x.replace(/^plaza\s+/i, "").trim();
  const colectivos = new Map<string, Set<string>>();
  const vias = new Map<string, number>();
  const avenidas = new Map<string, number>();
  const peatonales = new Map<string, number>();
  const candidatos: Candidato[] = [];

  for (const e of elementos) {
    const t = e.tags ?? {};
    if (e.type === "relation") {
      if (t.route === "train") {
        const nombre = (t.name ?? t.ref ?? "").trim();
        if (!nombre) continue;
        const linea = nombre.split(":")[0].replace(/\s*-\s*r[aá]pido/i, "").trim();
        const extremos = t.from && t.to ? [cabecera(t.from), cabecera(t.to)].sort((a, b) => a.localeCompare(b, "es")) : null;
        const clave = extremos ? extremos.join("|").toLowerCase() : nombre.toLowerCase();
        if (!trenes.has(clave)) trenes.set(clave, extremos ? `${linea}: ${extremos.join(" – ")}` : nombre);
      } else if (t.route === "bus" && (t.ref ?? "").trim()) {
        const ref = (t.ref ?? "").trim();
        // Recorrido: "Línea 404: Glew → San Vicente" o las etiquetas from/to.
        const tras = (t.name ?? "").split(":").slice(1).join(":").trim();
        const recorrido = t.from && t.to ? `${t.from} → ${t.to}` : tras;
        if (!colectivos.has(ref)) colectivos.set(ref, new Set());
        if (recorrido) colectivos.get(ref)!.add(recorrido);
      }
      continue;
    }
    if (e.type === "way" && (t.highway === "secondary" || t.highway === "tertiary") && t.name) {
      let min = Infinity;
      for (const p of e.geometry ?? []) min = Math.min(min, distanciaM(lat, lng, p.lat, p.lon));
      if (Number.isFinite(min)) avenidas.set(t.name, Math.min(avenidas.get(t.name) ?? Infinity, Math.round(min)));
      continue;
    }
    if (e.type === "way" && t.highway === "pedestrian" && t.name) {
      const c = e.center;
      if (c) peatonales.set(t.name, Math.min(peatonales.get(t.name) ?? Infinity, Math.round(distanciaM(lat, lng, c.lat, c.lon))));
      continue;
    }
    if (e.type === "way" && t.highway && VIAS.test(t.highway)) {
      const nombre = [t.name, t.ref && !(t.name ?? "").includes(t.ref) ? `(${t.ref})` : ""].filter(Boolean).join(" ").trim();
      if (!nombre) continue;
      let min = Infinity;
      for (const p of e.geometry ?? []) min = Math.min(min, distanciaM(lat, lng, p.lat, p.lon));
      if (Number.isFinite(min)) vias.set(nombre, Math.min(vias.get(nombre) ?? Infinity, Math.round(min)));
      continue;
    }
    const plat = e.lat ?? e.center?.lat;
    const plng = e.lon ?? e.center?.lon;
    if (plat == null || plng == null) continue;
    const rubro = FILTROS_OSM.map((f) => f.rubro(t)).find((x): x is ClaveRubro => x !== null);
    if (!rubro) continue;
    let nombre = (t.name ?? "").trim();
    if (!nombre && rubro === "parada") nombre = "Parada de colectivo";
    if (!nombre) continue; // sin nombre no aporta al informe
    candidatos.push({ nombre, rubro, lat: plat, lng: plng, distancia: Math.round(distanciaM(lat, lng, plat, plng)), fuentes: new Set(["OpenStreetMap"]) });
  }

  return {
    candidatos,
    trenes: [...trenes.values()].sort(),
    colectivos: [...colectivos.entries()]
      .map(([ref, r]) => ({ ref, recorridos: unirSentidos([...r]) }))
      .sort((a, b) => a.ref.localeCompare(b.ref, "es", { numeric: true })),
    avenidas: [...avenidas.entries()].map(([nombre, distancia]) => ({ nombre, distancia })).sort((a, b) => a.distancia - b.distancia).slice(0, 4),
    peatonales: [...peatonales.entries()].map(([nombre, distancia]) => ({ nombre, distancia })).sort((a, b) => a.distancia - b.distancia).slice(0, 2),
    vias: [...vias.entries()]
      .map(([nombre, distancia]) => ({ nombre, distancia }))
      .sort((a, b) => a.distancia - b.distancia)
      .slice(0, 5),
  };
}

/* ───────── Google Maps (Places API) ───────── */

const TIPOS_GOOGLE: Record<string, ClaveRubro> = {
  train_station: "estacion",
  subway_station: "estacion",
  light_rail_station: "estacion",
  bus_station: "terminal",
  bus_stop: "parada",
  primary_school: "escuela",
  secondary_school: "escuela",
  school: "escuela",
  preschool: "jardin",
  university: "universidad",
  hospital: "hospital",
  doctor: "salud",
  medical_lab: "salud",
  pharmacy: "farmacia",
  drugstore: "farmacia",
  park: "plaza",
  plaza: "plaza",
  supermarket: "super",
  grocery_store: "super",
  police: "policia",
  bank: "banco",
  tourist_attraction: "turismo",
  museum: "museo",
  historical_landmark: "historico",
  zoo: "turismo",
  amusement_park: "turismo",
};

/** Una búsqueda por grupo, para traer los más cercanos de cada rubro. */
const BUSQUEDAS_GOOGLE: string[][] = [
  ["train_station", "subway_station", "light_rail_station", "bus_station"],
  ["bus_stop"],
  ["primary_school", "secondary_school", "school", "preschool", "university"],
  ["hospital", "doctor", "pharmacy"],
  ["park", "plaza"],
  ["supermarket"],
  ["police", "bank"],
  ["tourist_attraction", "museum", "historical_landmark", "zoo", "amusement_park"],
];

async function buscarGoogle(lat: number, lng: number): Promise<Candidato[] | null> {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) return null;
  const consultas = BUSQUEDAS_GOOGLE.map(async (tipos) => {
    const res = await fetch("https://places.googleapis.com/v1/places:searchNearby", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": "places.displayName,places.location,places.types,places.primaryType",
      },
      body: JSON.stringify({
        includedTypes: tipos,
        maxResultCount: 10,
        rankPreference: "DISTANCE",
        languageCode: "es",
        regionCode: "AR",
        locationRestriction: { circle: { center: { latitude: lat, longitude: lng }, radius: tipos.includes("tourist_attraction") ? RADIO_TURISMO_M : RADIO_M } },
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`Places ${res.status}`);
    const json = (await res.json()) as {
      places?: { displayName?: { text?: string }; location?: { latitude: number; longitude: number }; types?: string[]; primaryType?: string }[];
    };
    const salida: Candidato[] = [];
    for (const p of json.places ?? []) {
      const nombre = (p.displayName?.text ?? "").trim();
      if (!nombre || !p.location) continue;
      const tipos = [p.primaryType, ...(p.types ?? [])].filter((x): x is string => Boolean(x));
      const rubro = tipos.map((x) => TIPOS_GOOGLE[x]).find((x): x is ClaveRubro => Boolean(x));
      if (!rubro) continue;
      const { latitude, longitude } = p.location;
      salida.push({ nombre, rubro, lat: latitude, lng: longitude, distancia: Math.round(distanciaM(lat, lng, latitude, longitude)), fuentes: new Set(["Google Maps"]) });
    }
    return salida;
  });
  const resultados = await Promise.allSettled(consultas);
  const ok = resultados.filter((r): r is PromiseFulfilledResult<Candidato[]> => r.status === "fulfilled");
  if (!ok.length) return null;
  return ok.flatMap((r) => r.value);
}

/* ───────── Unión de fuentes ───────── */

const normalizar = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\b(n|nro|numero|no)\b/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** Mismo lugar en las dos fuentes: mismo grupo y a menos de 40 m, o a menos de 200 m con nombres equivalentes. */
function mismoLugar(a: Candidato, b: Candidato): boolean {
  if (R[a.rubro].grupo !== R[b.rubro].grupo) return false;
  const d = distanciaM(a.lat, a.lng, b.lat, b.lng);
  if (d < 40) return true;
  if (d > 200) return false;
  const na = normalizar(a.nombre);
  const nb = normalizar(b.nombre);
  return na === nb || (na.length > 4 && nb.includes(na)) || (nb.length > 4 && na.includes(nb));
}

/** Línea oficial que pasa cerca (de lib/transporte, Ministerio de Transporte). */
export type LineaOficial = { linea: string; jurisdiccion: string; descripcion?: string | null; distancia: number };

export async function buscarPuntosDeInteres(
  lat: number,
  lng: number,
  lineasOficiales: LineaOficial[] | Promise<LineaOficial[]> = []
): Promise<PuntoInteres[]> {
  const [osm, google] = await Promise.all([buscarOsm(lat, lng), buscarGoogle(lat, lng).catch(() => null)]);

  // Google primero (suele tener el nombre más completo); lo de OpenStreetMap se une si es el mismo lugar.
  const unidos: Candidato[] = [];
  for (const c of [...(google ?? []), ...(osm?.candidatos ?? [])]) {
    const igual = unidos.find((u) => mismoLugar(u, c));
    if (igual) {
      for (const f of c.fuentes) igual.fuentes.add(f);
      igual.distancia = Math.min(igual.distancia, c.distancia);
    } else unidos.push({ ...c, fuentes: new Set(c.fuentes) });
  }
  unidos.sort((a, b) => a.distancia - b.distancia);

  const salida: PuntoInteres[] = [];
  const usados = new Map<ClaveRubro, number>();
  for (const c of unidos) {
    if ((usados.get(c.rubro) ?? 0) >= R[c.rubro].max) continue;
    usados.set(c.rubro, (usados.get(c.rubro) ?? 0) + 1);
    salida.push({ nombre: c.nombre, categoria: R[c.rubro].categoria, grupo: R[c.rubro].grupo, distancia: c.distancia, fuente: [...c.fuentes].sort().join(" y ") });
  }

  if (osm) {
    for (const linea of osm.trenes) salida.push({ nombre: linea, categoria: "Línea de tren", grupo: "Transporte", fuente: "OpenStreetMap" });
    for (const v of osm.vias) salida.push({ nombre: v.nombre, categoria: "Ruta / avenida principal", grupo: "Accesos y calles principales", distancia: v.distancia, fuente: "OpenStreetMap" });
    for (const v of osm.avenidas)
      if (!osm.vias.some((x) => x.nombre.startsWith(v.nombre)))
        salida.push({ nombre: v.nombre, categoria: "Avenida", grupo: "Accesos y calles principales", distancia: v.distancia, fuente: "OpenStreetMap" });
    for (const v of osm.peatonales) salida.push({ nombre: v.nombre, categoria: "Calle peatonal", grupo: "Accesos y calles principales", distancia: v.distancia, fuente: "OpenStreetMap" });
  }

  // Colectivos: qué líneas pasan cerca (recorridos oficiales) y a dónde van (OpenStreetMap, si está cargado).
  const numero = (ref: string) => (/^\d+/.exec(ref)?.[0] ?? ref).toLowerCase();
  const recorridosOsm = new Map<string, string[]>();
  for (const c of osm?.colectivos ?? []) {
    const k = numero(c.ref);
    recorridosOsm.set(k, [...(recorridosOsm.get(k) ?? []), ...c.recorridos]);
  }
  const lineasVistas = new Set<string>();
  const oficiales = await Promise.resolve(lineasOficiales).catch(() => [] as LineaOficial[]);
  // Ramales de tren oficiales (ADIF / Ministerio de Transporte) con su recorrido.
  for (const t of oficiales.filter((x) => x.jurisdiccion === "Tren")) {
    salida.push({
      nombre: `Línea ${t.linea}${t.descripcion ? `: ${t.descripcion.replace(/\s*-\s*/g, " – ")}` : ""}`,
      categoria: "Ramal de tren",
      grupo: "Transporte",
      distancia: t.distancia,
      fuente: "Ministerio de Transporte",
    });
  }
  for (const l of oficiales.filter((x) => x.jurisdiccion !== "Tren")) {
    const k = numero(l.linea);
    if (lineasVistas.has(k)) continue;
    lineasVistas.add(k);
    const destinos = unirSentidos(recorridosOsm.get(k) ?? []);
    salida.push({
      nombre: `Línea ${l.linea}${destinos.length ? `: ${destinos.join(" / ")}` : ""} (${l.jurisdiccion.toLowerCase()})`,
      categoria: "Línea de colectivo",
      grupo: "Transporte",
      distancia: l.distancia,
      fuente: destinos.length ? "Ministerio de Transporte y OpenStreetMap" : "Ministerio de Transporte",
    });
  }
  for (const [k, recorridos] of recorridosOsm) {
    if (lineasVistas.has(k)) continue;
    lineasVistas.add(k);
    const destinos = unirSentidos(recorridos);
    salida.push({ nombre: `Línea ${k.toUpperCase()}${destinos.length ? `: ${destinos.join(" / ")}` : ""}`, categoria: "Línea de colectivo", grupo: "Transporte", fuente: "OpenStreetMap" });
  }

  const orden = (g?: string) => {
    const i = (GRUPOS_PUNTOS as readonly string[]).indexOf(g ?? "");
    return i < 0 ? 99 : i;
  };
  return salida.sort((a, b) => orden(a.grupo) - orden(b.grupo) || (a.distancia ?? 1e9) - (b.distancia ?? 1e9));
}

/** Fuentes usadas en una lista de puntos ("Google Maps y OpenStreetMap"). */
export function fuentesDe(puntos: PuntoInteres[]): string {
  const f = new Set<string>();
  for (const p of puntos) for (const x of (p.fuente ?? "OpenStreetMap").split(" y ")) f.add(x);
  const lista = [...f].sort();
  return lista.length > 1 ? `${lista.slice(0, -1).join(", ")} y ${lista[lista.length - 1]}` : (lista[0] ?? "");
}

/* ───────── Ubicación a partir de la dirección ───────── */

export type UbicacionEncontrada = { lat: number; lng: number; fuente: string; texto: string };

/**
 * Busca las coordenadas de una dirección (Google si hay clave; si no, o si no la encuentra, OpenStreetMap).
 * Solo devuelve un resultado preciso (calle y altura) y dentro de la localidad o el partido indicados.
 */
export async function geocodificar(direccion: string, localidad: string | null, partido: string): Promise<UbicacionEncontrada | null> {
  const dir = direccion.trim();
  if (dir.length < 4) return null;
  const consulta = [dir, localidad, partido, "Buenos Aires", "Argentina"].filter(Boolean).join(", ");
  const enZona = (texto: string) => {
    const t = normalizar(texto);
    return [localidad, partido].filter((x): x is string => Boolean(x)).some((x) => t.includes(normalizar(x)));
  };

  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (key) {
    try {
      const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(consulta)}&region=ar&language=es&key=${key}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
      const json = (await res.json()) as {
        results?: { formatted_address: string; geometry: { location: { lat: number; lng: number }; location_type: string } }[];
      };
      const r = json.results?.[0];
      if (r && ["ROOFTOP", "RANGE_INTERPOLATED"].includes(r.geometry.location_type) && enZona(r.formatted_address)) {
        return { lat: r.geometry.location.lat, lng: r.geometry.location.lng, fuente: "Google Maps", texto: r.formatted_address };
      }
    } catch {
      /* se prueba con OpenStreetMap */
    }
  }
  // Georef (datos.gob.ar, INDEC): calle y altura oficiales, donde el municipio cargó las numeraciones.
  const conAltura = /\d{2,5}/.test(dir.replace(/\b(entre|y|esq\.?|esquina)\b.*$/i, "")) || /\by\b/i.test(dir);
  try {
    const q = new URLSearchParams({ direccion: dir.replace(/\b(av|avda)\.?\s+/i, ""), departamento: partido, max: "1" });
    if (localidad) q.set("localidad_censal", localidad);
    let res = await fetch(`https://apis.datos.gob.ar/georef/api/direcciones?${q}`, { signal: AbortSignal.timeout(10_000) });
    let json = (await res.json()) as { direcciones?: { nomenclatura: string; ubicacion: { lat: number | null; lon: number | null } }[] };
    if (!json.direcciones?.length && localidad) {
      q.delete("localidad_censal");
      res = await fetch(`https://apis.datos.gob.ar/georef/api/direcciones?${q}`, { signal: AbortSignal.timeout(10_000) });
      json = await res.json();
    }
    const r = json.direcciones?.[0];
    if (r?.ubicacion?.lat != null && r.ubicacion.lon != null) return { lat: r.ubicacion.lat, lng: r.ubicacion.lon, fuente: "Georef (datos.gob.ar)", texto: r.nomenclatura };
  } catch {
    /* se prueba con OpenStreetMap */
  }
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=ar&q=${encodeURIComponent(consulta)}`;
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(10_000) });
    const json = (await res.json()) as { lat: string; lon: string; display_name: string; addresstype?: string; type?: string }[];
    const r = json[0];
    // Con altura solo sirve el punto exacto (casa o edificio): el centro de la calle puede estar a cientos de metros.
    const tipos = conAltura ? ["house", "building"] : ["house", "building", "road", "street", "residential"];
    if (r && tipos.includes(String(r.addresstype ?? r.type)) && enZona(r.display_name)) {
      return { lat: Number(r.lat), lng: Number(r.lon), fuente: "OpenStreetMap", texto: r.display_name };
    }
  } catch {
    /* sin resultado */
  }
  return null;
}

/** "850 m", "1,6 km" o "En la zona" (líneas de tren y colectivo). */
export const formatoDistancia = (m: number | null | undefined) =>
  m == null ? "En la zona" : m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace(".", ",")} km`;
