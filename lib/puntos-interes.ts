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
export const GRUPOS_PUNTOS = ["Transporte", "Accesos", "Educación", "Salud", "Plazas y espacios verdes", "Comercios", "Seguridad", "Bancos"] as const;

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
  plaza: { categoria: "Plaza", grupo: "Plazas y espacios verdes", max: 2 },
  super: { categoria: "Supermercado", grupo: "Comercios", max: 2 },
  policia: { categoria: "Comisaría", grupo: "Seguridad", max: 1 },
  banco: { categoria: "Banco", grupo: "Bancos", max: 1 },
} satisfies Record<string, Rubro>;
type ClaveRubro = keyof typeof R;

const RADIO_M = 4000;
const RADIO_COLECTIVO_M = 800;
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

const FILTROS_OSM: { filtro: string; radio?: number; rubro: (t: Record<string, string>) => ClaveRubro | null }[] = [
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
  { filtro: '["shop"="supermarket"]', rubro: (t) => (t.shop === "supermarket" ? "super" : null) },
  { filtro: '["amenity"="police"]', rubro: (t) => (t.amenity === "police" ? "policia" : null) },
  { filtro: '["amenity"="bank"]', rubro: (t) => (t.amenity === "bank" ? "banco" : null) },
];

type ResultadoOsm = { candidatos: Candidato[]; trenes: string[]; colectivos: string[]; vias: { nombre: string; distancia: number }[] };


async function buscarOsm(lat: number, lng: number): Promise<ResultadoOsm | null> {
  const aqui = `${lat},${lng}`;
  // Radios acotados por rubro para que la consulta sea liviana y responda rápido.
  const pois = FILTROS_OSM.map((f) => `nwr${f.filtro}(around:${f.radio ?? RADIO_M},${aqui});`).join("");
  const query =
    `[out:json][timeout:25];` +
    `(${pois})->.p;.p out center tags;` +
    `rel["route"="bus"](around:${RADIO_COLECTIVO_M},${aqui})->.b;.b out tags;` +
    `rel["route"="train"](around:${RADIO_TREN_M},${aqui})->.t;.t out tags;` +
    `way["highway"~"^(motorway|trunk|primary)$"](around:${RADIO_RUTAS_M},${aqui})->.r;.r out tags geom;`;
  // El servidor principal de Overpass suele estar saturado: se consulta en paralelo a varios
  // servidores públicos y se usa la primera respuesta válida.
  let elementos: Elemento[];
  try {
    elementos = await Promise.any(
      SERVIDORES_OVERPASS.map(async (url) => {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": USER_AGENT },
          body: `data=${encodeURIComponent(query)}`,
          signal: AbortSignal.timeout(28_000),
        });
        if (!res.ok) throw new Error(`${url} ${res.status}`);
        const json = (await res.json()) as { elements?: Elemento[]; remark?: string };
        if (!json.elements) throw new Error(`${url} sin datos`);
        return json.elements;
      })
    );
  } catch (err) {
    console.error("Puntos de interés: ningún servidor de OpenStreetMap respondió", err instanceof AggregateError ? err.errors.map(String) : err);
    return null;
  }

  // Las líneas vienen cargadas por sentido (ida y vuelta) y por servicio: se unen por sus cabeceras.
  const trenes = new Map<string, string>();
  const cabecera = (x: string) => x.replace(/^plaza\s+/i, "").trim();
  const colectivos = new Set<string>();
  const vias = new Map<string, number>();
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
        colectivos.add((t.ref ?? "").trim());
      }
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
    colectivos: [...colectivos].sort((a, b) => a.localeCompare(b, "es", { numeric: true })),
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
        locationRestriction: { circle: { center: { latitude: lat, longitude: lng }, radius: RADIO_M } },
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

export async function buscarPuntosDeInteres(lat: number, lng: number): Promise<PuntoInteres[]> {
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
    if (osm.colectivos.length)
      salida.push({ nombre: `Líneas ${osm.colectivos.join(", ")}`, categoria: "Colectivos (a menos de 800 m)", grupo: "Transporte", fuente: "OpenStreetMap" });
    for (const v of osm.vias) salida.push({ nombre: v.nombre, categoria: "Avenida / ruta", grupo: "Accesos", distancia: v.distancia, fuente: "OpenStreetMap" });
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
  return [...f].sort().join(" y ");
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
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=ar&q=${encodeURIComponent(consulta)}`;
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(10_000) });
    const json = (await res.json()) as { lat: string; lon: string; display_name: string; addresstype?: string; type?: string }[];
    const r = json[0];
    if (r && ["house", "building", "road", "street", "residential"].includes(String(r.addresstype ?? r.type)) && enZona(r.display_name)) {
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
