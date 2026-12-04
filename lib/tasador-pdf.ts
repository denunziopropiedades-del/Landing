import { INSTITUCION, fechaAr } from "@/lib/docs-clientes/compartido";
import { FIRMA_MARTILLERO_PNG_B64 } from "@/lib/docs-clientes/firma-martillero";
import { nombrePartido } from "@/lib/zonas";
import { formatoDistancia, fuentesDe } from "@/lib/puntos-interes";
import {
  TIPOS_TASADOR,
  caracteristicas,
  descripcionInmueble,
  informeEfectivo,
  labelOpcion,
  promedioComparables,
  unitarioComparable,
  usd,
  type Tasacion,
} from "@/lib/tasador";

const AZUL = "#0f1b2d";
const VERDE = "#6cc72f";
const GRIS = "#555555";
const TEXTO = "#222222";
const ANCHO = 495; // A4 con márgenes de 50
const PIE = 770;

function aBuffer(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.end();
  });
}

/** Informe comparativo de tasación en PDF, listo para enviar al propietario. */
export async function generarPdfTasacion(t: Tasacion): Promise<Buffer> {
  const PDFDocument = (await import("pdfkit")).default;
  const inf = informeEfectivo(t);
  const inmueble = descripcionInmueble(t);
  const fecha = fechaAr(t.informeAprobadoEn ?? new Date().toISOString());
  const doc = new PDFDocument({
    size: "A4",
    margin: 50,
    info: { Title: `Informe de tasación – ${inmueble}`, Author: INSTITUCION.nombre, Subject: "Informe comparativo de tasación" },
  });

  const espacio = (alto: number) => {
    if (doc.y + alto > PIE) {
      doc.addPage();
      doc.y = 50;
    }
  };
  const seccion = (titulo: string) => {
    espacio(60);
    doc.moveDown(0.7);
    doc.fontSize(11).fillColor(AZUL).font("Helvetica-Bold").text(titulo.toUpperCase(), 50, doc.y, { characterSpacing: 0.5 });
    doc.moveTo(50, doc.y + 2).lineTo(545, doc.y + 2).strokeColor("#dddddd").lineWidth(0.8).stroke();
    doc.moveDown(0.5);
  };
  const fila = (etiqueta: string, valor: string, negrita = false) => {
    espacio(30);
    const y = doc.y;
    doc.fontSize(10.5).fillColor(GRIS).font("Helvetica").text(etiqueta, 50, y, { width: 170 });
    const alto1 = doc.y - y;
    doc.fillColor(TEXTO).font(negrita ? "Helvetica-Bold" : "Helvetica").text(valor || "—", 225, y, { width: 320 });
    doc.y = y + Math.max(alto1, doc.y - y) + 4;
    doc.x = 50;
  };
  const parrafo = (texto: string, tamano = 10.5) => {
    espacio(40);
    doc.fontSize(tamano).fillColor(TEXTO).font("Helvetica").text(texto, 50, doc.y, { width: ANCHO, align: "justify", lineGap: 2 });
    doc.moveDown(0.5);
  };
  /** Tabla simple: anchos en puntos, alineación por columna. */
  const tabla = (encabezados: string[], filas: string[][], anchos: number[], derecha: number[] = []) => {
    const dibujar = (celdas: string[], cabecera: boolean) => {
      doc.fontSize(9).font(cabecera ? "Helvetica-Bold" : "Helvetica");
      const alto = Math.max(...celdas.map((c, i) => doc.heightOfString(c, { width: anchos[i] - 10 }))) + 9;
      espacio(alto + 4);
      const y = doc.y;
      if (cabecera) doc.rect(50, y, ANCHO, alto).fill(AZUL);
      let x = 50;
      celdas.forEach((c, i) => {
        doc.fillColor(cabecera ? "#ffffff" : TEXTO).text(c, x + 5, y + 5, { width: anchos[i] - 10, align: derecha.includes(i) ? "right" : "left" });
        x += anchos[i];
      });
      if (!cabecera) doc.moveTo(50, y + alto).lineTo(545, y + alto).strokeColor("#e3e7ef").lineWidth(0.6).stroke();
      doc.y = y + alto;
      doc.x = 50;
    };
    dibujar(encabezados, true);
    for (const f of filas) dibujar(f, false);
    doc.moveDown(0.6);
  };

  // Encabezado institucional
  doc.rect(0, 0, 595.28, 92).fill(AZUL);
  doc.fillColor(VERDE).font("Helvetica-Bold").fontSize(8.5).text("DE NUNZIO", 50, 26, { characterSpacing: 2 });
  doc.fillColor("#ffffff").fontSize(17).text("NEGOCIOS INMOBILIARIOS", 50, 38);
  doc
    .fillColor("#c9d2e3")
    .font("Helvetica")
    .fontSize(8.5)
    .text(`${INSTITUCION.titular} · ${INSTITUCION.titulo} · ${INSTITUCION.matricula}`, 50, 60)
    .text(`WhatsApp: ${INSTITUCION.whatsapp.join(" / ")}`, 50, 72);
  doc.y = 116;
  doc.x = 50;

  doc.fillColor(AZUL).font("Helvetica-Bold").fontSize(18).text("Informe de tasación", 50, doc.y);
  doc.fillColor(GRIS).font("Helvetica").fontSize(10.5).text(`Estudio comparativo de mercado  ·  ${fecha}`);

  seccion("Identificación del inmueble");
  fila("Inmueble", inmueble, true);
  fila("Tipo", labelOpcion(TIPOS_TASADOR, t.tipo));
  fila("Partido", nombrePartido(t.partido));
  if (t.localidad) fila("Localidad / barrio", t.localidad);
  if (t.direccion) fila("Dirección", t.direccion);
  fila("Solicitante", t.nombre);

  seccion("Objeto y alcance");
  parrafo(
    "Este informe estima el valor de mercado del inmueble para su venta, a partir de los datos informados por el solicitante, los valores de referencia de la zona y las ofertas comparables relevadas. No incluye inspección presencial ni estudio de títulos."
  );

  seccion(t.detalles ? "Características del inmueble" : "Características informadas");
  for (const c of caracteristicas(t)) fila(c.etiqueta, c.valor);
  if (t.detalles?.notas) parrafo(t.detalles.notas);

  const puntos = t.detalles?.puntos ?? [];
  if (puntos.length) {
    seccion("Ubicación, accesos y puntos de interés");
    const grupos = [...new Set(puntos.map((p) => p.grupo ?? "Otros"))];
    for (const g of grupos) {
      espacio(50);
      doc.fontSize(10).fillColor(VERDE).font("Helvetica-Bold").text(g, 50, doc.y);
      doc.moveDown(0.2);
      tabla(
        ["Detalle", "Tipo", "Distancia"],
        puntos.filter((p) => (p.grupo ?? "Otros") === g).map((p) => [p.nombre, p.categoria, formatoDistancia(p.distancia)]),
        [255, 150, 90],
        [2]
      );
    }
    parrafo(`Fuente: ${fuentesDe(puntos)}. Distancias aproximadas en línea recta desde las coordenadas del inmueble.`, 8.5);
  }

  seccion("Metodología y ajustes");
  parrafo(
    `Se aplicó el método comparativo de mercado: se parte del valor unitario de referencia para ${nombrePartido(t.partido)} y se lo ajusta por ubicación, superficie, estado, antigüedad, ${t.detalles ? "calidad de la construcción, servicios, " : ""}mejoras y situación documental${t.detalles ? ", con coeficientes de ajuste según el criterio profesional del martillero interviniente" : ""}.`
  );
  const final = t.detalles?.desgloseFinal ?? [];
  const desglose = final.length ? final : t.resultado.desglose;
  if (desglose?.length) {
    tabla(
      ["Concepto", "Detalle", "Importe"],
      desglose.map((r) => [r.concepto, r.detalle, r.importe ? usd(r.importe) : ""]),
      [110, 285, 100],
      [2]
    );
  }

  if (inf.comparables.length) {
    seccion("Propiedades comparables");
    const unidad = t.resultado.unidad;
    tabla(
      ["Comparable", "Precio publicado", `Superficie (${unidad})`, `USD/${unidad}`],
      inf.comparables.map((c) => [
        c.fuente ? `${c.descripcion}\n${c.fuente}` : c.descripcion,
        usd(c.precio),
        c.superficie > 0 ? c.superficie.toLocaleString("es-AR") : "—",
        unitarioComparable(c) > 0 ? usd(Math.round(unitarioComparable(c))) : "—",
      ]),
      [245, 90, 80, 80],
      [1, 2, 3]
    );
    const promedio = promedioComparables(inf.comparables);
    const unitarioFinal = t.resultado.superficie > 0 ? inf.central / t.resultado.superficie : 0;
    if (promedio > 0 && unitarioFinal > 0) {
      const dif = Math.round((unitarioFinal / promedio - 1) * 100);
      fila(`Promedio de comparables`, `${usd(Math.round(promedio))} por ${unidad}`);
      fila(`Valor del inmueble tasado`, `${usd(Math.round(unitarioFinal))} por ${unidad} (${dif >= 0 ? "+" : "−"}${Math.abs(dif)}% respecto del promedio)`, true);
    }
    parrafo("Los comparables son precios de publicación a la fecha del informe, no operaciones cerradas. El valor de cierre suele ubicarse por debajo del precio publicado.", 9);
  }

  seccion("Valor estimado");
  espacio(86);
  const yCaja = doc.y;
  doc.roundedRect(50, yCaja, ANCHO, 74, 8).fill(AZUL);
  const tercio = ANCHO / 3;
  [
    { titulo: "MÍNIMO", valor: usd(inf.minimo), color: "#ffffff" },
    { titulo: "VALOR CENTRAL", valor: usd(inf.central), color: VERDE },
    { titulo: "MÁXIMO", valor: usd(inf.maximo), color: "#ffffff" },
  ].forEach((v, i) => {
    doc.fillColor("#c9d2e3").font("Helvetica").fontSize(8).text(v.titulo, 50 + tercio * i, yCaja + 18, { width: tercio, align: "center", characterSpacing: 1 });
    doc.fillColor(v.color).font("Helvetica-Bold").fontSize(i === 1 ? 20 : 15).text(v.valor, 50 + tercio * i, yCaja + (i === 1 ? 34 : 37), { width: tercio, align: "center" });
  });
  doc.y = yCaja + 86;
  doc.x = 50;
  fila("Precio sugerido de publicación", usd(inf.publicacion), true);
  fila("Rango probable de negociación", `${usd(inf.minimo)} a ${usd(inf.central)}`);
  if (t.resultado.superficie > 0) fila("Valor unitario", `${usd(Math.round(inf.central / t.resultado.superficie))} por ${t.resultado.unidad}`);

  seccion("Honorarios profesionales");
  fila("Parte vendedora (3%)", usd(Math.round(inf.central * 0.03)));
  fila("Parte compradora (3%)", usd(Math.round(inf.central * 0.03)));
  parrafo("Importes estimados sobre el valor central; se calculan sobre el precio final de la operación y no forman parte del valor del inmueble.", 9);

  if (inf.observaciones) {
    seccion("Observaciones");
    for (const p of inf.observaciones.split(/\n{2,}/)) if (p.trim()) parrafo(p.trim().replace(/\s*\n\s*/g, " "));
  }

  seccion("Verificaciones pendientes");
  for (const v of [
    "Título de propiedad, titularidad registral e informe de dominio e inhibiciones.",
    "Plano de mensura, nomenclatura catastral y estado parcelario.",
    "Zonificación y usos permitidos; superficie construida declarada.",
    "Impuestos, tasas y servicios al día.",
    "Inspección presencial del inmueble.",
  ])
    parrafo(`•  ${v}`, 10);

  seccion("Conclusión");
  parrafo(
    `De acuerdo con el análisis realizado, el valor de mercado estimado del inmueble es de ${usd(inf.central)}, dentro de un rango de ${usd(inf.minimo)} a ${usd(inf.maximo)}. Se recomienda publicarlo en ${usd(inf.publicacion)}. Esta tasación es una estimación profesional de valor a la fecha indicada, sujeta a la inspección del inmueble y a la verificación de su documentación; no constituye pericia judicial.`
  );

  espacio(150);
  doc.moveDown(5.5);
  const yFirma = doc.y;
  // Firma y sello del martillero sobre la línea de firma.
  try {
    doc.image(Buffer.from(FIRMA_MARTILLERO_PNG_B64, "base64"), 395, yFirma - 66, { fit: [90, 100], align: "center" });
  } catch {
    /* sin imagen: queda la línea */
  }
  doc.moveTo(345, yFirma).lineTo(535, yFirma).strokeColor("#888888").lineWidth(0.6).stroke();
  doc.fontSize(9).fillColor(TEXTO).font("Helvetica-Bold").text(INSTITUCION.titular, 345, yFirma + 5, { width: 190, align: "center" });
  doc.font("Helvetica").fillColor(GRIS).fontSize(8.5).text(`${INSTITUCION.titulo}`, 345, doc.y, { width: 190, align: "center" });
  doc.text(INSTITUCION.matricula.replace(/^Matr[ií]cula\s*(COL\s*)?/i, "Mat. "), 345, doc.y, { width: 190, align: "center" });
  doc.text(fecha, 50, yFirma + 5, { width: 200 });

  return aBuffer(doc);
}

/** Imagen de mapa (calle o satelital) centrada en el inmueble. Google Static Maps si hay clave; si no, Esri. Devuelve null si falla. */
async function imagenMapa(lat: number, lng: number, tipo: "calle" | "satelite"): Promise<Buffer | null> {
  const bajar = async (url: string) => {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!r.ok || !(r.headers.get("content-type") ?? "").startsWith("image/")) return null;
      const b = Buffer.from(await r.arrayBuffer());
      return b.length > 2000 ? b : null;
    } catch {
      return null;
    }
  };
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (key) {
    const zoom = tipo === "satelite" ? 17 : 15;
    const g = await bajar(
      `https://maps.googleapis.com/maps/api/staticmap?center=${lat},${lng}&zoom=${zoom}&size=480x340&scale=2&maptype=${tipo === "satelite" ? "satellite" : "roadmap"}&language=es&region=ar&key=${key}`
    );
    if (g) return g;
  }
  // Respaldo sin clave: servicio de exportación de Esri (ArcGIS Online).
  const mitadAncho = tipo === "satelite" ? 320 : 1300; // metros
  const mitadAlto = mitadAncho * (340 / 480);
  const dLng = mitadAncho / (111320 * Math.cos((lat * Math.PI) / 180));
  const dLat = mitadAlto / 110540;
  const servicio = tipo === "satelite" ? "World_Imagery" : "World_Street_Map";
  return bajar(
    `https://server.arcgisonline.com/ArcGIS/rest/services/${servicio}/MapServer/export?bbox=${lng - dLng},${lat - dLat},${lng + dLng},${lat + dLat}&bboxSR=4326&imageSR=3857&size=960,680&format=jpg&f=image`
  );
}

/** Pin de ubicación dibujado en (x, y) = punta del pin. */
function dibujarPin(doc: PDFKit.PDFDocument, x: number, y: number) {
  doc.save();
  doc.circle(x, y, 2.2).fillOpacity(0.35).fill("#000000");
  doc.fillOpacity(1);
  doc
    .moveTo(x, y)
    .bezierCurveTo(x - 4, y - 9, x - 10, y - 13, x - 10, y - 20)
    .bezierCurveTo(x - 10, y - 26, x - 5.5, y - 30, x, y - 30)
    .bezierCurveTo(x + 5.5, y - 30, x + 10, y - 26, x + 10, y - 20)
    .bezierCurveTo(x + 10, y - 13, x + 4, y - 9, x, y)
    .fillAndStroke("#d93025", "#ffffff");
  doc.circle(x, y - 20, 3.6).fill("#ffffff");
  doc.restore();
}

/**
 * Ficha de venta en PDF para enviar a interesados (compradores).
 * Muestra el inmueble, sus características, el entorno y el precio de venta.
 * Incluye mapa de calles y vista satelital con pin cuando la tasación tiene coordenadas.
 * No incluye datos del propietario, rango de valores, comparables ni honorarios.
 */
export async function generarPdfFichaVenta(t: Tasacion): Promise<Buffer> {
  const PDFDocument = (await import("pdfkit")).default;
  const inf = informeEfectivo(t);
  const inmueble = descripcionInmueble(t);
  const fecha = fechaAr(new Date().toISOString());
  const zona = [t.localidad, nombrePartido(t.partido)].filter(Boolean).join(", ");
  const lat = t.detalles?.lat;
  const lng = t.detalles?.lng;
  const conCoords = lat != null && lng != null;
  const [mapaCalle, mapaSatelite] = conCoords
    ? await Promise.all([imagenMapa(lat, lng, "calle"), imagenMapa(lat, lng, "satelite")])
    : [null, null];
  const doc = new PDFDocument({
    size: "A4",
    margin: 50,
    info: { Title: `En venta – ${inmueble}`, Author: INSTITUCION.nombre, Subject: "Ficha de venta" },
  });

  const espacio = (alto: number) => {
    if (doc.y + alto > PIE) {
      doc.addPage();
      doc.y = 50;
    }
  };
  const seccion = (titulo: string) => {
    espacio(60);
    doc.moveDown(0.7);
    doc.fontSize(11).fillColor(AZUL).font("Helvetica-Bold").text(titulo.toUpperCase(), 50, doc.y, { characterSpacing: 0.5 });
    doc.moveTo(50, doc.y + 2).lineTo(545, doc.y + 2).strokeColor("#dddddd").lineWidth(0.8).stroke();
    doc.moveDown(0.5);
  };
  const fila = (etiqueta: string, valor: string, negrita = false) => {
    espacio(30);
    const y = doc.y;
    doc.fontSize(10.5).fillColor(GRIS).font("Helvetica").text(etiqueta, 50, y, { width: 170 });
    const alto1 = doc.y - y;
    doc.fillColor(TEXTO).font(negrita ? "Helvetica-Bold" : "Helvetica").text(valor || "—", 225, y, { width: 320 });
    doc.y = y + Math.max(alto1, doc.y - y) + 4;
    doc.x = 50;
  };
  const parrafo = (texto: string, tamano = 10.5) => {
    espacio(40);
    doc.fontSize(tamano).fillColor(TEXTO).font("Helvetica").text(texto, 50, doc.y, { width: ANCHO, align: "justify", lineGap: 2 });
    doc.moveDown(0.5);
  };

  // Encabezado institucional
  doc.rect(0, 0, 595.28, 92).fill(AZUL);
  doc.fillColor(VERDE).font("Helvetica-Bold").fontSize(8.5).text("DE NUNZIO", 50, 26, { characterSpacing: 2 });
  doc.fillColor("#ffffff").fontSize(17).text("NEGOCIOS INMOBILIARIOS", 50, 38);
  doc
    .fillColor("#c9d2e3")
    .font("Helvetica")
    .fontSize(8.5)
    .text(`${INSTITUCION.titular} · ${INSTITUCION.titulo} · ${INSTITUCION.matricula}`, 50, 60)
    .text(`WhatsApp: ${INSTITUCION.whatsapp.join(" / ")} · matulotes.app`, 50, 72);
  doc.y = 116;
  doc.x = 50;

  doc.fillColor(GRIS).font("Helvetica-Bold").fontSize(9).text("EN VENTA", 50, doc.y, { characterSpacing: 1.5 });
  doc.fillColor(AZUL).font("Helvetica-Bold").fontSize(19).text(inmueble, 50, doc.y + 2, { width: ANCHO });
  if (zona) doc.fillColor(GRIS).font("Helvetica").fontSize(11).text(zona, 50, doc.y + 2, { width: ANCHO });
  doc.moveDown(0.8);

  // Precio de venta destacado
  espacio(90);
  const yCaja = doc.y;
  doc.roundedRect(50, yCaja, ANCHO, 74, 8).fill(AZUL);
  doc.fillColor("#c9d2e3").font("Helvetica").fontSize(8.5).text("PRECIO DE VENTA", 50, yCaja + 16, { width: ANCHO, align: "center", characterSpacing: 1.5 });
  doc.fillColor(VERDE).font("Helvetica-Bold").fontSize(26).text(usd(inf.publicacion), 50, yCaja + 32, { width: ANCHO, align: "center" });
  doc.y = yCaja + 86;
  doc.x = 50;
  if (t.resultado.superficie > 0)
    fila("Valor por unidad", `${usd(Math.round(inf.publicacion / t.resultado.superficie))} por ${t.resultado.unidad}`);

  seccion("Características");
  fila("Tipo", labelOpcion(TIPOS_TASADOR, t.tipo));
  for (const c of caracteristicas(t)) fila(c.etiqueta, c.valor);
  if (t.detalles?.notas) parrafo(t.detalles.notas);

  if (conCoords) {
    seccion("Ubicación");
    if (t.direccion) fila("Dirección", t.direccion);
    if (mapaCalle || mapaSatelite) {
      espacio(205);
      const yMapa = doc.y;
      const ancho = 240;
      const alto = 170;
      const mapas: { img: Buffer | null; titulo: string; x: number }[] = [
        { img: mapaCalle, titulo: "Mapa de calles", x: 50 },
        { img: mapaSatelite, titulo: "Vista satelital", x: 305 },
      ];
      for (const m of mapas) {
        if (!m.img) continue;
        try {
          doc.save();
          doc.roundedRect(m.x, yMapa, ancho, alto, 6).clip();
          doc.image(m.img, m.x, yMapa, { width: ancho, height: alto });
          doc.restore();
          doc.roundedRect(m.x, yMapa, ancho, alto, 6).strokeColor("#cccccc").lineWidth(0.6).stroke();
          dibujarPin(doc, m.x + ancho / 2, yMapa + alto / 2);
          doc.fontSize(8.5).fillColor(GRIS).font("Helvetica").text(m.titulo, m.x, yMapa + alto + 5, { width: ancho, align: "center" });
        } catch {
          /* imagen inválida: se omite */
        }
      }
      doc.y = yMapa + alto + 22;
      doc.x = 50;
    }
    const link = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
    doc.fontSize(10).fillColor(AZUL).font("Helvetica-Bold").text("Ver ubicación en Google Maps", 50, doc.y, { link, underline: true });
    doc.moveDown(0.3);
  }

  const puntos = t.detalles?.puntos ?? [];
  if (puntos.length) {
    seccion("Accesos y puntos de interés");
    const grupos = [...new Set(puntos.map((p) => p.grupo ?? "Otros"))];
    for (const g of grupos) {
      espacio(40);
      doc.fontSize(10).fillColor(VERDE).font("Helvetica-Bold").text(g, 50, doc.y);
      doc.moveDown(0.15);
      for (const p of puntos.filter((x) => (x.grupo ?? "Otros") === g).slice(0, 8)) {
        espacio(18);
        const y = doc.y;
        doc.fontSize(9.5).fillColor(TEXTO).font("Helvetica").text(`${p.nombre} (${p.categoria})`, 58, y, { width: 380 });
        const alto = doc.y - y;
        doc.fillColor(GRIS).text(formatoDistancia(p.distancia), 445, y, { width: 100, align: "right" });
        doc.y = y + Math.max(alto, 12) + 2;
        doc.x = 50;
      }
      doc.moveDown(0.3);
    }
    parrafo(`Distancias aproximadas en línea recta. Fuente: ${fuentesDe(puntos)}.`, 8.5);
  }

  seccion("Consultas y visitas");
  parrafo(
    `Para coordinar una visita o recibir más información, escribinos por WhatsApp al ${INSTITUCION.whatsapp.join(" / ")}. Seguinos en Instagram, Facebook y TikTok (@inmobiliaria.denunzio) para ver nuevas oportunidades. ${INSTITUCION.leyenda}`
  );
  parrafo(
    `Precio expresado en dólares estadounidenses, sujeto a modificación sin previo aviso y a la disponibilidad del inmueble. La información es orientativa y no constituye oferta vinculante; las medidas y la documentación se confirman al momento de la operación. Ficha emitida el ${fecha}.`,
    8.5
  );

  return aBuffer(doc);
}
