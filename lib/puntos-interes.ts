import type { PuntoInteres } from "@/lib/tasador";

/**
 * Puntos de interés cercanos a unas coordenadas, con datos reales de OpenStreetMap (Overpass API):
 * transporte (estaciones y líneas de tren con su recorrido, paradas y líneas de colectivo),
 * accesos (avenidas y rutas), educación, salud, plazas, comercios, seguridad y bancos.
 * Distancias en línea recta. Si el servicio no responde, devuelve una lista vacía: nunca se inventan datos.
 */

type Cat = { categoria: string; grupo: string; max: number; test: (t: Record<string, string>) => boolean; filtro: string };

/** Orden de los grupos en el informe. */
export const GRUPOS_PUNTOS = ["Transporte", "Accesos", "Educación", "Salud", "Plazas y espacios verdes", "Comercios", "Seguridad", "Bancos"] as const;

const CATEGORIAS: Cat[] = [
  { categoria: "Estación de tren", grupo: "Transporte", max: 2, filtro: '["railway"="station"]', test: (t) => t.railway === "station" },
  { categoria: "Parada de colectivo", grupo: "Transporte", max: 2, filtro: '["highway"="bus_stop"]', test: (t) => t.highway === "bus_stop" },
  { categoria: "Escuela", grupo: "Educación", max: 3, filtro: '["amenity"="school"]', test: (t) => t.amenity === "school" },
  { categoria: "Jardín de infantes", grupo: "Educación", max: 1, filtro: '["amenity"="kindergarten"]', test: (t) => t.amenity === "kindergarten" },
  { categoria: "Universidad / instituto", grupo: "Educación", max: 1, filtro: '["amenity"~"^(university|college)$"]', test: (t) => t.amenity === "university" || t.amenity === "college" },
  { categoria: "Hospital", grupo: "Salud", max: 2, filtro: '["amenity"="hospital"]', test: (t) => t.amenity === "hospital" },
  { categoria: "Centro de salud", grupo: "Salud", max: 2, filtro: '["amenity"~"^(clinic|doctors)$"]', test: (t) => t.amenity === "clinic" || t.amenity === "doctors" },
  { categoria: "Farmacia", grupo: "Salud", max: 1, filtro: '["amenity"="pharmacy"]', test: (t) => t.amenity === "pharmacy" },
  { categoria: "Plaza", grupo: "Plazas y espacios verdes", max: 2, filtro: '["leisure"="park"]', test: (t) => t.leisure === "park" },
  { categoria: "Plaza", grupo: "Plazas y espacios verdes", max: 2, filtro: '["place"="square"]', test: (t) => t.place === "square" },
  { categoria: "Supermercado", grupo: "Comercios", max: 2, filtro: '["shop"="supermarket"]', test: (t) => t.shop === "supermarket" },
  { categoria: "Comisaría", grupo: "Seguridad", max: 1, filtro: '["amenity"="police"]', test: (t) => t.amenity === "police" },
  { categoria: "Banco", grupo: "Bancos", max: 1, filtro: '["amenity"="bank"]', test: (t) => t.amenity === "bank" },
];

const RADIO_M = 4000;
const RADIO_COLECTIVO_M = 800;
const RADIO_TREN_M = 4000;
const RADIO_RUTAS_M = 3000;
const VIAS = /^(motorway|trunk|primary|secondary)$/;

function distanciaM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const rad = (g: number) => (g * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

type Elemento = {
  type: "node" | "way" | "relation";
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  geometry?: { lat: number; lon: number }[];
  tags?: Record<string, string>;
};

const recorrido = (t: Record<string, string>) => (t.from && t.to ? `${t.from} – ${t.to}` : "");

export async function buscarPuntosDeInteres(lat: number, lng: number): Promise<PuntoInteres[]> {
  const aqui = `${lat},${lng}`;
  const pois = CATEGORIAS.map((c) => `nwr${c.filtro}(around:${RADIO_M},${aqui});`).join("");
  const query =
    `[out:json][timeout:25];` +
    `(${pois})->.p;.p out center tags;` +
    `rel["route"="bus"](around:${RADIO_COLECTIVO_M},${aqui})->.b;.b out tags;` +
    `rel["route"="train"](around:${RADIO_TREN_M},${aqui})->.t;.t out tags;` +
    `way["highway"~"^(motorway|trunk|primary|secondary)$"](around:${RADIO_RUTAS_M},${aqui})->.r;.r out tags geom;`;
  let elementos: Elemento[] = [];
  try {
    const res = await fetch("https://overpass-api.de/api/interpreter", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "matulotes.app tasador" },
      body: `data=${encodeURIComponent(query)}`,
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) return [];
    elementos = ((await res.json()) as { elements?: Elemento[] }).elements ?? [];
  } catch {
    return [];
  }

  const salida: PuntoInteres[] = [];

  // Líneas de tren que pasan por la zona, con su recorrido (origen – destino).
  const trenes = new Map<string, string>();
  for (const e of elementos) {
    const t = e.tags ?? {};
    if (e.type !== "relation" || t.route !== "train") continue;
    const nombre = (t.name ?? t.ref ?? "").trim();
    if (!nombre) continue;
    const linea = nombre.split(":")[0].trim();
    const r = recorrido(t);
    const texto = r ? `${linea}: ${r}` : nombre;
    if (!trenes.has(texto)) trenes.set(texto, texto);
  }

  // Líneas de colectivo que pasan a menos de 800 m.
  const colectivos = new Set<string>();
  for (const e of elementos) {
    const t = e.tags ?? {};
    if (e.type !== "relation" || t.route !== "bus") continue;
    const ref = (t.ref ?? "").trim();
    if (ref) colectivos.add(ref);
  }

  // Puntos con ubicación: el más cercano de cada categoría (o los N más cercanos).
  const candidatos: (PuntoInteres & { idx: number; distancia: number })[] = [];
  for (const e of elementos) {
    if (e.type === "relation") continue;
    const t = e.tags ?? {};
    if (t.highway && VIAS.test(t.highway)) continue;
    const plat = e.lat ?? e.center?.lat;
    const plng = e.lon ?? e.center?.lon;
    if (plat == null || plng == null) continue;
    const idx = CATEGORIAS.findIndex((c) => c.test(t));
    if (idx < 0) continue;
    let nombre = (t.name ?? "").trim();
    if (!nombre && CATEGORIAS[idx].categoria === "Parada de colectivo") nombre = "Parada de colectivo";
    if (!nombre) continue; // sin nombre no aporta al informe
    candidatos.push({ nombre, categoria: CATEGORIAS[idx].categoria, grupo: CATEGORIAS[idx].grupo, distancia: Math.round(distanciaM(lat, lng, plat, plng)), idx });
  }
  candidatos.sort((a, b) => a.distancia - b.distancia);
  const usados = new Map<string, number>();
  const vistos = new Set<string>();
  for (const c of candidatos) {
    const clave = `${c.categoria}|${c.nombre.toLowerCase()}`;
    if (vistos.has(clave) || (usados.get(c.categoria) ?? 0) >= CATEGORIAS[c.idx].max) continue;
    vistos.add(clave);
    usados.set(c.categoria, (usados.get(c.categoria) ?? 0) + 1);
    salida.push({ nombre: c.nombre, categoria: c.categoria, grupo: c.grupo, distancia: c.distancia });
  }

  for (const linea of [...trenes.values()].sort()) salida.push({ nombre: linea, categoria: "Línea de tren", grupo: "Transporte" });
  if (colectivos.size) {
    const refs = [...colectivos].sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
    salida.push({ nombre: `Líneas ${refs.join(", ")}`, categoria: "Colectivos (a menos de 800 m)", grupo: "Transporte" });
  }

  // Avenidas y rutas: distancia al tramo más cercano.
  const vias = new Map<string, number>();
  for (const e of elementos) {
    const t = e.tags ?? {};
    if (e.type !== "way" || !t.highway || !VIAS.test(t.highway)) continue;
    const nombre = [t.name, t.ref && !(t.name ?? "").includes(t.ref) ? `(${t.ref})` : ""].filter(Boolean).join(" ").trim();
    if (!nombre) continue;
    let min = Infinity;
    for (const p of e.geometry ?? []) min = Math.min(min, distanciaM(lat, lng, p.lat, p.lon));
    if (!Number.isFinite(min)) continue;
    vias.set(nombre, Math.min(vias.get(nombre) ?? Infinity, Math.round(min)));
  }
  [...vias.entries()]
    .sort((a, b) => a[1] - b[1])
    .slice(0, 5)
    .forEach(([nombre, distancia]) => salida.push({ nombre, categoria: "Avenida / ruta", grupo: "Accesos", distancia }));

  const orden = (g?: string) => {
    const i = (GRUPOS_PUNTOS as readonly string[]).indexOf(g ?? "");
    return i < 0 ? 99 : i;
  };
  return salida.sort((a, b) => orden(a.grupo) - orden(b.grupo) || (a.distancia ?? 1e9) - (b.distancia ?? 1e9));
}

/** "850 m", "1,6 km" o "En la zona" (líneas de tren y colectivo). */
export const formatoDistancia = (m: number | null | undefined) =>
  m == null ? "En la zona" : m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace(".", ",")} km`;
