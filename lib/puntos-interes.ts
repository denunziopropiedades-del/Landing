import type { PuntoInteres } from "@/lib/tasador";

/**
 * Puntos de interés cercanos a unas coordenadas, con datos reales de OpenStreetMap (Overpass API).
 * Devuelve el más cercano de cada categoría (y hasta 2 escuelas), con distancia en línea recta.
 * Si el servicio no responde, devuelve una lista vacía: nunca se inventan puntos.
 */

const CATEGORIAS: { categoria: string; filtro: string; max: number }[] = [
  { categoria: "Escuela", filtro: '["amenity"="school"]', max: 2 },
  { categoria: "Jardín de infantes", filtro: '["amenity"="kindergarten"]', max: 1 },
  { categoria: "Hospital", filtro: '["amenity"="hospital"]', max: 1 },
  { categoria: "Centro de salud", filtro: '["amenity"~"^(clinic|doctors)$"]', max: 1 },
  { categoria: "Farmacia", filtro: '["amenity"="pharmacy"]', max: 1 },
  { categoria: "Supermercado", filtro: '["shop"="supermarket"]', max: 1 },
  { categoria: "Estación de tren", filtro: '["railway"="station"]', max: 1 },
  { categoria: "Plaza / parque", filtro: '["leisure"="park"]', max: 1 },
  { categoria: "Comisaría", filtro: '["amenity"="police"]', max: 1 },
  { categoria: "Banco", filtro: '["amenity"="bank"]', max: 1 },
];

const RADIO_M = 4000;

function distanciaM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const rad = (g: number) => (g * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export async function buscarPuntosDeInteres(lat: number, lng: number): Promise<PuntoInteres[]> {
  const partes = CATEGORIAS.map((c) => `nwr${c.filtro}(around:${RADIO_M},${lat},${lng});`).join("");
  const query = `[out:json][timeout:20];(${partes});out center tags;`;
  try {
    const res = await fetch("https://overpass-api.de/api/interpreter", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "matulotes.app tasador" },
      body: `data=${encodeURIComponent(query)}`,
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      elements?: { lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }[];
    };
    const candidatos: (PuntoInteres & { orden: number })[] = [];
    for (const e of json.elements ?? []) {
      const plat = e.lat ?? e.center?.lat;
      const plng = e.lon ?? e.center?.lon;
      const tags = e.tags ?? {};
      if (plat == null || plng == null) continue;
      const cat = CATEGORIAS.findIndex((c) => coincide(c.categoria, tags));
      if (cat < 0) continue;
      const nombre = (tags.name ?? "").trim();
      if (!nombre) continue; // sin nombre no aporta al informe
      candidatos.push({ nombre, categoria: CATEGORIAS[cat].categoria, distancia: Math.round(distanciaM(lat, lng, plat, plng)), orden: cat });
    }
    candidatos.sort((a, b) => a.distancia - b.distancia);
    const usados = new Map<string, number>();
    const vistos = new Set<string>();
    const salida: PuntoInteres[] = [];
    for (const c of candidatos) {
      const max = CATEGORIAS[c.orden].max;
      const clave = `${c.categoria}|${c.nombre.toLowerCase()}`;
      if (vistos.has(clave) || (usados.get(c.categoria) ?? 0) >= max) continue;
      vistos.add(clave);
      usados.set(c.categoria, (usados.get(c.categoria) ?? 0) + 1);
      salida.push({ nombre: c.nombre, categoria: c.categoria, distancia: c.distancia });
    }
    return salida.sort((a, b) => a.distancia - b.distancia).slice(0, 12);
  } catch {
    return [];
  }
}

function coincide(categoria: string, t: Record<string, string>): boolean {
  switch (categoria) {
    case "Escuela":
      return t.amenity === "school";
    case "Jardín de infantes":
      return t.amenity === "kindergarten";
    case "Hospital":
      return t.amenity === "hospital";
    case "Centro de salud":
      return t.amenity === "clinic" || t.amenity === "doctors";
    case "Farmacia":
      return t.amenity === "pharmacy";
    case "Supermercado":
      return t.shop === "supermarket";
    case "Estación de tren":
      return t.railway === "station";
    case "Plaza / parque":
      return t.leisure === "park";
    case "Comisaría":
      return t.amenity === "police";
    case "Banco":
      return t.amenity === "bank";
    default:
      return false;
  }
}

/** "850 m" o "1,6 km". */
export const formatoDistancia = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace(".", ",")} km`);
