import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Recorridos oficiales de colectivos del AMBA (Ministerio de Transporte de la Nación, datos abiertos,
 * licencia CC BY 4.0): líneas de jurisdicción nacional, provincial y municipal.
 * Se importan una vez a la tabla transporte_recorridos (solo la zona de trabajo, simplificados)
 * y se consultan para saber qué líneas pasan cerca de una propiedad.
 */

const PAQUETE = "https://datos.transporte.gob.ar/api/3/action/package_show?id=f87b93d4-ade2-44fc-a409-d3736ba9f3ba";
export const FUENTE_TRANSPORTE = "Ministerio de Transporte (datos abiertos)";

/** Zona de trabajo (con margen): de Lobos/Saladillo a Magdalena/Punta Indio. */
const ZONA = { minLat: -36.0, maxLat: -34.55, minLng: -60.2, maxLng: -56.9 };

type Geometria = { type: string; coordinates: number[][] | number[][][] };
type Feature = { properties?: Record<string, unknown>; geometry?: Geometria | null };

function distanciaM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const radio = 6371000;
  const rad = (g: number) => (g * Math.PI) / 180;
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 2 * radio * Math.asin(Math.sqrt(a));
}

/** Descarga los recorridos oficiales y los guarda simplificados (un punto cada ~120 m). */
export async function importarRecorridos(admin: SupabaseClient): Promise<number> {
  const paquete = (await (await fetch(PAQUETE, { signal: AbortSignal.timeout(20_000) })).json()) as {
    result?: { resources?: { url: string; format?: string }[] };
  };
  const urls = (paquete.result?.resources ?? [])
    .filter((r) => /geojson/i.test(r.format ?? "") && /lineasbusrmbajurisdiccion|ambalineas/i.test(r.url))
    .map((r) => r.url);
  if (!urls.length) throw new Error("No se encontraron los recorridos en datos.transporte.gob.ar");

  const lineas = new Map<string, { linea: string; jurisdiccion: string; descripcion: string | null; puntos: Set<string> }>();
  for (const url of urls) {
    const json = (await (await fetch(url, { signal: AbortSignal.timeout(60_000) })).json()) as { features?: Feature[] };
    for (const f of json.features ?? []) {
      const g = f.geometry;
      if (!g) continue;
      const tramos = (g.type === "LineString" ? [g.coordinates] : g.type === "MultiLineString" ? g.coordinates : []) as number[][][];
      // Colectivos: LINEA y JURISDICCI. Trenes (ambalineas): Linea y Descrip ("Temperley - Alejandro Korn").
      const esTren = f.properties?.Linea != null && f.properties?.LINEA == null;
      const linea = String(f.properties?.LINEA ?? f.properties?.Linea ?? "").trim();
      if (!linea) continue;
      const jurisdiccion = esTren ? "Tren" : String(f.properties?.JURISDICCI ?? "").trim();
      const descripcion = esTren ? String(f.properties?.Descrip ?? "").trim() || null : null;
      const clave = `${linea}|${jurisdiccion.toLowerCase()}|${descripcion ?? ""}`;
      let ultimo: number[] | null = null;
      for (const tramo of tramos) {
        for (const [x, y] of tramo) {
          if (y < ZONA.minLat || y > ZONA.maxLat || x < ZONA.minLng || x > ZONA.maxLng) continue;
          if (ultimo && Math.abs(ultimo[0] - x) + Math.abs(ultimo[1] - y) < 0.0012) continue;
          ultimo = [x, y];
          if (!lineas.has(clave))
            lineas.set(clave, { linea, jurisdiccion: jurisdiccion.charAt(0).toUpperCase() + jurisdiccion.slice(1).toLowerCase(), descripcion, puntos: new Set() });
          lineas.get(clave)!.puntos.add(`${x.toFixed(4)},${y.toFixed(4)}`);
        }
      }
    }
  }

  const filas = [...lineas.values()].map((l) => {
    const puntos = [...l.puntos].map((p) => p.split(",").map(Number));
    const lats = puntos.map((p) => p[1]);
    const lngs = puntos.map((p) => p[0]);
    return {
      linea: l.linea,
      jurisdiccion: l.jurisdiccion,
      descripcion: l.descripcion,
      min_lat: Math.min(...lats),
      max_lat: Math.max(...lats),
      min_lng: Math.min(...lngs),
      max_lng: Math.max(...lngs),
      puntos,
    };
  });
  await admin.from("transporte_recorridos").delete().gte("id", 0);
  for (let i = 0; i < filas.length; i += 40) {
    const { error } = await admin.from("transporte_recorridos").insert(filas.slice(i, i + 40));
    if (error) throw error;
  }
  return filas.length;
}

export type LineaCercana = { linea: string; jurisdiccion: string; descripcion?: string | null; distancia: number };

/**
 * Líneas de colectivo (a menos de `radio` metros) y ramales de tren (a menos de `radioTren`) cuyo
 * recorrido oficial pasa cerca. La más cercana primero.
 */
export async function lineasCercanas(admin: SupabaseClient, lat: number, lng: number, radio = 1000, radioTren = 4000): Promise<LineaCercana[]> {
  const margen = 0.04;
  const consultar = () =>
    admin
      .from("transporte_recorridos")
      .select("linea, jurisdiccion, descripcion, puntos")
      .lte("min_lat", lat + margen)
      .gte("max_lat", lat - margen)
      .lte("min_lng", lng + margen)
      .gte("max_lng", lng - margen);
  try {
    let { data, error } = await consultar();
    if (error) throw error;
    if (!data?.length) {
      // Primera vez (o tabla vacía): se importan los recorridos oficiales y se vuelve a consultar.
      const { count } = await admin.from("transporte_recorridos").select("id", { count: "exact", head: true });
      if (!count) {
        await importarRecorridos(admin);
        ({ data, error } = await consultar());
        if (error) throw error;
      }
    }
    const salida = new Map<string, LineaCercana>();
    for (const r of data ?? []) {
      let min = Infinity;
      for (const [x, y] of (r.puntos as number[][]) ?? []) min = Math.min(min, distanciaM(lat, lng, y, x));
      const tren = r.jurisdiccion === "Tren";
      if (min > (tren ? radioTren : radio)) continue;
      const linea = String(r.linea);
      const clave = tren ? `tren|${linea}|${r.descripcion ?? ""}` : linea;
      const previo = salida.get(clave);
      if (!previo || min < previo.distancia)
        salida.set(clave, { linea, jurisdiccion: String(r.jurisdiccion), descripcion: (r.descripcion as string | null) ?? null, distancia: Math.round(min) });
    }
    return [...salida.values()].sort((a, b) => a.distancia - b.distancia);
  } catch (err) {
    console.error("Recorridos de colectivos: no se pudieron consultar", err);
    return [];
  }
}
