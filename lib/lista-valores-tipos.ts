/** Lista de valores: tipos y textos compartidos por el panel, el PDF, el mapa y el asistente. Sin dependencias de servidor. */
export type RenglonValor = { titulo: string; valor: string };

export type BarrioLista = {
  id: string;
  orden: number;
  visible: boolean;
  slug: string;
  nombre: string;
  /** Va en itálica al lado del nombre ("Etapa 1"). */
  etapa: string | null;
  zona: string;
  medida: string;
  renglones: RenglonValor[];
  escritura: string | null;
  etiqueta: string | null;
  color: string;
  mapsUrl: string | null;
  lat: number | null;
  lng: number | null;
};

export type ConfigLista = { periodo: string; nota: string };

export const COLORES_PIN = ["#b8860b", "#e8590c", "#c2255c", "#2b8a3e", "#1971c2", "#6741d9", "#0c8599", "#e03131", "#7a4a1d", "#495057", "#5c940d", "#0b3d91"];

export const nombreCompleto = (b: Pick<BarrioLista, "nombre" | "etapa">) => [b.nombre, b.etapa].filter(Boolean).join(" ");

/* eslint-disable @typescript-eslint/no-explicit-any */
export function filaABarrio(f: any): BarrioLista {
  return {
    id: f.id,
    orden: f.orden,
    visible: f.visible,
    slug: f.slug,
    nombre: f.nombre,
    etapa: f.etapa,
    zona: f.zona,
    medida: f.medida,
    renglones: Array.isArray(f.renglones) ? f.renglones : [],
    escritura: f.escritura,
    etiqueta: f.etiqueta,
    color: f.color,
    mapsUrl: f.maps_url,
    lat: f.lat,
    lng: f.lng,
  };
}

/** Texto de la lista para el asistente de IA. */
export function textoListaParaIA(barrios: BarrioLista[], config: ConfigLista | null): string {
  if (!barrios.length) return "";
  const lineas = barrios.map((b) => {
    const datos = [`${nombreCompleto(b)} (${b.zona})`, b.medida, b.escritura, b.etiqueta].filter(Boolean).join(", ");
    return `- ${datos}: ${b.renglones.map((r) => `${r.titulo}: ${r.valor}`).join("; ") || "valor a confirmar"}.`;
  });
  return [
    `LISTA DE VALORES VIGENTE (${config?.periodo ?? "actual"}). Si algún precio, medida o zona de otro texto o del resto del catálogo no coincide, manda esta lista.`,
    config?.nota ?? "",
    ...lineas,
  ]
    .filter(Boolean)
    .join("\n");
}
