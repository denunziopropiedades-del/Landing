import path from "node:path";
import PDFDocument from "pdfkit";
import { type BarrioLista, type ConfigLista } from "@/lib/lista-valores-tipos";

const SITIO = "https://matulotes.app";
const C = { fondo: "#f2ebdd", tarjeta: "#fbf7ee", borde: "#d9c9a3", dorado: "#a8843c", negro: "#0d0d0d", texto: "#2a2620", gris: "#6e6552" };
const X = 38;
const DERECHA = 557.3;
const ANCHO = 166.43;
const PASO = 176.43;
const ALTO = 172;
const TOPE = 146;
const PISO = 684;
const INTERIOR = ANCHO - 22;

type Doc = PDFKit.PDFDocument;
type Fuente = "titulo" | "italica" | "texto";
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
  for (const p of t.split(/\s+/).filter(Boolean)) {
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
  while (s > 4 && ancho(d, t, { ...e, s, tr }) > max) {
    s -= 0.25;
    tr = tr * 0.96;
  }
  return { ...e, s, tr };
}

const ZONA: Estilo = { s: 6.3, c: C.dorado, tr: 1.2 };
const MEDIDA: Estilo = { s: 7.8, c: C.gris };
const TITULO: Estilo = { s: 5.8, c: C.dorado, tr: 1.1 };
const VALOR: Estilo = { s: 8.6, c: C.texto };
const LINK: Estilo = { s: 7.4, c: C.dorado };
const SELLO: Estilo = { s: 5.6, c: C.dorado, tr: 1 };

type Preparada = { b: BarrioLista; numero: number; medida: string[]; valores: { titulo: string; lineas: string[] }[]; sellos: { t: string; e: Estilo; w: number }[]; sellosArriba: number; alto: number };

function preparar(d: Doc, b: BarrioLista, numero: number): Preparada {
  const medida = partir(d, b.medida, MEDIDA, INTERIOR);
  const valores = b.renglones.map((r) => ({ titulo: r.titulo.toUpperCase(), lineas: partir(d, r.valor, VALOR, INTERIOR) }));
  const sellos = [b.escritura, b.etiqueta]
    .filter((t): t is string => !!t)
    .map((t) => {
      const e = ajustar(d, t.toUpperCase(), SELLO, INTERIOR - 12);
      return { t: t.toUpperCase(), e, w: ancho(d, t.toUpperCase(), e) + 12 };
    });
  // El primer sello va al lado de "Ver ubicación" si entra; los demás, arriba.
  const libre = INTERIOR - (hayUbicacion(b) ? 57 : 0);
  const sellosArriba = sellos.length ? (sellos[0].w <= libre ? sellos.length - 1 : sellos.length) : 0;
  let y = 57.8 + Math.max(0, medida.length - 1) * 9.6 + (medida.length ? 0 : -9.6);
  for (const v of valores) y += 15.8 + 11.6 + (v.lineas.length - 1) * 10.2 - 3;
  return { b, numero, medida, valores, sellos, sellosArriba, alto: Math.max(ALTO, y + 22 + sellosArriba * 16) };
}

const hayUbicacion = (b: BarrioLista) => (b.lat != null && b.lng != null) || !!b.mapsUrl;
const linkUbicacion = (b: BarrioLista) => (b.lat != null && b.lng != null ? `${SITIO}/ubicaciones?p=${b.slug}` : b.mapsUrl!);

function pin(d: Doc, cx: number, cy: number, color: string, numero: number) {
  d.save().fillColor(color);
  d.moveTo(cx - 5, cy + 3.2).lineTo(cx, cy + 11).lineTo(cx + 5, cy + 3.2).fill();
  d.circle(cx, cy, 6).fill(color);
  d.restore();
  const e: Estilo = { s: numero > 9 ? 6.6 : 8, c: "#ffffff" };
  poner(d, String(numero), cx - ancho(d, String(numero), e) / 2, cy + 2.8, e);
}

function tarjeta(d: Doc, p: Preparada, x: number, top: number, alto: number) {
  const { b } = p;
  const ix = x + 11;
  d.lineWidth(0.6).rect(x, top, ANCHO, alto).fillAndStroke(C.tarjeta, C.borde);
  d.rect(x, top, ANCHO, 2.2).fill(C.dorado);
  const conPin = hayUbicacion(b);
  poner(d, b.zona.toUpperCase(), ix, top + 18, ajustar(d, b.zona.toUpperCase(), ZONA, INTERIOR - (conPin ? 16 : 0)));

  // Nombre y etapa en el mismo renglón, achicados juntos si hace falta.
  let s = 16.5;
  const total = (t: number) => ancho(d, b.nombre, { f: "titulo", s: t, c: C.negro }) + (b.etapa ? 5 + ancho(d, b.etapa, { f: "italica", s: t * 0.86, c: C.dorado }) : 0);
  while (s > 7 && total(s) > INTERIOR) s -= 0.25;
  const fin = poner(d, b.nombre, ix, top + 37, { f: "titulo", s, c: C.negro });
  if (b.etapa) poner(d, b.etapa, fin + 5, top + 37, { f: "italica", s: s * 0.86, c: C.dorado });
  d.lineWidth(0.4).moveTo(ix, top + 46).lineTo(ix + 26, top + 46).stroke(C.dorado);

  let y = top + 57.8;
  p.medida.forEach((l, i) => poner(d, l, ix, y + i * 9.6, MEDIDA));
  y += Math.max(0, p.medida.length - 1) * 9.6 - (p.medida.length ? 0 : 9.6);
  for (const v of p.valores) {
    y += 15.8;
    poner(d, v.titulo, ix, y, ajustar(d, v.titulo, TITULO, INTERIOR));
    y += 11.6;
    v.lineas.forEach((l, i) => poner(d, l, ix, y + i * 10.2, VALOR));
    y += (v.lineas.length - 1) * 10.2 - 3;
  }

  const base = top + alto - 11;
  if (conPin) {
    const url = linkUbicacion(b);
    const f = poner(d, "Ver ubicación  ›", ix, base, LINK);
    d.lineWidth(0.4).moveTo(ix, base + 1.8).lineTo(f, base + 1.8).stroke(C.dorado);
    d.link(ix - 2, base - 11, f - ix + 8, 17, url);
    pin(d, x + ANCHO - 16.5, top + 12.5, b.color, p.numero);
    d.link(x + ANCHO - 25, top + 4, 17, 21, url);
  }
  p.sellos.forEach((sello, i) => {
    const fila = i + (p.sellosArriba === p.sellos.length ? 1 : 0);
    const sy = base - 8 - fila * 16;
    const sx = x + ANCHO - 11 - sello.w;
    d.lineWidth(0.6).roundedRect(sx, sy, sello.w, 11.8, 2).stroke(C.dorado);
    poner(d, sello.t, sx + 6, sy + 7.9, sello.e);
  });
}

function marco(d: Doc, logo: string, barrios: BarrioLista[], config: ConfigLista) {
  d.rect(0, 0, d.page.width, d.page.height).fill(C.fondo);
  d.lineWidth(0.8).rect(16, 16, 563.3, 809.9).stroke(C.dorado);
  d.lineWidth(0.3).rect(20, 20, 555.3, 801.9).stroke(C.dorado);
  d.image(logo, X, 40, { width: 74 });
  poner(d, "LISTA DE VALORES", 130, 62, { s: 9, c: C.dorado, tr: 2.8 });
  poner(d, "Lotes en Zona Sur", 130, 92, { f: "titulo", s: 30, c: C.negro });
  // Partidos o localidades, sin repetir: la primera parte de cada zona.
  const zonas = [...new Set(barrios.map((b) => b.zona.split("·")[0].trim()).filter(Boolean))].join(" · ");
  poner(d, zonas, 130, 110, ajustar(d, zonas, { f: "italica", s: 13, c: C.gris }, DERECHA - 130));
  alaDerecha(d, config.periodo.toUpperCase(), 555.3, 62, { s: 7.5, c: C.gris, tr: 1.8 });
  d.lineWidth(0.6).moveTo(X, 132).lineTo(DERECHA, 132).stroke(C.dorado);

  const nota: Estilo = { s: 6.9, c: C.gris };
  partir(d, config.nota, nota, DERECHA - X).slice(0, 2).forEach((l, i, t) => poner(d, l, X, 696 - (t.length > 1 ? 1 : 0) + i * 8.4, nota));
  d.lineWidth(0.6).moveTo(X, 708).lineTo(DERECHA, 708).stroke(C.dorado);
  poner(d, "DE NUNZIO NEGOCIOS INMOBILIARIOS", X, 728, { s: 7.6, c: C.dorado, tr: 1.6 });
  poner(d, "Matías De Nunzio", X, 746, { f: "italica", s: 15, c: C.negro });
  poner(d, "Martillero Público y Corredor Inmobiliario", X, 759, { s: 7.6, c: C.texto });
  poner(d, "MAT. 7886  |  TOMO XIV  |  FOLIO 149", X, 771, { s: 6.8, c: C.gris, tr: 1.1 });
  const contactos: [string, string, string][] = [
    ["WHATSAPP", "11-2742-4512", "https://wa.me/5491127424512"],
    ["WEB", "matulotes.app", SITIO],
    ["INSTAGRAM", "@matulotes.ok", "https://www.instagram.com/matulotes.ok/"],
    ["TIKTOK", "@inmobiliaria.denunzio", "https://www.tiktok.com/@inmobiliaria.denunzio"],
  ];
  contactos.forEach(([titulo, valor, url], i) => {
    const y = 728 + i * 22;
    const e: Estilo = { s: 9.5, c: C.negro };
    alaDerecha(d, titulo, 555.3, y, { s: 5.9, c: C.dorado, tr: 1.1 });
    alaDerecha(d, valor, 555.3, y + 11.5, e);
    const w = ancho(d, valor, e);
    d.link(555.3 - w, y + 2, w, 12, url);
  });
  const redes = "Seguinos en nuestras redes para conocer los avances y los nuevos lanzamientos";
  poner(d, redes, 152, 814.9, { f: "italica", s: 10.5, c: C.dorado });
}

/** PDF de la lista de valores, con las páginas que hagan falta según la cantidad de barrios. */
export function generarPdfLista(barrios: BarrioLista[], config: ConfigLista): Promise<Buffer> {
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
  d.registerFont("titulo", path.join(base, "fonts/CormorantGaramond-Medium.ttf"));
  d.registerFont("italica", path.join(base, "fonts/CormorantGaramond-MediumItalic.ttf"));
  d.registerFont("texto", path.join(base, "fonts/Jost-Regular.ttf"));
  const logo = path.join(base, "lista-valores/logo.png");
  const nuevaPagina = () => {
    d.addPage();
    marco(d, logo, barrios, config);
  };
  nuevaPagina();
  const tarjetas = barrios.map((b, i) => preparar(d, b, i + 1));
  let y = TOPE;
  for (let i = 0; i < tarjetas.length; i += 3) {
    const fila = tarjetas.slice(i, i + 3);
    const alto = Math.max(...fila.map((t) => t.alto));
    if (y > TOPE && y + alto > PISO) {
      nuevaPagina();
      y = TOPE;
    }
    fila.forEach((t, k) => tarjeta(d, t, X + k * PASO, y, alto));
    y += alto + 10;
  }
  d.end();
  return listo;
}

