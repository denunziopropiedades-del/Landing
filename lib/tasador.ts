import { z } from "zod";
import { PARTIDOS, nombrePartido } from "@/lib/zonas";

/**
 * Tasador online: estimación orientativa de valor de venta con datos básicos.
 * Método comparativo simplificado: valor unitario de referencia por partido
 * (editable desde el panel) × coeficientes de ajuste por características.
 * Sirve en servidor y navegador (sin dependencias de Node).
 */

/* ───────── Opciones del formulario ───────── */

export type GrupoTasador = "lote" | "casa" | "depto" | "comercial" | "campo";
/** Grupos con construcción (estado, antigüedad, calidad). */
export const conEdificacion = (g: GrupoTasador) => g === "casa" || g === "depto" || g === "comercial";

export const TIPOS_TASADOR = [
  { value: "lote", label: "Lote / terreno", grupo: "lote", ayuda: "Lotes en barrio abierto o cerrado" },
  { value: "casa", label: "Casa", grupo: "casa", ayuda: "Casa en lote propio" },
  { value: "quinta", label: "Quinta", grupo: "casa", ayuda: "Casaquinta con parque" },
  { value: "departamento", label: "Departamento", grupo: "depto", ayuda: "En edificio" },
  { value: "ph", label: "PH", grupo: "depto", ayuda: "Propiedad horizontal" },
  { value: "local", label: "Local comercial", grupo: "comercial", ayuda: "Local, salón u oficina" },
  { value: "campo", label: "Campo / fracción", grupo: "campo", ayuda: "Por hectárea" },
] as const;

export type TipoTasador = (typeof TIPOS_TASADOR)[number]["value"];

export const grupoDe = (tipo: string): GrupoTasador =>
  (TIPOS_TASADOR.find((t) => t.value === tipo)?.grupo ?? "lote") as GrupoTasador;

export const ENTORNOS = [
  { value: "cerrado", label: "Barrio cerrado / club de campo", factor: 1.6 },
  { value: "consolidado", label: "Barrio abierto consolidado", factor: 1.15 },
  { value: "desarrollo", label: "Zona en desarrollo", factor: 0.85 },
  { value: "rural", label: "Zona rural / periurbana", factor: 0.5 },
] as const;

export const ESCRITURAS = [
  { value: "escritura", label: "Con escritura", factor: 1 },
  { value: "boleto", label: "Boleto de compraventa", factor: 0.85 },
  { value: "posesion", label: "Posesión / cesión de derechos", factor: 0.6 },
] as const;

export const ESTADOS_CONSERVACION = [
  { value: "excelente", label: "Excelente / a estrenar", factor: 1.1 },
  { value: "muy-bueno", label: "Muy bueno", factor: 1 },
  { value: "bueno", label: "Bueno", factor: 0.9 },
  { value: "regular", label: "Regular", factor: 0.75 },
  { value: "refaccionar", label: "A refaccionar", factor: 0.55 },
] as const;

export const ANTIGUEDADES = [
  { value: "estrenar", label: "A estrenar", factor: 1.08 },
  { value: "hasta-10", label: "Hasta 10 años", factor: 1 },
  { value: "10-30", label: "De 10 a 30 años", factor: 0.9 },
  { value: "30-50", label: "De 30 a 50 años", factor: 0.8 },
  { value: "mas-50", label: "Más de 50 años", factor: 0.7 },
] as const;

export const APTITUDES = [
  { value: "agricola", label: "Agrícola", factor: 1.3 },
  { value: "mixto", label: "Mixto", factor: 1 },
  { value: "ganadero", label: "Ganadero", factor: 0.75 },
] as const;

export const ACCESOS = [
  { value: "asfalto", label: "Sobre ruta o asfalto", factor: 1.15 },
  { value: "consolidado", label: "Camino consolidado", factor: 1 },
  { value: "tierra", label: "Camino de tierra", factor: 0.88 },
] as const;

/** Extras por grupo: cada uno suma un porcentaje o un importe fijo en USD. */
export const EXTRAS: Record<GrupoTasador, { value: string; label: string; pct?: number; usd?: number }[]> = {
  lote: [
    { value: "luz", label: "Luz", pct: 4 },
    { value: "agua", label: "Agua corriente", pct: 4 },
    { value: "gas", label: "Gas natural", pct: 4 },
    { value: "cloacas", label: "Cloacas", pct: 4 },
    { value: "pavimento", label: "Calle asfaltada", pct: 6 },
    { value: "esquina", label: "Esquina", pct: 5 },
  ],
  casa: [
    { value: "cochera", label: "Cochera", usd: 4000 },
    { value: "pileta", label: "Pileta", usd: 8000 },
    { value: "quincho", label: "Quincho / parrilla", usd: 5000 },
    { value: "gas", label: "Gas natural", pct: 3 },
    { value: "pavimento", label: "Calle asfaltada", pct: 4 },
  ],
  depto: [
    { value: "cochera", label: "Cochera", pct: 8 },
    { value: "amenities", label: "Amenities (pileta, SUM)", pct: 5 },
    { value: "frente", label: "Al frente / luminoso", pct: 4 },
  ],
  comercial: [
    { value: "esquina", label: "Esquina", pct: 8 },
    { value: "avenida", label: "Sobre avenida o ruta", pct: 10 },
    { value: "vidriera", label: "Vidriera y cortina", pct: 2 },
  ],
  campo: [
    { value: "casco", label: "Casa o casco", usd: 40000 },
    { value: "galpon", label: "Galpón", usd: 15000 },
    { value: "alambrados", label: "Alambrados y aguadas", pct: 3 },
    { value: "luz", label: "Electricidad", pct: 3 },
  ],
};

/* ───────── Ficha de detalles (la completa la inmobiliaria para la tasación final) ───────── */

/** Opción con factor: multiplica el valor de la construcción (o del terreno, en servicios). */
type OpcionFactor = { value: string; label: string; factor: number };

export const CALIDADES: OpcionFactor[] = [
  { value: "basico", label: "Básico", factor: 0.97 },
  { value: "moderno", label: "Moderno", factor: 1.03 },
  { value: "premium", label: "Premium", factor: 1.06 },
];
export const TIPOS_COCINA = [
  { value: "separada", label: "Cocina separada" },
  { value: "integrada", label: "Cocina comedor (todo junto)" },
  { value: "americana", label: "Cocina integrada al living" },
] as const;
export const COCHERAS = [
  { value: "no", label: "No tiene", usdPorAuto: 0 },
  { value: "descubierta", label: "Descubierta", usdPorAuto: 1500 },
  { value: "semicubierta", label: "Semicubierta", usdPorAuto: 2500 },
  { value: "cubierta", label: "Cubierta", usdPorAuto: 4500 },
] as const;
/** USD por m² de espejo de agua. */
export const TIPOS_PILETA = [
  { value: "material", label: "De material", usdM2: 320 },
  { value: "fibra", label: "De fibra", usdM2: 260 },
  { value: "lona", label: "De lona / estructural", usdM2: 40 },
] as const;
export const TECHOS: OpcionFactor[] = [
  { value: "losa", label: "Losa", factor: 1.03 },
  { value: "teja", label: "Tejas", factor: 1.02 },
  { value: "chapa", label: "Chapa", factor: 0.95 },
];
export const PAREDES: OpcionFactor[] = [
  { value: "ladrillo", label: "Ladrillo / material tradicional", factor: 1 },
  { value: "bloque", label: "Bloque de cemento", factor: 0.95 },
  { value: "steel-frame", label: "Steel frame", factor: 0.95 },
  { value: "madera", label: "Madera", factor: 0.85 },
  { value: "prefabricada", label: "Prefabricada / premoldeada", factor: 0.8 },
];
export const FACHADAS: OpcionFactor[] = [
  { value: "normal", label: "Normal", factor: 1 },
  { value: "buena", label: "Buena", factor: 1.03 },
  { value: "elegante", label: "Elegante", factor: 1.07 },
  { value: "premium", label: "Premium", factor: 1.12 },
];
export const SERVICIO_GAS: OpcionFactor[] = [
  { value: "natural", label: "Gas natural", factor: 1.03 },
  { value: "envasado", label: "Gas envasado", factor: 1 },
  { value: "no", label: "Sin gas", factor: 0.99 },
];
export const SERVICIO_AGUA: OpcionFactor[] = [
  { value: "red", label: "Agua de red", factor: 1.03 },
  { value: "pozo", label: "Pozo / perforación", factor: 1 },
  { value: "no", label: "Sin agua", factor: 0.95 },
];
export const SERVICIO_CLOACA: OpcionFactor[] = [
  { value: "red", label: "Cloaca de red", factor: 1.03 },
  { value: "biodigestor", label: "Biodigestor", factor: 1.01 },
  { value: "pozo-ciego", label: "Pozo ciego", factor: 1 },
  { value: "no", label: "Sin desagüe", factor: 0.97 },
];
export const SERVICIO_LUZ: OpcionFactor[] = [
  { value: "si", label: "Con luz (medidor)", factor: 1 },
  { value: "no", label: "Sin luz", factor: 0.92 },
];
export const CALLES: OpcionFactor[] = [
  { value: "asfalto", label: "Asfalto", factor: 1.04 },
  { value: "mejorado", label: "Mejorado / ripio", factor: 1 },
  { value: "tierra", label: "Tierra", factor: 0.96 },
];
/** Mejoras de la ficha: importe fijo en USD (se ajusta por el estado de conservación). */
export const MEJORAS_DETALLE = [
  { value: "quincho", label: "Quincho", usd: 5000 },
  { value: "parrilla", label: "Parrilla", usd: 1200 },
  { value: "galeria", label: "Galería", usd: 2000 },
  { value: "planta-alta", label: "Planta alta", usd: 0 },
  { value: "aire", label: "Aire acondicionado", usd: 600 },
  { value: "calefaccion", label: "Calefacción central / losa radiante", usd: 2500 },
  { value: "alarma", label: "Alarma / cámaras", usd: 500 },
  { value: "porton", label: "Portón automático", usd: 800 },
] as const;

/**
 * Coeficientes de ajuste editables desde el panel (Tasador → Coeficientes).
 * Los valores de las listas de arriba son solo el punto de partida: el martillero los revisa y
 * reemplaza por su criterio profesional; se guardan en tasador_coeficientes ("fachada.elegante" → 1.07).
 */
export type Coeficientes = Record<string, number>;
export type TipoCoef = "factor" | "usd" | "usd_m2";
export const GRUPOS_COEF: { key: string; titulo: string; tipo: TipoCoef; ayuda: string; opciones: { value: string; label: string; valor: number }[] }[] = [
  { key: "calidad", titulo: "Calidad de baño y cocina", tipo: "factor", ayuda: "Multiplica el valor de la construcción", opciones: CALIDADES.map((o) => ({ value: o.value, label: o.label, valor: o.factor })) },
  { key: "techo", titulo: "Techo", tipo: "factor", ayuda: "Multiplica el valor de la construcción", opciones: TECHOS.map((o) => ({ value: o.value, label: o.label, valor: o.factor })) },
  { key: "paredes", titulo: "Paredes", tipo: "factor", ayuda: "Multiplica el valor de la construcción", opciones: PAREDES.map((o) => ({ value: o.value, label: o.label, valor: o.factor })) },
  { key: "fachada", titulo: "Fachada", tipo: "factor", ayuda: "Multiplica el valor de la construcción", opciones: FACHADAS.map((o) => ({ value: o.value, label: o.label, valor: o.factor })) },
  { key: "luz", titulo: "Luz", tipo: "factor", ayuda: "Multiplica el valor del terreno", opciones: SERVICIO_LUZ.map((o) => ({ value: o.value, label: o.label, valor: o.factor })) },
  { key: "agua", titulo: "Agua", tipo: "factor", ayuda: "Multiplica el valor del terreno", opciones: SERVICIO_AGUA.map((o) => ({ value: o.value, label: o.label, valor: o.factor })) },
  { key: "gas", titulo: "Gas", tipo: "factor", ayuda: "Multiplica el valor del terreno", opciones: SERVICIO_GAS.map((o) => ({ value: o.value, label: o.label, valor: o.factor })) },
  { key: "cloaca", titulo: "Desagüe", tipo: "factor", ayuda: "Multiplica el valor del terreno", opciones: SERVICIO_CLOACA.map((o) => ({ value: o.value, label: o.label, valor: o.factor })) },
  { key: "calle", titulo: "Calle", tipo: "factor", ayuda: "Multiplica el valor del terreno", opciones: CALLES.map((o) => ({ value: o.value, label: o.label, valor: o.factor })) },
  { key: "cochera", titulo: "Cochera", tipo: "usd", ayuda: "USD por auto", opciones: COCHERAS.filter((o) => o.value !== "no").map((o) => ({ value: o.value, label: o.label, valor: o.usdPorAuto })) },
  { key: "pileta", titulo: "Pileta", tipo: "usd_m2", ayuda: "USD por m² de espejo de agua (ancho × largo)", opciones: TIPOS_PILETA.map((o) => ({ value: o.value, label: o.label, valor: o.usdM2 })) },
  { key: "mejora", titulo: "Mejoras", tipo: "usd", ayuda: "Importe fijo en USD", opciones: MEJORAS_DETALLE.filter((o) => o.usd > 0).map((o) => ({ value: o.value, label: o.label, valor: o.usd })) },
];
/** Valor del coeficiente: el guardado por el martillero o, si no hay, el de partida. */
export function valorCoef(coef: Coeficientes | null | undefined, key: string, value: string): number {
  const guardado = coef?.[`${key}.${value}`];
  if (guardado != null && Number.isFinite(guardado)) return guardado;
  return GRUPOS_COEF.find((g) => g.key === key)?.opciones.find((o) => o.value === value)?.valor ?? (GRUPOS_COEF.find((g) => g.key === key)?.tipo === "factor" ? 1 : 0);
}

/** Punto de interés de OpenStreetMap. Sin distancia = líneas de tren o colectivo que pasan por la zona. */
export type PuntoInteres = { nombre: string; categoria: string; grupo?: string; distancia?: number; fuente?: string };

const opt = z.string().max(30).optional();
const cant = z.number().int().min(0).max(50).optional();
const medida = z.number().min(0).max(100).optional();

export const detallesSchema = z.object({
  dormitorios: cant,
  banos: cant,
  banoCalidad: opt,
  cocina: opt,
  cocinaCalidad: opt,
  cochera: opt,
  cocheraAutos: cant,
  piletaTipo: opt,
  piletaAncho: medida,
  piletaLargo: medida,
  piletaProfundidad: medida,
  techo: opt,
  paredes: opt,
  fachada: opt,
  gas: opt,
  agua: opt,
  cloaca: opt,
  luz: opt,
  calle: opt,
  mejoras: z.array(z.string().max(30)).max(20).optional(),
  /** Local comercial: frente (ancho) y fondo (largo) en metros. */
  localAncho: medida,
  localLargo: medida,
  /** Otras superficies (vivienda, depósito, patio…) con sus medidas. */
  otrasSup: z
    .array(z.object({ nombre: z.string().trim().max(60).optional(), uso: z.string().max(20), estado: z.string().max(20).optional(), ancho: medida, largo: medida, m2: z.number().min(0).max(100_000).optional() }))
    .max(15)
    .optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  notas: z.string().max(1000).optional(),
});

export type DetallesTasacion = z.infer<typeof detallesSchema> & {
  puntos?: PuntoInteres[];
  /** Desglose del cálculo con la ficha completa (botón "Generar tasación final"). */
  desgloseFinal?: RenglonDesglose[];
  generadoEn?: string;
  /** Ubicación encontrada sola a partir de la dirección (a confirmar por la inmobiliaria). */
  ubicacionAuto?: { fuente: string; texto: string };
};

/** Cómo se valúa cada superficie adicional: sobre el valor de casa o de local de la zona, con un porcentaje. */
export const USOS_SUPERFICIE = [
  { value: "vivienda", label: "Vivienda", base: "casa", factor: 1, edificada: true },
  { value: "local", label: "Local comercial", base: "local", factor: 1, edificada: true },
  { value: "oficina", label: "Oficina", base: "local", factor: 1, edificada: true },
  { value: "deposito", label: "Depósito / galpón", base: "local", factor: 0.5, edificada: true },
  { value: "semicubierto", label: "Semicubierto / galería", base: "casa", factor: 0.35, edificada: true },
  { value: "patio", label: "Patio / descubierto", base: "casa", factor: 0.1, edificada: false },
] as const;
export const m2DeSuperficie = (o: { ancho?: number; largo?: number; m2?: number }) =>
  Number(o.m2) > 0 ? Number(o.m2) : Math.round(Number(o.ancho ?? 0) * Number(o.largo ?? 0) * 100) / 100;

/** Acepta "-34.92, -58.36", un link de Google Maps (…@-34.92,-58.36… o …q=-34.92,-58.36…) o "34.92°S 58.36°W". */
export function parsearCoordenadas(texto: string): { lat: number; lng: number } | null {
  const t = String(texto ?? "").trim().replace(/[′’']/g, "'").replace(/[″”“]|''/g, '"').replace(/º/g, "°");
  if (!t) return null;
  // Link de Google Maps: primero el lugar marcado (!3d…!4d…), después ?q= / ll= y por último el centro (@lat,lng).
  const lugar = /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/.exec(t);
  if (lugar) return validas(Number(lugar[1]), Number(lugar[2]));
  const q = /[?&](?:q|query|ll|destination|center)=(-?\d+(?:\.\d+)?)(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/i.exec(t);
  if (q) return validas(Number(q[1]), Number(q[2]));
  const arroba = /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(t);
  if (arroba) return validas(Number(arroba[1]), Number(arroba[2]));
  // Grados, minutos y segundos: 34°54'41.37"S 58°21'30.43"W (también con coma decimal u "O" de oeste).
  const num = "(\\d+(?:[.,]\\d+)?)";
  const gms = new RegExp(`${num}\\s*°\\s*(?:${num}\\s*'\\s*)?(?:${num}\\s*"\\s*)?([NS])[\\s,;]+${num}\\s*°\\s*(?:${num}\\s*'\\s*)?(?:${num}\\s*"\\s*)?([EOW])`, "i").exec(t);
  if (gms) {
    const dec = (g?: string, m?: string, s?: string) => [g, m, s].reduce((acc, v, k) => acc + (v ? Number(v.replace(",", ".")) / 60 ** k : 0), 0);
    const lat = dec(gms[1], gms[2], gms[3]) * (/s/i.test(gms[4]) ? -1 : 1);
    const lng = dec(gms[5], gms[6], gms[7]) * (/[ow]/i.test(gms[8]) ? -1 : 1);
    return validas(Number(lat.toFixed(6)), Number(lng.toFixed(6)));
  }
  const viejo = /(\d+(?:\.\d+)?)\s*°?\s*([NS])[\s,]+(\d+(?:\.\d+)?)\s*°?\s*([EOW])/i.exec(t);
  if (viejo) return validas(Number(viejo[1]) * (/s/i.test(viejo[2]) ? -1 : 1), Number(viejo[3]) * (/[ow]/i.test(viejo[4]) ? -1 : 1));
  const par = /(-?\d{1,2}\.\d+)\s*[,;\s]\s*(-?\d{1,3}\.\d+)/.exec(t);
  return par ? validas(Number(par[1]), Number(par[2])) : null;
}
/** Links cortos de Google Maps (maps.app.goo.gl): hay que seguir la redirección en el servidor. */
export const esLinkCortoMaps = (texto: string) => /(maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/kgs)\//i.test(texto);
const validas = (lat: number, lng: number) => (Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null);

export const ESTADOS_TASACION = [
  { value: "nuevo", label: "Nueva" },
  { value: "contactado", label: "Contactado" },
  { value: "informe_enviado", label: "Informe enviado" },
  { value: "autorizada", label: "Autorización firmada" },
  { value: "descartada", label: "Descartada" },
] as const;
export type EstadoTasacion = (typeof ESTADOS_TASACION)[number]["value"];

export const labelOpcion = (lista: readonly { value: string; label: string }[], v: string | null | undefined) =>
  lista.find((x) => x.value === v)?.label ?? v ?? "";

const factorDe = (lista: readonly { value: string; factor: number }[], v: string | null | undefined, porDefecto = 1) =>
  lista.find((x) => x.value === v)?.factor ?? porDefecto;

/* ───────── Valores de referencia por partido ───────── */

export type ValoresZona = {
  /** USD por m² de terreno (lote tipo en barrio abierto, con escritura). */
  lote_m2: number;
  /** USD por m² cubierto de casa usada en buen estado (sin el terreno). */
  casa_m2: number;
  /** USD por m² cubierto de departamento usado. */
  depto_m2: number;
  /** USD por m² cubierto de local comercial (incluye su parte del terreno). */
  local_m2: number;
  /** USD por hectárea de campo mixto (fracción de 50 a 200 ha). */
  campo_ha: number;
};

/**
 * Valores iniciales (noviembre 2026), armados con promedios de avisos publicados.
 * "relevado" = hay un promedio publicado para ese partido; el resto son estimados
 * por cercanía y deben ajustarse desde el panel (Tasador → Valores por zona).
 */
export const VALORES_INICIALES: Record<string, ValoresZona & { relevado: (keyof ValoresZona)[] }> = {
  // Locales y campos: relevados en diciembre 2026 con avisos de MercadoLibre, Argenprop, Zonaprop y Agrofy
  // (precio publicado ÷ m² cubiertos o ÷ hectáreas, llevado a una fracción de 50 a 200 ha).
  "la-plata": { lote_m2: 120, casa_m2: 900, depto_m2: 1400, local_m2: 850, campo_ha: 9000, relevado: ["depto_m2", "casa_m2", "local_m2"] },
  berisso: { lote_m2: 60, casa_m2: 650, depto_m2: 950, local_m2: 600, campo_ha: 6000, relevado: [] },
  ensenada: { lote_m2: 65, casa_m2: 700, depto_m2: 1000, local_m2: 650, campo_ha: 6000, relevado: [] },
  "presidente-peron": { lote_m2: 55, casa_m2: 650, depto_m2: 900, local_m2: 1350, campo_ha: 12000, relevado: ["lote_m2", "local_m2"] },
  "san-vicente": { lote_m2: 39, casa_m2: 650, depto_m2: 900, local_m2: 2000, campo_ha: 10000, relevado: ["lote_m2", "local_m2"] },
  brandsen: { lote_m2: 35, casa_m2: 650, depto_m2: 900, local_m2: 400, campo_ha: 7500, relevado: ["local_m2", "campo_ha"] },
  "general-paz": { lote_m2: 25, casa_m2: 600, depto_m2: 850, local_m2: 500, campo_ha: 8000, relevado: ["campo_ha"] },
  canuelas: { lote_m2: 52, casa_m2: 750, depto_m2: 1000, local_m2: 1400, campo_ha: 5500, relevado: ["lote_m2", "local_m2", "campo_ha"] },
  monte: { lote_m2: 30, casa_m2: 650, depto_m2: 900, local_m2: 650, campo_ha: 12000, relevado: ["campo_ha"] },
  lobos: { lote_m2: 30, casa_m2: 650, depto_m2: 900, local_m2: 1200, campo_ha: 15000, relevado: ["campo_ha"] },
  "roque-perez": { lote_m2: 22, casa_m2: 600, depto_m2: 850, local_m2: 500, campo_ha: 6700, relevado: ["campo_ha"] },
  saladillo: { lote_m2: 22, casa_m2: 600, depto_m2: 850, local_m2: 550, campo_ha: 7500, relevado: ["campo_ha"] },
  magdalena: { lote_m2: 25, casa_m2: 600, depto_m2: 850, local_m2: 500, campo_ha: 6500, relevado: ["campo_ha"] },
  "punta-indio": { lote_m2: 20, casa_m2: 550, depto_m2: 800, local_m2: 450, campo_ha: 5000, relevado: ["campo_ha"] },
};

const VALOR_GENERICO: ValoresZona = { lote_m2: 30, casa_m2: 650, depto_m2: 900, local_m2: 800, campo_ha: 7000 };

export const CAMPOS_VALOR: { campo: keyof ValoresZona; label: string; unidad: string }[] = [
  { campo: "lote_m2", label: "Lote", unidad: "USD/m²" },
  { campo: "casa_m2", label: "Casa (construido)", unidad: "USD/m²" },
  { campo: "depto_m2", label: "Depto / PH", unidad: "USD/m²" },
  { campo: "local_m2", label: "Local comercial", unidad: "USD/m²" },
  { campo: "campo_ha", label: "Campo", unidad: "USD/ha" },
];

export function valoresIniciales(partido: string): ValoresZona {
  const v = VALORES_INICIALES[partido];
  return v ? { lote_m2: v.lote_m2, casa_m2: v.casa_m2, depto_m2: v.depto_m2, local_m2: v.local_m2, campo_ha: v.campo_ha } : { ...VALOR_GENERICO };
}

/** Mezcla los valores guardados en la base (si hay) sobre los iniciales. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function valoresDesdeFilas(filas: any[] | null | undefined): Record<string, ValoresZona> {
  const mapa: Record<string, ValoresZona> = {};
  for (const p of PARTIDOS) mapa[p.slug] = valoresIniciales(p.slug);
  for (const f of filas ?? []) {
    if (!f?.partido || !mapa[f.partido]) continue;
    for (const { campo } of CAMPOS_VALOR) {
      const n = Number(f[campo]);
      if (Number.isFinite(n) && n > 0) mapa[f.partido][campo] = n;
    }
  }
  return mapa;
}

/* ───────── Datos del pedido ───────── */

const valores = <T extends readonly { value: string }[]>(lista: T) =>
  lista.map((x) => x.value) as unknown as [T[number]["value"], ...T[number]["value"][]];

const numero = (max: number) => z.number().min(0).max(max).optional();

export const tasadorSchema = z.object({
  nombre: z.string().trim().min(2, "Ingresá tu nombre").max(120),
  telefono: z.string().trim().min(6, "Ingresá tu WhatsApp").max(40),
  email: z.string().trim().max(200).optional(),
  tipo: z.enum(valores(TIPOS_TASADOR)),
  partido: z.string().refine((v) => PARTIDOS.some((p) => p.slug === v), "Elegí la zona"),
  localidad: z.string().trim().max(120).optional(),
  direccion: z.string().trim().max(200).optional(),
  /** m² de terreno (en campos: hectáreas). */
  supTerreno: numero(100_000_000),
  supCubierta: numero(100_000),
  supDescubierta: numero(100_000),
  entorno: z.enum(valores(ENTORNOS)).optional(),
  escritura: z.enum(valores(ESCRITURAS)).optional(),
  estado: z.enum(valores(ESTADOS_CONSERVACION)).optional(),
  antiguedad: z.enum(valores(ANTIGUEDADES)).optional(),
  aptitud: z.enum(valores(APTITUDES)).optional(),
  acceso: z.enum(valores(ACCESOS)).optional(),
  extras: z.array(z.string().max(30)).max(20).optional(),
});

export type DatosTasador = z.infer<typeof tasadorSchema>;
export type CaracteristicasTasador = Omit<DatosTasador, "nombre" | "telefono" | "email">;

/** Valida que estén las superficies mínimas según el tipo. Devuelve el mensaje de error o null. */
export function faltanteTasador(d: CaracteristicasTasador): string | null {
  const g = grupoDe(d.tipo);
  if (g === "lote" && !(Number(d.supTerreno) > 0)) return "Indicá la superficie del lote en m².";
  if (g === "campo" && !(Number(d.supTerreno) > 0)) return "Indicá la superficie en hectáreas.";
  if (g === "casa" && !(Number(d.supCubierta) > 0)) return "Indicá los m² cubiertos de la casa.";
  if (g === "casa" && !(Number(d.supTerreno) > 0)) return "Indicá los m² del terreno.";
  if (g === "depto" && !(Number(d.supCubierta) > 0)) return "Indicá los m² cubiertos.";
  if (g === "comercial" && !(Number(d.supCubierta) > 0)) return "Indicá los m² del local.";
  return null;
}

/* ───────── Cálculo ───────── */

export type RenglonDesglose = { concepto: string; detalle: string; factor?: number; importe?: number };

export type ResultadoTasador = {
  minimo: number;
  central: number;
  maximo: number;
  /** Precio sugerido de publicación (deja margen de negociación). */
  publicacion: number;
  superficie: number;
  unidad: "m²" | "ha";
  /** Valor central ÷ superficie. */
  unitario: number;
  margenPct: number;
  desglose: RenglonDesglose[];
};

export function redondear(n: number): number {
  const paso = n >= 200_000 ? 5000 : n >= 50_000 ? 1000 : n >= 10_000 ? 500 : 100;
  return Math.max(0, Math.round(n / paso) * paso);
}

/** Los lotes grandes valen menos por m² que el lote tipo; los chicos, algo más. */
function factorSuperficieLote(m2: number) {
  if (m2 <= 400) return 1.1;
  if (m2 <= 800) return 1;
  if (m2 <= 1500) return 0.85;
  if (m2 <= 5000) return 0.6;
  return 0.4;
}

/** Las fracciones chicas se pagan mucho más por hectárea que los campos grandes. */
function factorSuperficieCampo(ha: number) {
  if (ha <= 5) return 2.5;
  if (ha <= 20) return 1.6;
  if (ha <= 50) return 1.2;
  if (ha <= 200) return 1;
  return 0.92;
}

const pct = (f: number) => `${f >= 1 ? "+" : "−"}${Math.abs(Math.round((f - 1) * 100))}%`;

export function calcularTasacion(d: CaracteristicasTasador, zona: ValoresZona, det?: DetallesTasacion | null, coef?: Coeficientes | null): ResultadoTasador {
  const g = grupoDe(d.tipo);
  const extras = new Set(d.extras ?? []);
  // Con la ficha de detalles, los servicios y mejoras se toman de ahí (evita contarlos dos veces).
  if (det) for (const e of ["cochera", "pileta", "quincho", "gas", "pavimento", "luz", "agua", "cloacas"]) extras.delete(e);
  const desglose: RenglonDesglose[] = [];
  const partido = nombrePartido(d.partido);
  let total = 0;
  let superficie = 0;
  let unidad: "m²" | "ha" = "m²";
  let margenPct = 12;

  const ajuste = (concepto: string, detalle: string, factor: number) => {
    if (factor !== 1) desglose.push({ concepto, detalle: `${detalle} (${pct(factor)})`, factor });
    return factor;
  };
  const extrasPct = (grupo: GrupoTasador) => {
    let f = 1;
    for (const e of EXTRAS[grupo]) if (e.pct && extras.has(e.value)) f *= ajuste("Extra", e.label, 1 + e.pct / 100);
    return f;
  };
  const extrasUsd = (grupo: GrupoTasador, coef = 1) => {
    let s = 0;
    for (const e of EXTRAS[grupo]) {
      if (e.usd && extras.has(e.value)) {
        const importe = e.usd * coef;
        s += importe;
        desglose.push({ concepto: "Mejora", detalle: e.label, importe: Math.round(importe) });
      }
    }
    return s;
  };

  /** Calidad de la construcción según la ficha (baño, cocina, techo, paredes y fachada). */
  const calidadConstruccion = () => {
    if (!det) return 1;
    let f = 1;
    const c = (concepto: string, key: string, lista: OpcionFactor[], v: string | undefined) => {
      if (v) f *= ajuste(concepto, labelOpcion(lista, v), valorCoef(coef, key, v));
    };
    c("Baño", "calidad", CALIDADES, det.banoCalidad);
    c("Cocina", "calidad", CALIDADES, det.cocinaCalidad);
    c("Techo", "techo", TECHOS, det.techo);
    c("Paredes", "paredes", PAREDES, det.paredes);
    c("Fachada", "fachada", FACHADAS, det.fachada);
    return f;
  };
  /** Cochera, pileta y mejoras de la ficha, en USD. */
  const mejorasDetalle = (estado: number) => {
    if (!det) return 0;
    let s = 0;
    const sumar = (concepto: string, detalle: string, importe: number) => {
      if (importe <= 0) return;
      s += importe;
      desglose.push({ concepto, detalle, importe: Math.round(importe) });
    };
    const cochera = COCHERAS.find((x) => x.value === det.cochera);
    if (cochera && cochera.value !== "no") {
      const autos = Math.max(1, Number(det.cocheraAutos ?? 1));
      const usdAuto = valorCoef(coef, "cochera", cochera.value);
      sumar("Cochera", `${cochera.label} para ${autos} auto${autos > 1 ? "s" : ""} (USD ${usdAuto.toLocaleString("es-AR")} por auto)`, usdAuto * autos * estado);
    }
    const pileta = TIPOS_PILETA.find((x) => x.value === det.piletaTipo);
    const espejo = Number(det.piletaAncho ?? 0) * Number(det.piletaLargo ?? 0);
    if (pileta && espejo > 0) {
      const prof = Number(det.piletaProfundidad ?? 0);
      const usdM2 = valorCoef(coef, "pileta", pileta.value);
      sumar(
        "Pileta",
        `${pileta.label} de ${det.piletaAncho} x ${det.piletaLargo} m${prof > 0 ? `, ${prof} m de profundidad` : ""} (${espejo} m² de espejo × USD ${usdM2}/m²)`,
        espejo * usdM2 * estado
      );
    }
    for (const m of MEJORAS_DETALLE) if (det.mejoras?.includes(m.value)) sumar("Mejora", m.label, valorCoef(coef, "mejora", m.value) * estado);
    return s;
  };

  /** Valor del terreno con sus ajustes (sirve para lotes y para el terreno de casas y quintas). */
  const terreno = (m2: number, conServicios: boolean) => {
    desglose.push({ concepto: "Valor de referencia", detalle: `Lote en ${partido}: USD ${zona.lote_m2}/m²`, importe: Math.round(m2 * zona.lote_m2) });
    let f = 1;
    f *= ajuste("Ubicación", labelOpcion(ENTORNOS, d.entorno ?? "consolidado"), factorDe(ENTORNOS, d.entorno ?? "consolidado"));
    f *= ajuste("Superficie", `${Math.round(m2).toLocaleString("es-AR")} m²`, factorSuperficieLote(m2));
    if (det) {
      const serv = (concepto: string, key: string, lista: OpcionFactor[], v: string | undefined) => {
        if (v) f *= ajuste(concepto, labelOpcion(lista, v), valorCoef(coef, key, v));
      };
      serv("Luz", "luz", SERVICIO_LUZ, det.luz);
      serv("Agua", "agua", SERVICIO_AGUA, det.agua);
      serv("Gas", "gas", SERVICIO_GAS, det.gas);
      serv("Desagüe", "cloaca", SERVICIO_CLOACA, det.cloaca);
      serv("Calle", "calle", CALLES, det.calle);
      if (conServicios) f *= extrasPct("lote");
    } else if (conServicios) {
      const basicos = ["luz", "agua", "gas", "cloacas"].filter((s) => extras.has(s)).length;
      if (basicos === 0) f *= ajuste("Servicios", "Sin servicios declarados", 0.9);
      f *= extrasPct("lote");
    }
    return m2 * zona.lote_m2 * f;
  };

  /** Superficies adicionales de la ficha (otro local, vivienda, depósito, patio…), cada una con su valor. */
  const otrasSuperficies = (fe: number) => {
    let suma = 0;
    for (const o of (det?.otrasSup ?? []).filter((x) => m2DeSuperficie(x) > 0)) {
      const uso = USOS_SUPERFICIE.find((u) => u.value === o.uso) ?? USOS_SUPERFICIE[2];
      const m2 = m2DeSuperficie(o);
      const base = uso.base === "casa" ? zona.casa_m2 : zona.local_m2;
      // Cada construcción puede tener su propio estado (ej. locales a refaccionar y casa al fondo en buen estado).
      const feItem = o.estado ? factorDe(ESTADOS_CONSERVACION, o.estado) : fe;
      const importe = m2 * base * uso.factor * (uso.edificada ? feItem : 1);
      const medidas = Number(o.ancho) > 0 && Number(o.largo) > 0 && !(Number(o.m2) > 0) ? ` (${o.ancho} × ${o.largo} m)` : "";
      desglose.push({
        concepto: o.nombre?.trim() || uso.label,
        detalle: `${uso.label}: ${m2.toLocaleString("es-AR")} m²${medidas} × USD ${base}/m² de ${uso.base === "casa" ? "casa" : "local"}${uso.factor !== 1 ? ` al ${Math.round(uso.factor * 100)}%` : ""}${o.estado && uso.edificada ? ` · estado ${labelOpcion(ESTADOS_CONSERVACION, o.estado).toLowerCase()} (${pct(feItem)})` : ""}`,
        importe: Math.round(importe),
      });
      suma += importe;
    }
    return suma;
  };

  if (g === "lote") {
    superficie = Number(d.supTerreno ?? 0);
    total = terreno(superficie, true);
    // Construcciones existentes en el terreno (locales al frente, casa al fondo, depósito…), cada una con su valor.
    if ((det?.otrasSup ?? []).some((o) => m2DeSuperficie(o) > 0)) {
      margenPct = 15;
      total += otrasSuperficies(1);
    }
    total *= ajuste("Documentación", labelOpcion(ESCRITURAS, d.escritura ?? "escritura"), factorDe(ESCRITURAS, d.escritura ?? "escritura"));
  } else if (g === "casa") {
    const fe = factorDe(ESTADOS_CONSERVACION, d.estado ?? "muy-bueno");
    const m2Terreno = Number(d.supTerreno ?? 0);
    superficie = Number(d.supCubierta ?? 0);
    margenPct = 15;
    const vTerreno = terreno(m2Terreno, false);
    desglose.push({ concepto: "Construcción", detalle: `${superficie} m² cubiertos × USD ${zona.casa_m2}/m²`, importe: Math.round(superficie * zona.casa_m2) });
    let f = 1;
    f *= ajuste("Estado", labelOpcion(ESTADOS_CONSERVACION, d.estado ?? "muy-bueno"), factorDe(ESTADOS_CONSERVACION, d.estado ?? "muy-bueno"));
    f *= ajuste("Antigüedad", labelOpcion(ANTIGUEDADES, d.antiguedad ?? "hasta-10"), factorDe(ANTIGUEDADES, d.antiguedad ?? "hasta-10"));
    if (d.entorno === "cerrado") f *= ajuste("Categoría", "Construcción en barrio cerrado", 1.25);
    f *= extrasPct("casa");
    if (det) f *= calidadConstruccion();
    let vConstruccion = superficie * zona.casa_m2 * f;
    const semi = Number(d.supDescubierta ?? 0);
    if (semi > 0) {
      const v = semi * zona.casa_m2 * 0.35 * factorDe(ESTADOS_CONSERVACION, d.estado ?? "muy-bueno");
      desglose.push({ concepto: "Semicubierto", detalle: `${semi} m² de galería o quincho al 35%`, importe: Math.round(v) });
      vConstruccion += v;
    }
    total = vTerreno + vConstruccion + extrasUsd("casa", fe) + otrasSuperficies(fe);
    if (det) total += mejorasDetalle(factorDe(ESTADOS_CONSERVACION, d.estado ?? "muy-bueno"));
    total *= ajuste("Documentación", labelOpcion(ESCRITURAS, d.escritura ?? "escritura"), factorDe(ESCRITURAS, d.escritura ?? "escritura"));
  } else if (g === "depto") {
    superficie = Number(d.supCubierta ?? 0);
    const descubierta = Number(d.supDescubierta ?? 0);
    const homogenea = superficie + descubierta * 0.3;
    desglose.push({
      concepto: "Valor de referencia",
      detalle: `Departamento en ${partido}: USD ${zona.depto_m2}/m²${descubierta > 0 ? ` (balcón o patio de ${descubierta} m² al 30%)` : ""}`,
      importe: Math.round(homogenea * zona.depto_m2),
    });
    let f = 1;
    if (d.tipo === "ph") f *= ajuste("Tipo", "PH", 0.92);
    f *= ajuste("Estado", labelOpcion(ESTADOS_CONSERVACION, d.estado ?? "muy-bueno"), factorDe(ESTADOS_CONSERVACION, d.estado ?? "muy-bueno"));
    f *= ajuste("Antigüedad", labelOpcion(ANTIGUEDADES, d.antiguedad ?? "hasta-10"), factorDe(ANTIGUEDADES, d.antiguedad ?? "hasta-10"));
    f *= extrasPct("depto");
    if (det) f *= calidadConstruccion();
    total = homogenea * zona.depto_m2 * f + otrasSuperficies(factorDe(ESTADOS_CONSERVACION, d.estado ?? "muy-bueno"));
    if (det) total += mejorasDetalle(factorDe(ESTADOS_CONSERVACION, d.estado ?? "muy-bueno"));
    total *= ajuste("Documentación", labelOpcion(ESCRITURAS, d.escritura ?? "escritura"), factorDe(ESCRITURAS, d.escritura ?? "escritura"));
  } else if (g === "comercial") {
    const ancho = Number(det?.localAncho ?? 0);
    const largo = Number(det?.localLargo ?? 0);
    superficie = ancho > 0 && largo > 0 ? Math.round(ancho * largo * 100) / 100 : Number(d.supCubierta ?? 0);
    margenPct = 15;
    desglose.push({
      concepto: "Valor de referencia",
      detalle: `Local comercial en ${partido}: ${superficie.toLocaleString("es-AR")} m²${ancho > 0 && largo > 0 ? ` (${ancho} m de frente × ${largo} m de fondo)` : ""} × USD ${zona.local_m2}/m²`,
      importe: Math.round(superficie * zona.local_m2),
    });
    const fe = factorDe(ESTADOS_CONSERVACION, d.estado ?? "muy-bueno");
    let f = 1;
    f *= ajuste("Estado", labelOpcion(ESTADOS_CONSERVACION, d.estado ?? "muy-bueno"), fe);
    f *= ajuste("Antigüedad", labelOpcion(ANTIGUEDADES, d.antiguedad ?? "hasta-10"), factorDe(ANTIGUEDADES, d.antiguedad ?? "hasta-10"));
    f *= extrasPct("comercial");
    if (det) f *= calidadConstruccion();
    total = superficie * zona.local_m2 * f;
    const otras = (det?.otrasSup ?? []).filter((o) => m2DeSuperficie(o) > 0);
    total += otrasSuperficies(fe);
    const semi = Number(d.supDescubierta ?? 0);
    if (!otras.length && semi > 0) {
      const v = semi * zona.casa_m2 * 0.35 * fe;
      desglose.push({ concepto: "Otras superficies", detalle: `${semi} m² de depósito, patio o semicubierto al 35%`, importe: Math.round(v) });
      total += v;
    }
    if (det) total += mejorasDetalle(fe);
    total *= ajuste("Documentación", labelOpcion(ESCRITURAS, d.escritura ?? "escritura"), factorDe(ESCRITURAS, d.escritura ?? "escritura"));
  } else {
    superficie = Number(d.supTerreno ?? 0);
    unidad = "ha";
    margenPct = 18;
    desglose.push({ concepto: "Valor de referencia", detalle: `Campo mixto en ${partido}: USD ${zona.campo_ha.toLocaleString("es-AR")}/ha`, importe: Math.round(superficie * zona.campo_ha) });
    let f = 1;
    f *= ajuste("Aptitud", labelOpcion(APTITUDES, d.aptitud ?? "mixto"), factorDe(APTITUDES, d.aptitud ?? "mixto"));
    f *= ajuste("Acceso", labelOpcion(ACCESOS, d.acceso ?? "consolidado"), factorDe(ACCESOS, d.acceso ?? "consolidado"));
    f *= ajuste("Superficie", `${superficie.toLocaleString("es-AR")} ha`, factorSuperficieCampo(superficie));
    f *= extrasPct("campo");
    total = superficie * zona.campo_ha * f + extrasUsd("campo");
    total *= ajuste("Documentación", labelOpcion(ESCRITURAS, d.escritura ?? "escritura"), factorDe(ESCRITURAS, d.escritura ?? "escritura"));
  }

  const central = redondear(total);
  return {
    minimo: redondear(total * (1 - margenPct / 100)),
    central,
    maximo: redondear(total * (1 + margenPct / 100)),
    // Precio de venta y publicación: siempre el valor más alto del rango (criterio de la inmobiliaria).
    publicacion: redondear(total * (1 + margenPct / 100)),
    superficie,
    unidad,
    unitario: superficie > 0 ? Math.round(central / superficie) : 0,
    margenPct,
    desglose,
  };
}

/* ───────── Informe comparativo (lo completa y aprueba la inmobiliaria) ───────── */

export type Comparable = { descripcion: string; fuente: string; precio: number; superficie: number };

export type InformeTasacion = {
  minimo: number;
  central: number;
  maximo: number;
  publicacion: number;
  comparables: Comparable[];
  observaciones: string;
};

export const unitarioComparable = (c: Comparable) => (c.superficie > 0 ? c.precio / c.superficie : 0);

export function promedioComparables(lista: Comparable[]): number {
  const validos = lista.map(unitarioComparable).filter((u) => u > 0);
  return validos.length ? validos.reduce((s, u) => s + u, 0) / validos.length : 0;
}

/* ───────── Fila de la base ───────── */

export type Tasacion = {
  id: string;
  creadoEn: string;
  nombre: string;
  telefono: string;
  email: string | null;
  tipo: TipoTasador;
  partido: string;
  localidad: string | null;
  direccion: string | null;
  datos: CaracteristicasTasador;
  resultado: ResultadoTasador;
  estado: EstadoTasacion;
  notas: string | null;
  informe: InformeTasacion | null;
  informeToken: string | null;
  informeAprobadoEn: string | null;
  docId: string | null;
  detalles: DetallesTasacion | null;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const mapTasacion = (r: any): Tasacion => ({
  id: r.id,
  creadoEn: r.creado_en,
  nombre: r.nombre,
  telefono: r.telefono,
  email: r.email ?? null,
  tipo: r.tipo,
  partido: r.partido,
  localidad: r.localidad ?? null,
  direccion: r.direccion ?? null,
  datos: r.datos ?? {},
  resultado: r.resultado ?? {},
  estado: r.estado,
  notas: r.notas ?? null,
  informe: r.informe ?? null,
  informeToken: r.informe_token ?? null,
  informeAprobadoEn: r.informe_aprobado_en ?? null,
  docId: r.doc_id ?? null,
  detalles: r.detalles ?? null,
});

export const usd = (n: number | null | undefined) => `USD ${new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 }).format(Number(n ?? 0))}`;

/** "Casa en Guernica, Presidente Perón (Calle 12 n.º 345)". */
export function descripcionInmueble(t: Pick<Tasacion, "tipo" | "partido" | "localidad" | "direccion">): string {
  const lugar = [t.localidad, nombrePartido(t.partido)].filter(Boolean).join(", ");
  return `${labelOpcion(TIPOS_TASADOR, t.tipo)} en ${lugar}${t.direccion ? ` (${t.direccion})` : ""}`;
}

/** Renglones "etiqueta: valor" con las características cargadas (para el panel, el informe y el PDF). */
export function caracteristicas(t: Pick<Tasacion, "tipo" | "datos"> & { detalles?: DetallesTasacion | null }): { etiqueta: string; valor: string }[] {
  const d = t.datos;
  const g = grupoDe(t.tipo);
  const f: { etiqueta: string; valor: string }[] = [];
  const n = (v: number | undefined) => Number(v ?? 0).toLocaleString("es-AR");
  if (g === "campo") f.push({ etiqueta: "Superficie", valor: `${n(d.supTerreno)} ha` });
  else if (d.supTerreno) f.push({ etiqueta: g === "lote" ? "Superficie" : "Terreno", valor: `${n(d.supTerreno)} m²` });
  if (d.supCubierta) f.push({ etiqueta: "Superficie cubierta", valor: `${n(d.supCubierta)} m²` });
  if (d.supDescubierta) f.push({ etiqueta: g === "depto" ? "Balcón / patio" : g === "comercial" ? "Otras superficies" : "Semicubierta", valor: `${n(d.supDescubierta)} m²` });
  if (g === "comercial" && t.detalles?.localAncho && t.detalles?.localLargo)
    f.push({ etiqueta: "Medidas del local", valor: `${t.detalles.localAncho} m de frente × ${t.detalles.localLargo} m de fondo (${n(Math.round(t.detalles.localAncho * t.detalles.localLargo * 100) / 100)} m²)` });
  for (const o of t.detalles?.otrasSup ?? []) {
    const m2 = m2DeSuperficie(o);
    if (m2 > 0)
      f.push({
        etiqueta: o.nombre?.trim() || labelOpcion(USOS_SUPERFICIE, o.uso),
        valor: `${n(m2)} m²${Number(o.ancho) > 0 && Number(o.largo) > 0 ? ` (${o.ancho} × ${o.largo} m)` : ""}${o.nombre?.trim() ? ` · ${labelOpcion(USOS_SUPERFICIE, o.uso).toLowerCase()}` : ""}${o.estado ? ` · estado ${labelOpcion(ESTADOS_CONSERVACION, o.estado).toLowerCase()}` : ""}`,
      });
  }
  if (d.entorno && g !== "depto" && g !== "campo" && g !== "comercial") f.push({ etiqueta: "Ubicación", valor: labelOpcion(ENTORNOS, d.entorno) });
  if (d.estado && conEdificacion(g)) f.push({ etiqueta: "Estado", valor: labelOpcion(ESTADOS_CONSERVACION, d.estado) });
  if (d.antiguedad && conEdificacion(g)) f.push({ etiqueta: "Antigüedad", valor: labelOpcion(ANTIGUEDADES, d.antiguedad) });
  if (d.aptitud && g === "campo") f.push({ etiqueta: "Aptitud", valor: labelOpcion(APTITUDES, d.aptitud) });
  if (d.acceso && g === "campo") f.push({ etiqueta: "Acceso", valor: labelOpcion(ACCESOS, d.acceso) });
  if (d.escritura) f.push({ etiqueta: "Documentación", valor: labelOpcion(ESCRITURAS, d.escritura) });
  const ex = (d.extras ?? []).map((e) => EXTRAS[g].find((x) => x.value === e)?.label).filter(Boolean);
  if (ex.length && !t.detalles) f.push({ etiqueta: g === "lote" ? "Servicios y extras" : "Extras", valor: ex.join(", ") });
  if (t.detalles) f.push(...renglonesDetalles(t.detalles));
  return f;
}

/** Renglones legibles de la ficha de detalles. */
export function renglonesDetalles(det: DetallesTasacion): { etiqueta: string; valor: string }[] {
  const f: { etiqueta: string; valor: string }[] = [];
  const l = labelOpcion;
  if (det.dormitorios) f.push({ etiqueta: "Dormitorios", valor: String(det.dormitorios) });
  if (det.banos || det.banoCalidad)
    f.push({ etiqueta: "Baños", valor: [det.banos ? String(det.banos) : "", det.banoCalidad ? l(CALIDADES, det.banoCalidad).toLowerCase() : ""].filter(Boolean).join(" · ") });
  if (det.cocina || det.cocinaCalidad)
    f.push({ etiqueta: "Cocina", valor: [det.cocina ? l(TIPOS_COCINA, det.cocina) : "", det.cocinaCalidad ? l(CALIDADES, det.cocinaCalidad).toLowerCase() : ""].filter(Boolean).join(" · ") });
  if (det.cochera)
    f.push({ etiqueta: "Cochera", valor: det.cochera === "no" ? "No tiene" : `${l(COCHERAS, det.cochera)}${det.cocheraAutos ? `, ${det.cocheraAutos} auto${det.cocheraAutos > 1 ? "s" : ""}` : ""}` });
  if (det.piletaTipo) {
    const m = det.piletaAncho && det.piletaLargo ? ` · ${det.piletaAncho} x ${det.piletaLargo} m${det.piletaProfundidad ? ` x ${det.piletaProfundidad} m prof.` : ""}` : "";
    f.push({ etiqueta: "Pileta", valor: `${l(TIPOS_PILETA, det.piletaTipo)}${m}` });
  }
  if (det.paredes) f.push({ etiqueta: "Paredes", valor: l(PAREDES, det.paredes) });
  if (det.techo) f.push({ etiqueta: "Techo", valor: l(TECHOS, det.techo) });
  if (det.fachada) f.push({ etiqueta: "Fachada", valor: l(FACHADAS, det.fachada) });
  const servicios = [
    det.luz ? l(SERVICIO_LUZ, det.luz) : "",
    det.agua ? l(SERVICIO_AGUA, det.agua) : "",
    det.gas ? l(SERVICIO_GAS, det.gas) : "",
    det.cloaca ? l(SERVICIO_CLOACA, det.cloaca) : "",
  ].filter(Boolean);
  if (servicios.length) f.push({ etiqueta: "Servicios", valor: servicios.join(" · ") });
  if (det.calle) f.push({ etiqueta: "Calle", valor: l(CALLES, det.calle) });
  const mejoras = (det.mejoras ?? []).map((m) => MEJORAS_DETALLE.find((x) => x.value === m)?.label).filter(Boolean);
  if (mejoras.length) f.push({ etiqueta: "Mejoras", valor: mejoras.join(", ") });
  if (det.lat != null && det.lng != null) f.push({ etiqueta: "Coordenadas", valor: `${det.lat.toFixed(6)}, ${det.lng.toFixed(6)}` });
  return f;
}

/** Informe final: el que aprobó la inmobiliaria si existe; si no, el resultado automático. */
export function informeEfectivo(t: Pick<Tasacion, "informe" | "resultado">): InformeTasacion {
  return (
    t.informe ?? {
      minimo: t.resultado.minimo,
      central: t.resultado.central,
      maximo: t.resultado.maximo,
      publicacion: t.resultado.publicacion,
      comparables: [],
      observaciones: "",
    }
  );
}
