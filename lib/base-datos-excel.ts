import ExcelJS from "exceljs";

/** Arma "BASE DE DATOS – LEADS INMOBILIARIOS.xlsx" con lo que hay en el CRM en ese momento. */

export const NOMBRE_ARCHIVO = "BASE DE DATOS – LEADS INMOBILIARIOS.xlsx";
export const CAMPANA_ENERO = "DNNI – Formulario – Compradores y propietarios – Enero 2027";

export type FilaBase = {
  creado_en: string;
  nombre: string | null;
  apellido: string | null;
  telefono: string | null;
  email: string | null;
  origen: string | null;
  tipo: string | null;
  utm_campaign: string | null;
  meta_conjunto?: string | null;
  meta_anuncio?: string | null;
  tipo_interes?: string | null;
  estado: string;
  observaciones: string | null;
  con_visita: boolean;
};

const NEGRO = "FF0D0D0D", DORADO = "FFC9A24A", CLARO = "FFE6C77A", MARFIL = "FFF2EBDD", OSCURO = "FF7A5E22";

export const ESTADOS: Record<string, string> = {
  nuevo: "NUEVO LEAD",
  contactado: "CONTACTADO",
  visita_programada: "VISITA PROGRAMADA",
  visita_realizada: "VISITA REALIZADA",
  reservado: "RESERVADO",
  pago_confirmado: "PAGO CONFIRMADO",
  pendiente_firma_escribania: "PENDIENTE FIRMA ESCRIBANÍA",
  firmado_escribania: "FIRMADO ESCRIBANÍA",
  vendido: "VENDIDO",
  descartado: "DESCARTADO",
};
const ORIGENES: Record<string, string> = {
  meta_lead_ads: "Formulario Meta Ads", whatsapp: "WhatsApp", messenger: "Messenger", instagram: "Instagram",
  meta: "Facebook / Instagram", directo: "Web", referido_web: "Web (referido)", google: "Google",
};
const TIPOS: Record<string, string> = { visita: "Agenda de visitas", reserva: "Reserva", manual: "Carga manual", contacto: "Web", meta: "Formulario Meta Ads" };

const relleno = (argb: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb } });

/** Fecha con la hora de Argentina (Excel no guarda huso horario). */
const fechaAr = (iso: string) => new Date(new Date(iso).getTime() - 3 * 3600 * 1000);

const COLS: [string, number][] = [
  ["Fecha y hora de ingreso", 18], ["Nombre completo", 26], ["Teléfono", 17], ["Correo electrónico", 30], ["Origen", 21],
  ["Campaña de origen", 30], ["Conjunto de anuncios", 26], ["Anuncio de procedencia", 26], ["Tipo de interés", 16],
  ["Estado comercial", 25], ["Visita coordinada", 12], ["WhatsApp", 13], ["Observaciones", 60],
];
const FILA_ENC = 7;

export function armarBaseDatos(filas: FilaBase[], generado = new Date()): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = "De Nunzio Negocios Inmobiliarios";
  wb.created = generado;
  wb.calcProperties.fullCalcOnLoad = true;

  const h = wb.addWorksheet("Leads", { views: [{ state: "frozen", xSplit: 0, ySplit: FILA_ENC, showGridLines: false }] });
  const ultima = Math.max(FILA_ENC + filas.length, FILA_ENC + 1);
  const rango = (c: string) => `Leads!$${c}$${FILA_ENC + 1}:$${c}$${ultima}`;
  const local = (c: string) => `$${c}$${FILA_ENC + 1}:$${c}$${ultima}`;

  COLS.forEach(([, ancho], i) => (h.getColumn(i + 1).width = ancho));
  const cabecera = (hoja: ExcelJS.Worksheet, titulo: string, columnas: number) => {
    for (let r = 1; r <= 2; r++) for (let c = 1; c <= columnas; c++) hoja.getCell(r, c).fill = relleno(NEGRO);
    hoja.getCell("A1").value = titulo;
    hoja.getCell("A1").font = { name: "Georgia", size: 16, bold: true, color: { argb: CLARO } };
    hoja.getCell("A2").value = `DE NUNZIO NEGOCIOS INMOBILIARIOS · Mat. 7886 | Tomo XIV | Folio 149 · Datos del CRM al ${fechaAr(generado.toISOString()).toISOString().slice(0, 16).replace(/(\d+)-(\d+)-(\d+)T/, "$3/$2/$1 ")}`;
    hoja.getCell("A2").font = { name: "Calibri", size: 10, color: { argb: MARFIL } };
    hoja.getRow(1).height = 28;
  };
  cabecera(h, "Base de datos de leads", COLS.length);

  // Buscador por teléfono: compara los últimos 8 números, así funciona con o sin 549, 15, espacios o guiones.
  h.getCell("A4").value = "Buscar por teléfono";
  h.getCell("A4").font = { bold: true };
  const busca = h.getCell("B4");
  busca.fill = relleno(MARFIL);
  busca.numFmt = "@";
  busca.border = { bottom: { style: "medium", color: { argb: DORADO } } };
  const limpio = `RIGHT(SUBSTITUTE(SUBSTITUTE(SUBSTITUTE($B$4," ",""),"-",""),"+",""),8)`;
  const hallar = `MATCH("*"&${limpio},${local("C")},0)`;
  const resultado = (celda: string, etiqueta: string, col: string, formato?: string) => {
    const [l, n] = [celda[0], Number(celda.slice(1))];
    h.getCell(`${l}${n - 1}`).value = etiqueta;
    h.getCell(`${l}${n - 1}`).font = { size: 9, color: { argb: OSCURO } };
    h.getCell(celda).value = { formula: `IF(LEN($B$4)<8,"",IFERROR(INDEX(${local(col)},${hallar}),"No está en la base"))`, result: "" };
    if (formato) h.getCell(celda).numFmt = formato;
    h.getCell(celda).font = { bold: true };
    h.getCell(celda).alignment = { horizontal: "left" };
  };
  resultado("D4", "Nombre", "B");
  resultado("E4", "Ingreso", "A", "dd/mm/yyyy hh:mm");
  resultado("F4", "Estado comercial", "J");
  resultado("G4", "Origen", "E");
  h.getCell("A5").value = "Escribí al menos 8 números. El estado se cambia en el CRM; esta planilla se genera con los datos de ese momento.";
  h.getCell("A5").font = { italic: true, size: 9, color: { argb: "FF666666" } };

  const enc = h.getRow(FILA_ENC);
  COLS.forEach(([t], i) => {
    const c = enc.getCell(i + 1);
    c.value = t;
    c.font = { bold: true, color: { argb: CLARO } };
    c.fill = relleno(NEGRO);
    c.alignment = { vertical: "middle", wrapText: true };
  });
  enc.height = 32;

  filas.forEach((l, i) => {
    const tel = (l.telefono ?? "").replace(/\D/g, "");
    const r = h.getRow(FILA_ENC + 1 + i);
    const mail = l.email && !l.email.endsWith("@matulotes.app") ? l.email : "";
    r.values = [
      fechaAr(l.creado_en),
      [l.nombre, l.apellido].filter(Boolean).join(" "),
      tel,
      mail,
      (l.origen && (ORIGENES[l.origen] ?? l.origen)) || TIPOS[l.tipo ?? ""] || "Sin dato",
      l.utm_campaign ?? "",
      l.meta_conjunto ?? "",
      l.meta_anuncio ?? "",
      l.tipo_interes ?? "",
      ESTADOS[l.estado] ?? l.estado.toUpperCase(),
      l.con_visita || /^visita_/.test(l.estado) ? "SÍ" : "NO",
      "",
      (l.observaciones ?? "").replace(/\s*\n+\s*/g, " · ").slice(0, 1000),
    ];
    r.getCell(1).numFmt = "dd/mm/yyyy hh:mm";
    r.getCell(1).alignment = { horizontal: "left" };
    r.getCell(3).numFmt = "@";
    if (tel.length >= 10) {
      r.getCell(12).value = { text: "Escribir", hyperlink: `https://wa.me/${tel}` };
      r.getCell(12).font = { underline: true, color: { argb: OSCURO } };
    }
    // Una línea por contacto: la observación completa se lee al tocar la celda.
    r.getCell(13).alignment = { wrapText: true, vertical: "top" };
    r.height = 16;
    if (i % 2) r.eachCell({ includeEmpty: true }, (c) => (c.fill = relleno("FFFAF6EC")));
  });
  h.autoFilter = { from: { row: FILA_ENC, column: 1 }, to: { row: ultima, column: COLS.length } };

  // ---- Indicadores
  const k = wb.addWorksheet("Indicadores", { views: [{ showGridLines: false }] });
  [34, 24, 20, 62].forEach((w, i) => (k.getColumn(i + 1).width = w));
  cabecera(k, "Indicadores", 4);
  k.getCell("A4").value = "Campaña analizada";
  k.getCell("B4").value = CAMPANA_ENERO;
  k.mergeCells("B4:D4");
  k.getCell("A5").value = "Inversión publicitaria (ARS)";
  k.getCell("B5").numFmt = '"$" #,##0';
  k.getCell("D5").value = "Cargar a mano el importe gastado que muestra Meta.";
  for (const c of ["B4", "B5"]) {
    k.getCell(c).fill = relleno(MARFIL);
    k.getCell(c).border = { bottom: { style: "medium", color: { argb: DORADO } } };
  }
  ["A4", "A5"].forEach((c) => (k.getCell(c).font = { bold: true }));
  const titulos = (fila: number, t: string[]) =>
    t.forEach((x, i) => {
      const c = k.getCell(fila, i + 1);
      c.value = x;
      c.font = { bold: true, color: { argb: CLARO } };
      c.fill = relleno(NEGRO);
      c.alignment = { horizontal: i === 1 || i === 2 ? "right" : "left", indent: i === 3 ? 2 : 0 };
    });
  titulos(7, ["Indicador", "Campaña", "Todo el CRM", "Cómo se cuenta"]);

  const est = (l: FilaBase) => l.estado;
  const vis = (l: FilaBase) => l.con_visita || /^visita_/.test(l.estado);
  const deCampana = filas.filter((l) => l.utm_campaign === CAMPANA_ENERO);
  const contactado = (l: FilaBase) => est(l) !== "nuevo" && est(l) !== "descartado";
  const cerrada = (l: FilaBase) => est(l) === "vendido" || est(l) === "firmado_escribania";
  const camp = `${rango("F")},$B$4`;
  const par = (crit: string[]): [string, string] => [
    crit.map((c) => `COUNTIFS(${[camp, c].filter(Boolean).join(",")})`).join("+"),
    crit.map((c) => (c ? `COUNTIFS(${c})` : `COUNTA(${rango("A")})`)).join("+"),
  ];
  const J = rango("J");
  const contar = (f: (l: FilaBase) => boolean): [number, number] => [deCampana.filter(f).length, filas.filter(f).length];
  const datos: [string, [string, string], [number, number], string][] = [
    ["Total de leads", par([""]), contar(() => true), "Fichas registradas, sin teléfonos repetidos en los ingresos nuevos."],
    ["Leads contactados", par([`${J},"<>NUEVO LEAD",${J},"<>DESCARTADO"`]), contar(contactado), "Todo estado posterior a NUEVO LEAD, sin los descartados."],
    ["Visitas coordinadas", par([`${rango("K")},"SÍ"`]), contar(vis), "Leads con al menos una visita agendada y no cancelada."],
    ["Operaciones concretadas", par([`${J},"VENDIDO"`, `${J},"FIRMADO ESCRIBANÍA"`]), contar(cerrada), "Estados VENDIDO y FIRMADO ESCRIBANÍA."],
  ];
  datos.forEach(([n, f, v, ayuda], i) => {
    const r = 8 + i;
    k.getCell(r, 1).value = n;
    k.getCell(r, 2).value = { formula: f[0], result: v[0] };
    k.getCell(r, 3).value = { formula: f[1], result: v[1] };
    k.getCell(r, 4).value = ayuda;
  });
  k.getCell("A12").value = "Costo por lead";
  k.getCell("B12").value = { formula: `IF(OR(B8=0,B5=""),"Sin datos",B5/B8)`, result: "Sin datos" };
  k.getCell("B12").numFmt = '"$" #,##0.00';
  k.getCell("C12").value = "No aplica";
  k.getCell("D12").value = "Inversión ÷ total de leads de la campaña.";
  k.getCell("A13").value = "Conversión de consultas a visitas";
  const conv = (n: [number, number], t: [number, number], i: 0 | 1) => (t[i] ? n[i] / t[i] : "Sin datos");
  k.getCell("B13").value = { formula: `IF(B8=0,"Sin datos",B10/B8)`, result: conv(datos[2][2], datos[0][2], 0) };
  k.getCell("C13").value = { formula: `IF(C8=0,"Sin datos",C10/C8)`, result: conv(datos[2][2], datos[0][2], 1) };
  k.getCell("B13").numFmt = k.getCell("C13").numFmt = "0.0%";
  k.getCell("D13").value = "Visitas coordinadas ÷ total de leads.";

  titulos(15, ["Estado comercial", "Campaña", "Todo el CRM"]);
  Object.entries(ESTADOS).forEach(([clave, nombre], i) => {
    const r = 16 + i;
    const v = contar((l) => l.estado === clave);
    k.getCell(r, 1).value = nombre;
    k.getCell(r, 2).value = { formula: `COUNTIFS(${camp},${J},A${r})`, result: v[0] };
    k.getCell(r, 3).value = { formula: `COUNTIFS(${J},A${r})`, result: v[1] };
  });
  for (const [desde, hasta] of [[8, 13], [16, 25]])
    for (let r = desde; r <= hasta; r++)
      for (let c = 1; c <= 4; c++) {
        const celda = k.getCell(r, c);
        if (c === 4 && desde === 16) continue;
        celda.border = { bottom: { style: "hair", color: { argb: DORADO } } };
        if (c === 2 || c === 3) celda.alignment = { horizontal: "right" };
        if (c === 4) celda.alignment = { indent: 2 };
        if (c === 4) celda.font = { size: 9, color: { argb: "FF666666" } };
      }

  for (const hoja of [h, k]) hoja.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };
  return wb;
}
