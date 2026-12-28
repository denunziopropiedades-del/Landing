import path from "node:path";
import PDFDocument from "pdfkit";
import { pesosDe, valorPrecio, type BarrioLista, type ConfigLista } from "@/lib/lista-valores-tipos";

const SITIO = "https://matulotes.app";
export type TemaLista = "claro" | "oscuro";
type Colores = Record<"fondo" | "tarjeta" | "borde" | "filete" | "titulo" | "valor" | "suave" | "acento" | "selloFondo" | "selloTexto", string>;
const TEMAS: Record<TemaLista, Colores> = {
  claro: { fondo: "#f2ebdd", tarjeta: "#ffffff", borde: "#cdb988", filete: "#a8843c", titulo: "#0d0d0d", valor: "#0d0d0d", suave: "#3d372f", acento: "#6e5324", selloFondo: "#0d0d0d", selloTexto: "#e6c77a" },
  oscuro: { fondo: "#0d0d0d", tarjeta: "#1a1814", borde: "#5c4a24", filete: "#c9a24a", titulo: "#ffffff", valor: "#ffffff", suave: "#ddd3bf", acento: "#e6c77a", selloFondo: "#c9a24a", selloTexto: "#0d0d0d" },
};
const X = 34;
const DERECHA = 561.3;
const SEPARACION = 11;
const ANCHO = (DERECHA - X - SEPARACION) / 2;
const TOPE = 107;
const PISO = 702;
const LEYENDA = "Los valores no incluyen honorarios profesionales ni gastos de escribanía";
const MARGEN = 13;
const INTERIOR = ANCHO - MARGEN * 2;

type Doc = PDFKit.PDFDocument;
type Fuente = "titulo" | "italica" | "texto" | "fuerte";
type Estilo = { f?: Fuente; s: number; c: string; tr?: number };

const ancho = (d: Doc, t: string, e: Estilo) => {
  d.font(e.f ?? "texto").fontSize(e.s);
  return d.widthOfString(t) + (e.tr ?? 0) * Math.max(0, t.length - 1);
};

/** Escribe un renglón apoyado en la línea de base y devuelve dónde termina. */
function poner(d: Doc, t: string, x: number, y: number, e: Estilo): number {
  const w = ancho(d, t, e);
  d.fillColor(e.c).text(t, x, y, { baseline: "alphabetic", lineBreak: false, characterSpacing: e.tr ?? 0 });
  return x + w;
}
const alaDerecha = (d: Doc, t: string, x: number, y: number, e: Estilo) => poner(d, t, x - ancho(d, t, e), y, e);

function partir(d: Doc, t: string, e: Estilo, max: number): string[] {
  const out: string[] = [];
  let linea = "";
  for (const p of t.split(/[ \n\t]+/).filter(Boolean)) {
    const prueba = linea ? `${linea} ${p}` : p;
    if (linea && ancho(d, prueba, e) > max) {
      out.push(linea);
      linea = p;
    } else linea = prueba;
  }
  if (linea) out.push(linea);
  return out;
}

/** Achica la letra hasta que el texto entre en un renglón. */
function ajustar(d: Doc, t: string, e: Estilo, max: number): Estilo {
  let s = e.s;
  let tr = e.tr ?? 0;
  while (s > 5 && ancho(d, t, { ...e, s, tr }) > max) {
    s -= 0.25;
    tr = tr * 0.96;
  }
  return { ...e, s, tr };
}

type Valor = { titulo: string; lineas: string[]; alLado: string | null; abajo: string | null };
type Preparada = { b: BarrioLista; numero: number; medida: string[]; valores: Valor[]; sellos: { t: string; e: Estilo; w: number }[]; sellosArriba: number; alto: number };

const estilos = (c: Colores) => ({
  zona: { f: "fuerte", s: 8.4, c: c.acento, tr: 0.9 } as Estilo,
  medida: { s: 10.6, c: c.suave } as Estilo,
  renglon: { f: "fuerte", s: 8.2, c: c.acento, tr: 0.7 } as Estilo,
  valor: { f: "fuerte", s: 12.4, c: c.valor } as Estilo,
  pesos: { s: 11.4, c: c.suave } as Estilo,
  link: { f: "fuerte", s: 10, c: c.acento } as Estilo,
  sello: { f: "fuerte", s: 7.6, c: c.selloTexto, tr: 0.6 } as Estilo,
});

const hayUbicacion = (b: BarrioLista) => (b.lat != null && b.lng != null) || !!b.mapsUrl;
const linkUbicacion = (b: BarrioLista) => (b.lat != null && b.lng != null ? `${SITIO}/ubicaciones?p=${b.slug}` : b.mapsUrl!);

function preparar(d: Doc, b: BarrioLista, numero: number, c: Colores, blue: number | null): Preparada {
  const E = estilos(c);
  const medida = partir(d, b.medida, E.medida, INTERIOR);
  const valores = b.renglones.map((r): Valor => {
    const valor = valorPrecio(r.valor);
    const lineas = partir(d, valor, E.valor, INTERIOR);
    const p = blue ? pesosDe(r.valor, blue) : null;
    const entra = p?.tipo === "contado" && lineas.length === 1 && ancho(d, valor, E.valor) + ancho(d, p.texto, E.pesos) + 14 <= INTERIOR;
    return { titulo: r.titulo.toUpperCase(), lineas, alLado: entra ? p!.texto : null, abajo: p && !entra ? (p.tipo === "anticipo" ? `Anticipo en pesos: ${p.texto}` : `En pesos: ${p.texto}`) : null };
  });
  const sellos = [b.escritura, b.etiqueta]
    .filter((t): t is string => !!t)
    .map((t) => {
      const e = ajustar(d, t.toUpperCase(), E.sello, INTERIOR - 14);
      return { t: t.toUpperCase(), e, w: ancho(d, t.toUpperCase(), e) + 14 };
    });
  const libre = INTERIOR - (hayUbicacion(b) ? 80 : 0);
  // Si los sellos entran al lado de "Ver ubicación" van ahí; si no, en renglones de arriba.
  const sellosArriba = sellos.length ? (sellos[0].w <= libre ? sellos.length - 1 : sellos.length) : 0;
  let y = 60 + (medida.length - 1) * 12;
  for (const v of valores) y += 15 + 13.6 + (v.lineas.length - 1) * 13.4 + (v.abajo ? 12.8 : 0) + 1;
  return { b, numero, medida, valores, sellos, sellosArriba, alto: y + 28 + sellosArriba * 18 };
}

function pin(d: Doc, cx: number, cy: number, color: string, numero: number) {
  d.moveTo(cx - 7.6, cy + 4.6).lineTo(cx, cy + 16).lineTo(cx + 7.6, cy + 4.6).fill(color);
  d.circle(cx, cy, 9).fill(color);
  const e: Estilo = { f: "fuerte", s: numero > 9 ? 9 : 11, c: "#ffffff" };
  poner(d, String(numero), cx - ancho(d, String(numero), e) / 2, cy + 3.9, e);
}

function tarjeta(d: Doc, p: Preparada, x: number, top: number, alto: number, c: Colores) {
  const { b } = p;
  const E = estilos(c);
  const ix = x + MARGEN;
  const dx = x + ANCHO - MARGEN;
  d.lineWidth(0.7).rect(x, top, ANCHO, alto).fillAndStroke(c.tarjeta, c.borde);
  d.rect(x, top, ANCHO, 2.6).fill(c.filete);
  const conPin = hayUbicacion(b);
  poner(d, b.zona.toUpperCase(), ix, top + 19, ajustar(d, b.zona.toUpperCase(), E.zona, INTERIOR - (conPin ? 26 : 0)));

  // Nombre y etapa en el mismo renglón, achicados juntos si hace falta.
  let s = 21;
  const total = (t: number) => ancho(d, b.nombre, { f: "titulo", s: t, c: "" }) + (b.etapa ? 6 + ancho(d, b.etapa, { f: "italica", s: t * 0.86, c: "" }) : 0);
  while (s > 9 && total(s) > INTERIOR - (conPin ? 24 : 0)) s -= 0.25;
  const fin = poner(d, b.nombre, ix, top + 41, { f: "titulo", s, c: c.titulo });
  if (b.etapa) poner(d, b.etapa, fin + 6, top + 41, { f: "italica", s: s * 0.86, c: c.acento });

  let y = top + 60;
  p.medida.forEach((l, i) => poner(d, l, ix, y + i * 12, E.medida));
  y += (p.medida.length - 1) * 12;
  for (const v of p.valores) {
    y += 15;
    poner(d, v.titulo, ix, y, ajustar(d, v.titulo, E.renglon, INTERIOR));
    y += 13.6;
    v.lineas.forEach((l, i) => poner(d, l, ix, y + i * 13.4, E.valor));
    if (v.alLado) alaDerecha(d, v.alLado, dx, y, E.pesos);
    y += (v.lineas.length - 1) * 13.4;
    if (v.abajo) {
      y += 12.8;
      poner(d, v.abajo, ix, y, ajustar(d, v.abajo, E.pesos, INTERIOR));
    }
    y += 1;
  }

  const base = top + alto - 12;
  if (conPin) {
    const url = linkUbicacion(b);
    const f = poner(d, "Ver ubicación", ix, base, E.link);
    d.lineWidth(0.7).moveTo(ix, base + 2.4).lineTo(f, base + 2.4).stroke(c.acento);
    d.link(ix - 3, base - 13, f - ix + 8, 20, url);
    pin(d, dx - 9, top + 20, b.color, p.numero);
    d.link(dx - 22, top + 8, 26, 32, url);
  }
  p.sellos.forEach((sello, i) => {
    const fila = i + (p.sellosArriba === p.sellos.length ? 1 : 0);
    const sy = base - 11 - fila * 18;
    d.roundedRect(dx - sello.w, sy, sello.w, 15, 2).fill(c.selloFondo);
    poner(d, sello.t, dx - sello.w + 7, sy + 10.2, sello.e);
  });
}

function marco(d: Doc, logo: string, barrios: BarrioLista[], config: ConfigLista, c: Colores, notas: string[], hoja: string) {
  d.rect(0, 0, d.page.width, d.page.height).fill(c.fondo);
  d.lineWidth(0.8).rect(16, 16, 563.3, 809.9).stroke(c.filete);
  d.lineWidth(0.3).rect(20, 20, 555.3, 801.9).stroke(c.filete);
  d.image(logo, X, 29, { width: 64 });
  poner(d, "LISTA DE VALORES", 112, 43, { f: "fuerte", s: 10, c: c.acento, tr: 2.6 });
  poner(d, "Lotes en Zona Sur", 112, 71, { f: "titulo", s: 30, c: c.titulo });
  // Partidos o localidades, sin repetir: la primera parte de cada zona.
  const zonas = [...new Set(barrios.map((b) => b.zona.split("·")[0].trim()).filter(Boolean))].join(" · ");
  poner(d, zonas, 112, 88, ajustar(d, zonas, { f: "italica", s: 14, c: c.suave }, DERECHA - 112));
  alaDerecha(d, config.periodo.toUpperCase(), DERECHA - 2, 43, { f: "fuerte", s: 9, c: c.suave, tr: 1.4 });
  d.lineWidth(0.7).moveTo(X, 99).lineTo(DERECHA, 99).stroke(c.filete);

  const leyenda: Estilo = ajustar(d, LEYENDA.toUpperCase(), { f: "fuerte", s: 9.6, c: c.acento, tr: 0.7 }, DERECHA - X - 20);
  d.lineWidth(0.7).rect(X, 705.5, DERECHA - X, 17).stroke(c.filete);
  poner(d, LEYENDA.toUpperCase(), (X + DERECHA - ancho(d, LEYENDA.toUpperCase(), leyenda)) / 2, 717.4, leyenda);

  const nota: Estilo = { s: 8, c: c.suave };
  const [deLaLista, ...dePesos] = notas.map((n) => partir(d, n, nota, DERECHA - X));
  const lineas = [...deLaLista.slice(0, 3 - dePesos.flat().length), ...dePesos.flat()];
  lineas.forEach((l, i) => poner(d, l, X, 733 + i * 9.4, nota));
  d.lineWidth(0.7).moveTo(X, 758).lineTo(DERECHA, 758).stroke(c.filete);
  poner(d, "DE NUNZIO NEGOCIOS INMOBILIARIOS", X, 770.5, { f: "fuerte", s: 8.6, c: c.acento, tr: 1.2 });
  poner(d, "Matías De Nunzio", X, 785, { f: "italica", s: 15.5, c: c.titulo });
  poner(d, "Martillero Público y Corredor Inmobiliario", X, 796, { s: 8.8, c: c.suave });
  poner(d, "MAT. 7886  |  TOMO XIV  |  FOLIO 149", X, 806, { s: 8.2, c: c.suave, tr: 0.7 });
  const contactos: [string, string, string][] = [
    ["WHATSAPP", "11-2742-4512", "https://wa.me/5491127424512"],
    ["WEB", "matulotes.app", SITIO],
    ["INSTAGRAM", "@matulotes.ok", "https://www.instagram.com/matulotes.ok/"],
    ["TIKTOK", "@inmobiliaria.denunzio", "https://www.tiktok.com/@inmobiliaria.denunzio"],
  ];
  contactos.forEach(([titulo, valor, url], i) => {
    const y = 770.5 + i * 11.9;
    const e: Estilo = { f: "fuerte", s: 10.2, c: c.titulo };
    const w = ancho(d, valor, e);
    alaDerecha(d, valor, DERECHA - 2, y, e);
    alaDerecha(d, titulo, DERECHA - 128, y, { f: "fuerte", s: 7.4, c: c.acento, tr: 0.8 });
    d.link(DERECHA - 2 - w, y - 9, w, 11.5, url);
  });
  poner(d, "Seguinos en nuestras redes para conocer los avances y los nuevos lanzamientos", X, 817.4, { f: "italica", s: 10.6, c: c.acento });
  if (hoja) alaDerecha(d, hoja, DERECHA - 2, 817.4, { s: 8.2, c: c.suave });
}

/** Cotización con la que se calculan los pesos. */
export type CotizacionLista = { venta: number; fecha: string };

/** PDF de la lista de valores, con las páginas que hagan falta según la cantidad de barrios. */
export function generarPdfLista(barrios: BarrioLista[], config: ConfigLista, blue: CotizacionLista | null = null, tema: TemaLista = "claro"): Promise<Buffer> {
  const c = TEMAS[tema];
  const base = path.join(process.cwd(), "assets");
  const d = new PDFDocument({
    size: "A4",
    margin: 0,
    autoFirstPage: false,
    info: { Title: "Lista de valores - De Nunzio Negocios Inmobiliarios", Author: "De Nunzio Negocios Inmobiliarios" },
  });
  const partes: Buffer[] = [];
  const listo = new Promise<Buffer>((ok, mal) => {
    d.on("data", (p: Buffer) => partes.push(p));
    d.on("end", () => ok(Buffer.concat(partes)));
    d.on("error", mal);
  });
  d.registerFont("titulo", path.join(base, "fonts/CormorantGaramond-SemiBold.ttf"));
  d.registerFont("italica", path.join(base, "fonts/CormorantGaramond-SemiBoldItalic.ttf"));
  d.registerFont("texto", path.join(base, "fonts/Jost-Medium.ttf"));
  d.registerFont("fuerte", path.join(base, "fonts/Jost-SemiBold.ttf"));
  const logo = path.join(base, "lista-valores/logo.png");
  const notas = [config.nota];
  if (blue) {
    const f = new Date(blue.fecha);
    const zona = { timeZone: "America/Argentina/Buenos_Aires" } as const;
    const dia = f.toLocaleDateString("es-AR", { ...zona, day: "2-digit", month: "2-digit", year: "numeric" });
    const hora = f.toLocaleTimeString("es-AR", { ...zona, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    const venta = new Intl.NumberFormat("es-AR").format(blue.venta);
    notas.push(`Valores de referencia en pesos tomados de DolarHoy: dólar blue venta $ ${venta}. Última actualización: ${dia}, ${hora} h.`);
  }

  const tarjetas = barrios.map((b, i) => preparar(d, b, i + 1, c, blue?.venta ?? null));
  // Primero se reparten las filas en hojas, para poder numerarlas.
  const hojas: { fila: Preparada[]; alto: number }[][] = [[]];
  let usado = 0;
  for (let i = 0; i < tarjetas.length; i += 2) {
    const fila = tarjetas.slice(i, i + 2);
    const alto = Math.max(...fila.map((t) => t.alto));
    if (usado && TOPE + usado + alto > PISO) {
      hojas.push([]);
      usado = 0;
    }
    hojas[hojas.length - 1].push({ fila, alto });
    usado += alto + SEPARACION;
  }
  hojas.forEach((filas, n) => {
    d.addPage();
    marco(d, logo, barrios, config, c, notas, hojas.length > 1 ? `${n + 1} de ${hojas.length}` : "");
    let y = TOPE;
    for (const { fila, alto } of filas) {
      fila.forEach((t, k) => tarjeta(d, t, X + k * (ANCHO + SEPARACION), y, alto, c));
      y += alto + SEPARACION;
    }
  });
  d.end();
  return listo;
}
