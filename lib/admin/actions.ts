"use server";

import { nombrePartido, normalizarCodigoPartido } from "@/lib/partidos";
import { enviarEtapaCrm } from "@/lib/meta-capi";
import { normalizarUrlVideo } from "@/lib/videos";
import { normalizarLinkMaps } from "@/lib/geo";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSupabaseAdminClient, getSupabasePublicClient, getSupabaseServerClient } from "@/lib/supabase/server";
import { normalizarTelefono } from "@/lib/leads";
import { guardarContactoDespues, oauthConfigurado, sincronizarContactos } from "@/lib/google-contactos";
import { reenviarMailVisita } from "@/lib/visitas-mail";
import { requireRole, AdminActionError } from "@/lib/admin/auth";
import { registrarActividad } from "@/lib/admin/activity";
import { cancelarEventoVisita, actualizarLugarEventoVisita } from "@/lib/google-calendar";
import { agendarFirmaEscribania, crearLinkFirma, soloDigitos } from "@/lib/firma-escribania";
import { bloqueReprogramarHtml } from "@/lib/visitas";
import {
  NOTA_RESERVA_LOTE_HTML,
  armarMailConfirmacionCuotaPagada,
  armarMailVisitaCancelada,
  sendEmail,
} from "@/lib/email";
import { NUMEROS_WHATSAPP_CONSULTAS } from "@/lib/whatsapp";
import { linkMisCuotas } from "@/lib/mis-cuotas";
import {
  ESTADOS_RESERVA_VIGENTE,
  honorariosAlFirmar,
  honorariosDeReserva,
  type DatosReserva,
} from "@/lib/docs-clientes/compartido";
import { sumarMeses } from "@/lib/fecha";
import { posicionEnBloque, type BloqueManzana } from "@/lib/masterplan";
import { detalleHonorarioCuota, registrarCobroFacturable } from "@/lib/arca/facturas";
import type { EstadoLead, EstadoLote, EstadoVisita, Rol } from "@/types/site";

type ActionResult = { ok: true; aviso?: string } | { ok: false; error: string };

function fail(err: unknown): ActionResult {
  if (err instanceof AdminActionError) return { ok: false, error: err.message };
  console.error(err);
  return { ok: false, error: "Ocurrió un error inesperado. Intentá nuevamente." };
}

function num(fd: FormData, key: string) {
  return Number(fd.get(key));
}

function str(fd: FormData, key: string) {
  return String(fd.get(key) ?? "").trim();
}

function optStr(fd: FormData, key: string) {
  const v = str(fd, key);
  return v.length > 0 ? v : null;
}

type AdminClient = NonNullable<Awaited<ReturnType<typeof getSupabaseAdminClient>>>;

/** Manzana y número de lote de un lote puntual, para dejarlos siempre visibles en el
 * registro de actividad (incluso después de que el lote se elimine). */
async function contextoLote(admin: AdminClient, loteId: string): Promise<Record<string, unknown>> {
  const { data } = await admin.from("lotes").select("manzana, numero").eq("id", loteId).maybeSingle();
  return data ? { manzana: data.manzana, lote: data.numero } : {};
}

/** Manzana y lote(s) de la operación de un lead, para dejarlos siempre visibles en el
 * registro de actividad (incluso después de que el lead se elimine). */
async function contextoLead(admin: AdminClient, leadId: string): Promise<Record<string, unknown>> {
  const { data } = await admin
    .from("leads")
    .select("manzana, lote_manual, lotes(numero), lead_lotes(lotes(numero))")
    .eq("id", leadId)
    .maybeSingle();
  if (!data) return {};

  const lotesOperacion = ((data.lead_lotes ?? []) as unknown as { lotes: { numero: string } | null }[])
    .map((ll) => ll.lotes?.numero)
    .filter((n): n is string => Boolean(n));
  const loteSingular = (data.lotes as unknown as { numero: string } | null)?.numero;
  const lotes = lotesOperacion.length > 0 ? lotesOperacion : loteSingular ? [loteSingular] : data.lote_manual ? [data.lote_manual as string] : [];

  return {
    ...(data.manzana ? { manzana: data.manzana } : {}),
    ...(lotes.length > 0 ? { lote: lotes.join(", ") } : {}),
  };
}

function slugify(texto: string) {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

// ── Auth ───────────────────────────────────────────────────────────────

export async function loginAction(_prevState: unknown, formData: FormData) {
  const ingreso = str(formData, "email").trim();
  const password = str(formData, "password");

  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return { ok: false as const, error: "Supabase no está configurado en este entorno." };
  }

  // Se puede entrar con el email o con un nombre de usuario (sin @).
  let email = ingreso;
  if (!ingreso.includes("@")) {
    const admin = await getSupabaseAdminClient();
    const { data } = admin
      ? await admin.from("perfiles").select("email").eq("usuario", ingreso.toLowerCase()).maybeSingle()
      : { data: null };
    if (!data?.email) return { ok: false as const, error: "Usuario o contraseña incorrectos." };
    email = data.email as string;
  }

  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { ok: false as const, error: "Usuario o contraseña incorrectos." };

  // Al ingresar se abre directo el CRM.
  redirect("/admin/crm");
}

export async function logoutAction() {
  const supabase = await getSupabaseServerClient();
  await supabase?.auth.signOut();
  redirect("/admin/login");
}

// ── Proyectos ──────────────────────────────────────────────────────────

export async function upsertProyectoAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;

    const id = str(formData, "id");
    const nombre = str(formData, "nombre");
    const payload = {
      nombre,
      slug: optStr(formData, "slug") ?? slugify(nombre),
      descripcion: str(formData, "descripcion"),
      ubicacion: str(formData, "ubicacion"),
      ubicacion_maps_url: normalizarLinkMaps(optStr(formData, "ubicacionMapsUrl")),
      meta_descripcion: optStr(formData, "metaDescripcion"),
      imagen_portada: optStr(formData, "imagenPortada"),
      whatsapp_numero: optStr(formData, "whatsappNumero"),
      destacado: formData.get("destacado") === "on",
      escribania_nombre: optStr(formData, "escribaniaNombre"),
      escribania_direccion: optStr(formData, "escribaniaDireccion"),
      escribania_maps_url: optStr(formData, "escribaniaMapsUrl"),
      escribania_instrucciones: optStr(formData, "escribaniaInstrucciones"),
      documentos_requeridos: str(formData, "documentosRequeridos")
        .split("\n")
        .map((d) => d.trim())
        .filter(Boolean),
    };

    if (id) {
      const { error } = await admin.from("proyectos").update(payload).eq("id", id);
      if (error) throw new Error(error.message);
      await registrarActividad(actor, "actualizar", "proyecto", id, payload);
    } else {
      const { data, error } = await admin.from("proyectos").insert(payload).select("id").single();
      if (error) throw new Error(error.message);
      await registrarActividad(actor, "crear", "proyecto", data.id, payload);
    }

    revalidatePath("/admin/proyectos");
    revalidatePath("/desarrollos");
    revalidatePath("/");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function mostrarPreciosProyectoAction(id: string, mostrar: boolean): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin.from("proyectos").update({ mostrar_precios: mostrar }).eq("id", id);
    if (error) {
      if (/mostrar_precios/.test(error.message))
        throw new AdminActionError("Falta actualizar la base: corré sql-precios-desarrollos.sql en Supabase → SQL Editor.");
      throw new Error(error.message);
    }
    await registrarActividad(actor, mostrar ? "mostrar precios" : "ocultar precios", "proyecto", id);
    revalidatePath("/admin/proyectos");
    revalidatePath("/desarrollos");
    revalidatePath("/");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function publicarProyectoAction(id: string, publicado: boolean): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin.from("proyectos").update({ publicado }).eq("id", id);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, publicado ? "publicar" : "despublicar", "proyecto", id);
    revalidatePath("/admin/proyectos");
    revalidatePath("/desarrollos");
    revalidatePath("/");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function eliminarProyectoAction(id: string): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador");
    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin.from("proyectos").delete().eq("id", id);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "eliminar", "proyecto", id);
    revalidatePath("/admin/proyectos");
    revalidatePath("/desarrollos");
    revalidatePath("/");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

// ── Lotes ──────────────────────────────────────────────────────────────

type ImportResult = { ok: true; creadosOActualizados: number; filasConError: number } | { ok: false; error: string };

function parseSuperficie(dimensiones: string): number | null {
  const match = dimensiones.match(/(\d+(?:[.,]\d+)?)\s*[xX]\s*(\d+(?:[.,]\d+)?)/);
  if (!match) return null;
  const a = Number(match[1].replace(",", "."));
  const b = Number(match[2].replace(",", "."));
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round(a * b);
}

export async function importarLotesExcelAction(_prev: ImportResult | null, formData: FormData): Promise<ImportResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;

    const proyectoId = str(formData, "proyectoId");
    const archivo = formData.get("archivo");
    if (!(archivo instanceof File) || archivo.size === 0) {
      return { ok: false, error: "Subí un archivo Excel (.xlsx) con el inventario." };
    }

    const ExcelJS = (await import("exceljs")).default;
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await archivo.arrayBuffer());
    const hoja = workbook.worksheets[0];
    if (!hoja) return { ok: false, error: "El archivo no tiene ninguna hoja." };

    const filas: {
      proyecto_id: string;
      manzana: string;
      numero: string;
      superficie_m2: number;
      dimensiones: string;
      precio_usd: number;
      nombre: string;
    }[] = [];
    let filasConError = 0;

    hoja.eachRow((row, numeroFila) => {
      if (numeroFila === 1) return; // encabezado

      const manzana = String(row.getCell(1).value ?? "").trim();
      const numero = String(row.getCell(2).value ?? "").trim();
      const precioUsd = Number(row.getCell(3).value);
      const dimensiones = String(row.getCell(4).value ?? "").trim();

      if (!manzana && !numero) return; // fila vacía

      const superficieM2 = dimensiones ? parseSuperficie(dimensiones) : null;

      if (!manzana || !numero || !dimensiones || !Number.isFinite(precioUsd) || precioUsd <= 0 || !superficieM2) {
        filasConError += 1;
        return;
      }

      filas.push({
        proyecto_id: proyectoId,
        manzana,
        numero,
        superficie_m2: superficieM2,
        dimensiones,
        precio_usd: precioUsd,
        nombre: `Lote ${superficieM2} m²`,
      });
    });

    if (filas.length > 0) {
      const { error } = await admin.from("lotes").upsert(filas, { onConflict: "proyecto_id,manzana,numero" });
      if (error) throw new Error(error.message);
      await registrarActividad(actor, "importar", "lote", proyectoId, { cantidad: filas.length });
    }

    revalidatePath("/admin/lotes");
    revalidatePath("/desarrollos/[slug]", "page");
    return { ok: true, creadosOActualizados: filas.length, filasConError };
  } catch (err) {
    return fail(err) as ImportResult;
  }
}

const ESTADOS_LOTE_VALIDOS = new Set(["disponible", "reservado", "vendido", "no_disponible"]);

export async function actualizarEstadosLotesAction(_prev: ImportResult | null, formData: FormData): Promise<ImportResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;

    const proyectoId = str(formData, "proyectoId");
    const archivo = formData.get("archivo");
    if (!(archivo instanceof File) || archivo.size === 0) {
      return {
        ok: false,
        error: "Subí un archivo Excel (.xlsx) con las columnas Manzana, Numero, Estado, PosX, PosY.",
      };
    }

    const ExcelJS = (await import("exceljs")).default;
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await archivo.arrayBuffer());
    const hoja = workbook.worksheets[0];
    if (!hoja) return { ok: false, error: "El archivo no tiene ninguna hoja." };

    const filas: { manzana: string; numero: string; estado: string; posX: number | null; posY: number | null }[] = [];
    let filasConError = 0;

    hoja.eachRow((row, numeroFila) => {
      if (numeroFila === 1) return; // encabezado

      const manzana = String(row.getCell(1).value ?? "").trim();
      const numero = String(row.getCell(2).value ?? "").trim();
      const estado = String(row.getCell(3).value ?? "")
        .trim()
        .toLowerCase();
      const posXRaw = row.getCell(4).value;
      const posYRaw = row.getCell(5).value;
      const posX = posXRaw === null || posXRaw === undefined || posXRaw === "" ? null : Number(posXRaw);
      const posY = posYRaw === null || posYRaw === undefined || posYRaw === "" ? null : Number(posYRaw);

      if (!manzana && !numero) return; // fila vacía

      if (!manzana || !numero || !ESTADOS_LOTE_VALIDOS.has(estado)) {
        filasConError += 1;
        return;
      }

      filas.push({
        manzana,
        numero,
        estado,
        posX: Number.isFinite(posX) ? posX : null,
        posY: Number.isFinite(posY) ? posY : null,
      });
    });

    let actualizados = 0;
    for (const fila of filas) {
      const payload: Record<string, unknown> = { estado: fila.estado };
      if (fila.posX !== null) payload.pos_x = fila.posX;
      if (fila.posY !== null) payload.pos_y = fila.posY;

      const { error, count } = await admin
        .from("lotes")
        .update(payload, { count: "exact" })
        .eq("proyecto_id", proyectoId)
        .eq("manzana", fila.manzana)
        .eq("numero", fila.numero);
      if (error) throw new Error(error.message);
      if (count) actualizados += count;
      else filasConError += 1;
    }

    await registrarActividad(actor, "actualizar-estados", "lote", proyectoId, { cantidad: actualizados });
    revalidatePath("/admin/lotes");
    revalidatePath("/desarrollos/[slug]", "page");
    return { ok: true, creadosOActualizados: actualizados, filasConError };
  } catch (err) {
    return fail(err) as ImportResult;
  }
}

// ── Importar leads de Meta Ads desde CSV ──────────────────────────────

type ImportLeadsResult =
  | { ok: true; creados: number; duplicados: number; filasConError: number }
  | { ok: false; error: string };

// Meta exporta el CSV de "Formularios de Clientes potenciales" en UTF-16 (con BOM) y separado por tabs,
// con columnas fijas (id, created_time, ad_id, ...) seguidas de las preguntas propias de cada formulario.
function decodificarCsvMeta(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const esUtf16Le = bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe;
  const esUtf16Be = bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff;
  if (esUtf16Le) return new TextDecoder("utf-16le").decode(buffer);
  if (esUtf16Be) return new TextDecoder("utf-16be").decode(buffer);
  return new TextDecoder("utf-8").decode(buffer);
}

function parseLineaCsv(linea: string): string[] {
  return linea.split("\t").map((celda) => {
    const limpia = celda.trim();
    if (limpia.startsWith('"') && limpia.endsWith('"')) {
      return limpia.slice(1, -1).replace(/""/g, '"').trim();
    }
    return limpia;
  });
}

function humanizarPregunta(header: string): string {
  return header
    .replace(/^¿?/, "")
    .replace(/\?$/, "")
    .replace(/_/g, " ")
    .trim();
}

export async function importarLeadsMetaCsvAction(
  _prev: ImportLeadsResult | null,
  formData: FormData
): Promise<ImportLeadsResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;

    const proyectoId = optStr(formData, "proyectoId");
    const archivo = formData.get("archivo");
    if (!(archivo instanceof File) || archivo.size === 0) {
      return { ok: false, error: "Subí el archivo CSV que exportaste desde Meta Ads (Administrador de anuncios)." };
    }

    const texto = decodificarCsvMeta(await archivo.arrayBuffer());
    const lineas = texto.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lineas.length < 2) {
      return { ok: false, error: "El archivo no tiene filas de leads." };
    }

    const encabezados = parseLineaCsv(lineas[0]).map((h) => h.toLowerCase());
    const idxId = encabezados.findIndex((h) => h === "id");
    const idxCreado = encabezados.findIndex((h) => h === "created_time");
    const idxEmail = encabezados.findIndex((h) => h === "email");
    const idxTelefono = encabezados.findIndex((h) => h.includes("phone"));
    const idxCiudad = encabezados.findIndex((h) => h === "city");
    const idxCampana = encabezados.findIndex((h) => h === "campaign_name");
    const idxFormulario = encabezados.findIndex((h) => h === "form_name");
    const idxPlataforma = encabezados.findIndex((h) => h === "platform");
    const idxNombre = encabezados.findIndex((h) => h.includes("nombre") || h === "full_name");
    const idxPreguntas = encabezados
      .map((h, i) => ({ h, i }))
      .filter(({ h, i }) => h.includes("?") && i !== idxNombre);

    if (idxId === -1 || idxEmail === -1 || idxTelefono === -1) {
      return {
        ok: false,
        error: "El CSV no tiene el formato esperado de Meta (faltan columnas id, email o phone_number).",
      };
    }

    type FilaLead = {
      external_id: string;
      creado_en: string | undefined;
      nombre: string;
      email: string;
      telefono: string;
      observaciones: string;
    };

    const filas: FilaLead[] = [];
    let filasConError = 0;

    for (const linea of lineas.slice(1)) {
      const celdas = parseLineaCsv(linea);
      const idRaw = celdas[idxId]?.trim();
      const email = celdas[idxEmail]?.trim() ?? "";
      const telefonoRaw = celdas[idxTelefono]?.trim() ?? "";
      const telefono = telefonoRaw.replace(/^p:/, "");
      const nombre = (idxNombre !== -1 ? celdas[idxNombre]?.trim() : "") || "Consulta de Meta Ads";

      if (!idRaw || (!email && !telefono)) {
        filasConError += 1;
        continue;
      }

      const externalId = idRaw.replace(/^l:/, "");
      const creadoRaw = idxCreado !== -1 ? celdas[idxCreado]?.trim() : undefined;
      const creadoEn = creadoRaw && !Number.isNaN(Date.parse(creadoRaw)) ? new Date(creadoRaw).toISOString() : undefined;

      const detalles: string[] = [];
      if (idxCampana !== -1 && celdas[idxCampana]) detalles.push(`Campaña: ${celdas[idxCampana]}`);
      if (idxFormulario !== -1 && celdas[idxFormulario]) detalles.push(`Formulario: ${celdas[idxFormulario]}`);
      if (idxPlataforma !== -1 && celdas[idxPlataforma]) detalles.push(`Plataforma: ${celdas[idxPlataforma]}`);
      if (idxCiudad !== -1 && celdas[idxCiudad]) detalles.push(`Ciudad: ${celdas[idxCiudad]}`);
      for (const { h, i } of idxPreguntas) {
        if (celdas[i]) detalles.push(`${humanizarPregunta(h)}: ${celdas[i].replace(/_/g, " ")}`);
      }

      filas.push({
        external_id: externalId,
        creado_en: creadoEn,
        nombre,
        email: email || "sin-email@matulotes.app",
        telefono: telefono || "-",
        observaciones: ["Lead importado desde CSV de Meta Ads (Facebook/Instagram).", ...detalles].join("\n"),
      });
    }

    if (filas.length === 0) {
      return { ok: false, error: "No se encontró ninguna fila válida para importar." };
    }

    const idsDelLote = filas.map((f) => f.external_id);
    const { data: existentes } = await admin.from("leads").select("external_id").in("external_id", idsDelLote);
    const idsExistentes = new Set((existentes ?? []).map((e) => e.external_id));

    const nuevas = filas.filter((f) => !idsExistentes.has(f.external_id));
    const duplicados = filas.length - nuevas.length;

    if (nuevas.length > 0) {
      const payload = nuevas.map((f) => ({
        tipo: "meta" as const,
        external_id: f.external_id,
        ...(f.creado_en ? { creado_en: f.creado_en } : {}),
        proyecto_id: proyectoId,
        nombre: f.nombre,
        email: f.email,
        telefono: f.telefono,
        estado: "nuevo" as const,
        observaciones: f.observaciones,
      }));
      const { data: creados, error } = await admin.from("leads").insert(payload).select("id");
      if (error) throw new Error(error.message);
      for (const c of creados ?? []) guardarContactoDespues(c.id as string);
      await registrarActividad(actor, "importar-csv", "lead", null, { cantidad: nuevas.length });
    }

    revalidatePath("/admin/crm");
    revalidatePath("/admin");
    return { ok: true, creados: nuevas.length, duplicados, filasConError };
  } catch (err) {
    return fail(err) as ImportLeadsResult;
  }
}

export type CalibracionPlano = {
  xMin: number;
  xMax: number;
  bandas: { yTop: number; yBottom: number }[]; // una por manzana, en el orden en que aparecen ordenadas
  celdaAnchoPct: number;
  celdaAltoPct: number;
};

/**
 * Recalcula pos_x/pos_y de todos los lotes de un proyecto asumiendo la grilla de
 * Ayres de Guernica: cada manzana tiene 102 lotes en 2 filas de 51 (fila de arriba
 * numerada 1→51 de izquierda a derecha, fila de abajo numerada 102→52 de izquierda
 * a derecha). Sirve para calibrar visualmente contra la imagen real del masterplan.
 */
export async function recalcularPosicionesLotesAction(
  proyectoId: string,
  calibracion: CalibracionPlano
): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;

    const { data: lotes, error: errLotes } = await admin
      .from("lotes")
      .select("id, manzana, numero")
      .eq("proyecto_id", proyectoId);
    if (errLotes) throw new Error(errLotes.message);
    if (!lotes || lotes.length === 0) return { ok: false, error: "Este proyecto no tiene lotes cargados." };

    const manzanasOrdenadas = Array.from(new Set(lotes.map((l) => l.manzana))).sort();
    const { xMin, xMax, bandas, celdaAnchoPct, celdaAltoPct } = calibracion;
    const colWidth = (xMax - xMin) / 51;

    const actualizaciones = lotes
      .map((lote) => {
        const bandaIdx = manzanasOrdenadas.indexOf(lote.manzana);
        const banda = bandas[bandaIdx];
        if (!banda) return null;

        const numero = Number(lote.numero);
        const esFilaSuperior = numero >= 1 && numero <= 51;
        const posicion = esFilaSuperior ? numero : 103 - numero;
        const posX = Math.round((xMin + (posicion - 0.5) * colWidth) * 10) / 10;
        const posY = esFilaSuperior ? banda.yTop : banda.yBottom;

        return { id: lote.id, pos_x: posX, pos_y: posY };
      })
      .filter((v): v is { id: string; pos_x: number; pos_y: number } => v !== null);

    for (const act of actualizaciones) {
      const { error } = await admin.from("lotes").update({ pos_x: act.pos_x, pos_y: act.pos_y }).eq("id", act.id);
      if (error) throw new Error(error.message);
    }

    const { error: errProyecto } = await admin
      .from("proyectos")
      .update({ celda_ancho_pct: celdaAnchoPct, celda_alto_pct: celdaAltoPct })
      .eq("id", proyectoId);
    if (errProyecto) throw new Error(errProyecto.message);

    await registrarActividad(actor, "calibrar-plano", "proyecto", proyectoId, { cantidad: actualizaciones.length });
    revalidatePath("/admin/lotes");
    revalidatePath("/desarrollos/[slug]", "page");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export type CalibracionBloques = {
  bloques: BloqueManzana[];
  celdaAnchoPct: number;
  celdaAltoPct: number;
};

export async function recalcularPosicionesBloquesAction(
  proyectoId: string,
  calibracion: CalibracionBloques
): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;

    const { data: lotes, error: errLotes } = await admin
      .from("lotes")
      .select("id, manzana, numero")
      .eq("proyecto_id", proyectoId);
    if (errLotes) throw new Error(errLotes.message);
    if (!lotes || lotes.length === 0) return { ok: false, error: "Este proyecto no tiene lotes cargados." };

    const { bloques, celdaAnchoPct, celdaAltoPct } = calibracion;
    const bloquesPorManzana = new Map(bloques.map((b) => [b.manzana, b]));

    const actualizaciones = lotes
      .map((lote) => {
        const bloque = bloquesPorManzana.get(lote.manzana);
        if (!bloque) return null;
        const pos = posicionEnBloque(bloque, lote.numero);
        if (!pos) return null;
        return { id: lote.id, pos_x: pos.posX, pos_y: pos.posY };
      })
      .filter((v): v is { id: string; pos_x: number; pos_y: number } => v !== null);

    for (const act of actualizaciones) {
      const { error } = await admin.from("lotes").update({ pos_x: act.pos_x, pos_y: act.pos_y }).eq("id", act.id);
      if (error) throw new Error(error.message);
    }

    const { error: errProyecto } = await admin
      .from("proyectos")
      .update({ celda_ancho_pct: celdaAnchoPct, celda_alto_pct: celdaAltoPct })
      .eq("id", proyectoId);
    if (errProyecto) throw new Error(errProyecto.message);

    await registrarActividad(actor, "calibrar-plano", "proyecto", proyectoId, { cantidad: actualizaciones.length });
    revalidatePath("/admin/lotes");
    revalidatePath("/desarrollos/[slug]", "page");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function upsertLoteAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;

    const id = str(formData, "id");
    const proyectoId = str(formData, "proyectoId");
    const payload = {
      proyecto_id: proyectoId,
      nombre: str(formData, "nombre"),
      manzana: str(formData, "manzana"),
      numero: str(formData, "numero"),
      superficie_m2: num(formData, "superficieM2"),
      dimensiones: str(formData, "dimensiones"),
      precio_usd: num(formData, "precioUsd"),
      estado: str(formData, "estado") as EstadoLote,
      destacado: formData.get("destacado") === "on",
      pos_x: formData.get("posX") ? num(formData, "posX") : null,
      pos_y: formData.get("posY") ? num(formData, "posY") : null,
      anticipo_financiado_usd: formData.get("anticipoFinanciadoUsd") ? num(formData, "anticipoFinanciadoUsd") : null,
      cuotas_financiado: formData.get("cuotasFinanciado") ? num(formData, "cuotasFinanciado") : null,
      valor_cuota_financiado_usd: formData.get("valorCuotaFinanciadoUsd")
        ? num(formData, "valorCuotaFinanciadoUsd")
        : null,
    };

    if (id) {
      const { error } = await admin.from("lotes").update(payload).eq("id", id);
      if (error) throw new Error(error.message);
      await registrarActividad(actor, "actualizar", "lote", id, payload);
    } else {
      const { data, error } = await admin.from("lotes").insert(payload).select("id").single();
      if (error) throw new Error(error.message);
      await registrarActividad(actor, "crear", "lote", data.id, payload);
    }

    revalidatePath("/admin/lotes");
    revalidatePath("/desarrollos/[slug]", "page");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/**
 * Actualiza precio (y opcionalmente el plan de financiación fijo) de TODOS los
 * lotes de un proyecto que compartan la misma medida (ej. "10 x 30"), en vez de
 * tener que editar lote por lote. De paso, normaliza el nombre para que todos
 * queden agrupados en una sola tarjeta comercial en el sitio público.
 */
export async function actualizarPrecioPorMedidaAction(
  proyectoId: string,
  dimensiones: string,
  precioUsd: string,
  anticipoUsd: string,
  cuotas: string,
  valorCuotaUsd: string
): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;

    const precio = Number(precioUsd);
    if (!dimensiones.trim() || !Number.isFinite(precio) || precio <= 0) {
      return { ok: false, error: "Falta la medida o el precio no es válido." };
    }
    const superficieM2 = parseSuperficie(dimensiones);

    const payload: Record<string, unknown> = { precio_usd: precio };
    if (superficieM2) payload.nombre = `Lote ${superficieM2} m²`;
    payload.anticipo_financiado_usd = anticipoUsd.trim() ? Number(anticipoUsd) : null;
    payload.cuotas_financiado = cuotas.trim() ? Number(cuotas) : null;
    payload.valor_cuota_financiado_usd = valorCuotaUsd.trim() ? Number(valorCuotaUsd) : null;

    const { error, count } = await admin
      .from("lotes")
      .update(payload, { count: "exact" })
      .eq("proyecto_id", proyectoId)
      .eq("dimensiones", dimensiones);
    if (error) throw new Error(error.message);

    await registrarActividad(actor, "actualizar-precio-medida", "lote", proyectoId, { dimensiones, ...payload, cantidad: count });
    revalidatePath("/admin/lotes");
    revalidatePath("/desarrollos/[slug]", "page");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function eliminarLoteAction(id: string): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const ctx = await contextoLote(admin, id);
    const { error } = await admin.from("lotes").delete().eq("id", id);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "eliminar", "lote", id, ctx);
    revalidatePath("/admin/lotes");
    revalidatePath("/desarrollos/[slug]", "page");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function eliminarLotesAction(ids: string[]): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin.from("lotes").delete().in("id", ids);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "eliminar-masivo", "lote", null, { cantidad: ids.length });
    revalidatePath("/admin/lotes");
    revalidatePath("/desarrollos/[slug]", "page");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function actualizarPreciosMasivoAction(
  ids: string[],
  modo: "fijo" | "porcentaje",
  valor: number
): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;

    if (modo === "fijo") {
      const { error } = await admin.from("lotes").update({ precio_usd: valor }).in("id", ids);
      if (error) throw new Error(error.message);
    } else {
      const { data, error: fetchError } = await admin.from("lotes").select("id, precio_usd").in("id", ids);
      if (fetchError) throw new Error(fetchError.message);

      const resultados = await Promise.all(
        (data ?? []).map((lote) => {
          const nuevoPrecio = Math.max(0, Math.round(Number(lote.precio_usd) * (1 + valor / 100)));
          return admin.from("lotes").update({ precio_usd: nuevoPrecio }).eq("id", lote.id);
        })
      );
      const conError = resultados.find((r) => r.error);
      if (conError?.error) throw new Error(conError.error.message);
    }

    await registrarActividad(actor, "actualizar-precio-masivo", "lote", null, { cantidad: ids.length, modo, valor });
    revalidatePath("/admin/lotes");
    revalidatePath("/desarrollos/[slug]", "page");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function actualizarEstadoLotesMasivoAction(ids: string[], estado: EstadoLote): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin.from("lotes").update({ estado }).in("id", ids);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "actualizar-estado-masivo", "lote", null, { cantidad: ids.length, estado });
    revalidatePath("/admin/lotes");
    revalidatePath("/desarrollos/[slug]", "page");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function actualizarEstadoLoteAction(id: string, estado: EstadoLote): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const ctx = await contextoLote(admin, id);
    const { error } = await admin.from("lotes").update({ estado }).eq("id", id);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "cambiar-estado", "lote", id, { ...ctx, estado });
    revalidatePath("/admin/lotes");
    revalidatePath("/desarrollos/[slug]", "page");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

// ── Financiación ───────────────────────────────────────────────────────

export async function upsertFinanciacionAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const proyectoId = str(formData, "proyectoId");

    // Todos los campos son opcionales: cada proyecto puede tener su plan fijo de
    // anticipo/cuotas por medida de lote en vez de esta calculadora por porcentaje.
    // Un campo vacío deja el valor existente sin tocar (o el default de la tabla
    // si el proyecto todavía no tenía fila).
    const payload: Record<string, unknown> = { proyecto_id: proyectoId };
    if (optStr(formData, "anticipoMinimoPct")) payload.anticipo_minimo_pct = num(formData, "anticipoMinimoPct");
    if (optStr(formData, "anticipoMaximoPct")) payload.anticipo_maximo_pct = num(formData, "anticipoMaximoPct");
    if (optStr(formData, "interesAnualPct")) payload.interes_anual_pct = num(formData, "interesAnualPct");
    const cuotasStr = optStr(formData, "cuotasOpciones");
    if (cuotasStr) {
      const cuotas = cuotasStr
        .split(",")
        .map((c) => Number(c.trim()))
        .filter((c) => !Number.isNaN(c) && c > 0);
      if (cuotas.length > 0) payload.cuotas_opciones = cuotas;
    }

    // Hasta 3 planes de financiación a monto fijo en USD. Una fila solo se guarda
    // si sus 3 campos (anticipo, cuotas, valor de cuota) están completos; si algún
    // campo queda vacío, esa fila se descarta en vez de guardarse a medias.
    const planesFijos: { anticipoUsd: number; cuotas: number; valorCuotaUsd: number }[] = [];
    for (let i = 1; i <= 3; i++) {
      const anticipoUsd = optStr(formData, `anticipoUsd${i}`);
      const cuotasPlan = optStr(formData, `cuotasPlan${i}`);
      const valorCuotaUsd = optStr(formData, `valorCuotaUsd${i}`);
      if (anticipoUsd && cuotasPlan && valorCuotaUsd) {
        planesFijos.push({
          anticipoUsd: Number(anticipoUsd),
          cuotas: Number(cuotasPlan),
          valorCuotaUsd: Number(valorCuotaUsd),
        });
      }
    }
    payload.planes_fijos = planesFijos;

    const { error } = await admin.from("financiacion_config").upsert(payload, { onConflict: "proyecto_id" });
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "actualizar", "financiacion", proyectoId);
    revalidatePath("/admin/contenido");
    revalidatePath("/desarrollos/[slug]", "page");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function upsertComboLotesAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const proyectoId = str(formData, "proyectoId");

    const { error } = await admin.from("combos_lotes").upsert(
      {
        proyecto_id: proyectoId,
        label_1_lote: str(formData, "label1Lote") || "1 lote",
        precio_1_lote_usd: formData.get("precio1LoteUsd") ? num(formData, "precio1LoteUsd") : null,
        label_2_lotes: str(formData, "label2Lotes") || "2 lotes juntos",
        precio_2_lotes_usd: formData.get("precio2LotesUsd") ? num(formData, "precio2LotesUsd") : null,
        label_3_lotes: str(formData, "label3Lotes") || "3 lotes juntos",
        precio_3_lotes_usd: formData.get("precio3LotesUsd") ? num(formData, "precio3LotesUsd") : null,
        beneficio_1: optStr(formData, "beneficio1"),
        beneficio_2: optStr(formData, "beneficio2"),
        beneficio_3: optStr(formData, "beneficio3"),
      },
      { onConflict: "proyecto_id" }
    );
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "actualizar", "combos-lotes", proyectoId);
    revalidatePath("/admin/lotes");
    revalidatePath("/desarrollos/[slug]", "page");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

// ── Promociones ────────────────────────────────────────────────────────

export async function upsertPromocionAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const id = str(formData, "id");
    const payload = {
      proyecto_id: str(formData, "proyectoId"),
      activa: formData.get("activa") === "on",
      titulo: str(formData, "titulo"),
      bajada: str(formData, "bajada"),
      fecha_fin: str(formData, "fechaFin"),
    };

    const { error } = id
      ? await admin.from("promociones").update(payload).eq("id", id)
      : await admin.from("promociones").insert(payload);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, id ? "actualizar" : "crear", "promocion", id || null, payload);

    revalidatePath("/admin/contenido");
    revalidatePath("/desarrollos/[slug]", "page");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function eliminarPromocionAction(id: string): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin.from("promociones").delete().eq("id", id);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "eliminar", "promocion", id);
    revalidatePath("/admin/contenido");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

// ── Textos globales del sitio ────────────────────────────────────────────

export async function upsertTextosAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin.from("site_textos").upsert({
      id: 1,
      hero_titulo: str(formData, "heroTitulo"),
      hero_subtitulo: str(formData, "heroSubtitulo"),
      whatsapp_numero: str(formData, "whatsappNumero"),
      whatsapp_mensaje_default: str(formData, "whatsappMensajeDefault"),
      telefono_oficina: str(formData, "telefonoOficina"),
      email: str(formData, "email"),
      instagram: str(formData, "instagram"),
      facebook: str(formData, "facebook"),
      youtube: str(formData, "youtube"),
    });
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "actualizar", "site_textos", "1");
    revalidatePath("/admin/contenido");
    revalidatePath("/");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

// ── Banners ────────────────────────────────────────────────────────────

export async function upsertBannerAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const id = str(formData, "id");
    const payload = {
      proyecto_id: optStr(formData, "proyectoId"),
      titulo: str(formData, "titulo"),
      imagen_url: str(formData, "imagenUrl"),
      link_url: optStr(formData, "linkUrl"),
      activo: formData.get("activo") === "on",
    };
    const { error } = id
      ? await admin.from("banners").update(payload).eq("id", id)
      : await admin.from("banners").insert(payload);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, id ? "actualizar" : "crear", "banner", id || null);
    revalidatePath("/admin/banners");
    revalidatePath("/");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function eliminarBannerAction(id: string): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin.from("banners").delete().eq("id", id);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "eliminar", "banner", id);
    revalidatePath("/admin/banners");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

// ── Galería ────────────────────────────────────────────────────────────

export async function addGaleriaItemAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const categoria = str(formData, "categoria");
    const urlIngresada = str(formData, "url");
    const payload = {
      proyecto_id: str(formData, "proyectoId"),
      categoria,
      url: categoria === "videos" ? await normalizarUrlVideo(urlIngresada) : urlIngresada,
      titulo: str(formData, "titulo"),
    };
    const { data, error } = await admin.from("galeria").insert(payload).select("id").single();
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "crear", "galeria", data.id);
    revalidatePath("/admin/galeria");
    revalidatePath("/desarrollos/[slug]", "page");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function addGaleriaItemsMasivoAction(
  items: { categoria: string; titulo: string; url: string }[],
  proyectoId: string
): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    if (items.length === 0) return { ok: true };

    const payload = items.map((item) => ({
      proyecto_id: proyectoId,
      categoria: item.categoria,
      titulo: item.titulo,
      url: item.url,
    }));
    const { error } = await admin.from("galeria").insert(payload);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "crear-masivo", "galeria", proyectoId, { cantidad: items.length });
    revalidatePath("/admin/galeria");
    revalidatePath("/desarrollos/[slug]", "page");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function actualizarGaleriaItemAction(id: string, titulo: string): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    if (!titulo.trim()) return { ok: false, error: "El título no puede quedar vacío." };
    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin.from("galeria").update({ titulo: titulo.trim() }).eq("id", id);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "actualizar", "galeria", id, { titulo: titulo.trim() });
    revalidatePath("/admin/galeria");
    revalidatePath("/desarrollos/[slug]", "page");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function deleteGaleriaItemAction(id: string): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin.from("galeria").delete().eq("id", id);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "eliminar", "galeria", id);
    revalidatePath("/admin/galeria");
    revalidatePath("/desarrollos/[slug]", "page");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

// ── Progreso de desarrollo ───────────────────────────────────────────────

export async function upsertProgresoAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const id = str(formData, "id");
    const payload = {
      proyecto_id: str(formData, "proyectoId"),
      etapa: str(formData, "etapa"),
      porcentaje: num(formData, "porcentaje"),
    };
    const { error } = id
      ? await admin.from("progreso_desarrollo").update(payload).eq("id", id)
      : await admin.from("progreso_desarrollo").insert(payload);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, id ? "actualizar" : "crear", "progreso", id || null);
    revalidatePath("/admin/lotes");
    revalidatePath("/desarrollos/[slug]", "page");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function eliminarProgresoAction(id: string): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin.from("progreso_desarrollo").delete().eq("id", id);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "eliminar", "progreso", id);
    revalidatePath("/admin/lotes");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

// ── Testimonios ────────────────────────────────────────────────────────

export async function upsertTestimonioAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const id = str(formData, "id");
    const payload = {
      proyecto_id: optStr(formData, "proyectoId"),
      nombre: str(formData, "nombre"),
      ubicacion: str(formData, "ubicacion"),
      foto: str(formData, "foto"),
      comentario: str(formData, "comentario"),
      estrellas: num(formData, "estrellas") || 5,
    };
    const { error } = id
      ? await admin.from("testimonios").update(payload).eq("id", id)
      : await admin.from("testimonios").insert(payload);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, id ? "actualizar" : "crear", "testimonio", id || null);
    revalidatePath("/admin/testimonios");
    revalidatePath("/");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function deleteTestimonioAction(id: string): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin.from("testimonios").delete().eq("id", id);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "eliminar", "testimonio", id);
    revalidatePath("/admin/testimonios");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

// ── FAQs ───────────────────────────────────────────────────────────────

export async function upsertFaqAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const id = str(formData, "id");
    const payload = {
      proyecto_id: optStr(formData, "proyectoId"),
      pregunta: str(formData, "pregunta"),
      respuesta: str(formData, "respuesta"),
    };
    const { error } = id
      ? await admin.from("faqs").update(payload).eq("id", id)
      : await admin.from("faqs").insert(payload);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, id ? "actualizar" : "crear", "faq", id || null);
    revalidatePath("/admin/faqs");
    revalidatePath("/");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function eliminarFaqAction(id: string): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin.from("faqs").delete().eq("id", id);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "eliminar", "faq", id);
    revalidatePath("/admin/faqs");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

// ── Novedades ──────────────────────────────────────────────────────────

export async function upsertNovedadAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const id = str(formData, "id");
    const payload = {
      proyecto_id: optStr(formData, "proyectoId"),
      titulo: str(formData, "titulo"),
      contenido: str(formData, "contenido"),
      publicado: formData.get("publicado") === "on",
    };
    const { error } = id
      ? await admin.from("novedades").update(payload).eq("id", id)
      : await admin.from("novedades").insert(payload);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, id ? "actualizar" : "crear", "novedad", id || null);
    revalidatePath("/admin/novedades");
    revalidatePath("/");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function deleteNovedadAction(id: string): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin.from("novedades").delete().eq("id", id);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "eliminar", "novedad", id);
    revalidatePath("/admin/novedades");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

// ── CRM: leads y visitas ─────────────────────────────────────────────────

async function verificarPropiedadLead(actorId: string, actorRol: Rol, leadId: string) {
  if (actorRol !== "vendedor") return;
  const admin = (await getSupabaseAdminClient())!;
  const { data } = await admin.from("leads").select("asignado_a").eq("id", leadId).maybeSingle();
  if (data?.asignado_a && data.asignado_a !== actorId) {
    throw new AdminActionError("No podés modificar un lead asignado a otro vendedor.");
  }
}

/** Valida los 3 datos de un plan de financiación cargado a mano en el panel. */
function validarPlanFinanciacion(anticipo: string, cuotas: string, valorCuota: string, moneda?: string, monedaAnticipo?: string) {
  const mon = moneda === "ARS" ? ("ARS" as const) : ("USD" as const);
  const monAnt = monedaAnticipo === "ARS" || monedaAnticipo === "USD" ? monedaAnticipo : mon;
  const plan = {
    anticipoUsd: Number(anticipo),
    cuotas: Number(cuotas),
    valorCuotaUsd: Number(valorCuota),
    ...(mon === "ARS" ? { moneda: mon } : {}),
    ...(monAnt !== mon ? { monedaAnticipo: monAnt } : {}),
  };
  const etiqueta = mon === "ARS" ? "$" : "USD";
  if (!anticipo.trim() || !Number.isFinite(plan.anticipoUsd) || plan.anticipoUsd < 0) {
    throw new AdminActionError(`Completá el anticipo (${monAnt === "ARS" ? "$" : "USD"}) del plan de financiación.`);
  }
  if (!Number.isInteger(plan.cuotas) || plan.cuotas <= 0) {
    throw new AdminActionError("La cantidad de cuotas tiene que ser un número entero mayor a 0.");
  }
  if (!Number.isFinite(plan.valorCuotaUsd) || plan.valorCuotaUsd <= 0) {
    throw new AdminActionError(`Completá el valor de cada cuota (${etiqueta}).`);
  }
  return plan;
}

export async function crearLeadManualAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor", "vendedor");
    const admin = (await getSupabaseAdminClient())!;

    const nombre = str(formData, "nombre");
    if (!nombre) throw new AdminActionError("El nombre es obligatorio.");

    const formaPago = str(formData, "formaPago") === "financiado" ? "financiado" : "contado";
    const planFinanciacion =
      formaPago === "financiado"
        ? validarPlanFinanciacion(
            str(formData, "anticipoUsd"),
            str(formData, "cuotas"),
            str(formData, "valorCuotaUsd"),
            str(formData, "monedaPlan"),
            str(formData, "monedaAnticipo")
          )
        : null;
    const importeSenaTxt = str(formData, "importeCobrado");
    const importeSena = importeSenaTxt ? Number(importeSenaTxt) : null;
    if (importeSena !== null && (!Number.isFinite(importeSena) || importeSena < 0)) {
      throw new AdminActionError("El importe de la seña no es válido.");
    }

    const loteId = optStr(formData, "loteId");
    let manzana: string | null = null;
    let numeroLote: string | null = null;
    if (loteId) {
      const { data: lote } = await admin.from("lotes").select("manzana, numero").eq("id", loteId).maybeSingle();
      manzana = lote?.manzana ?? null;
      numeroLote = lote?.numero ?? null;
    }

    // Interés: un desarrollo ("des:<id>") o una propiedad/campo ("prop:<id>").
    const interes = str(formData, "interes");
    const proyectoInteres = interes.startsWith("des:") ? interes.slice(4) : optStr(formData, "proyectoId");
    const propiedadInteres = interes.startsWith("prop:") ? interes.slice(5) : null;

    const payload = {
      tipo: "manual" as const,
      proyecto_id: proyectoInteres || null,
      ...(propiedadInteres ? { propiedad_id: propiedadInteres } : {}),
      lote_id: loteId,
      manzana,
      nombre,
      apellido: optStr(formData, "apellido"),
      dni: optStr(formData, "dni"),
      email: optStr(formData, "email") ?? "",
      telefono: optStr(formData, "telefono") ?? "",
      observaciones: optStr(formData, "observaciones") ?? "",
      estado: "nuevo" as const,
      asignado_a: actor.rol === "vendedor" ? actor.id : optStr(formData, "asignadoA"),
      forma_pago: formaPago,
      plan_financiacion: planFinanciacion,
      importe_cobrado: importeSena,
      medio_pago_sena: optStr(formData, "medioPagoSena"),
      numero_transaccion: optStr(formData, "numeroTransaccion"),
    };

    const { data, error } = await admin.from("leads").insert(payload).select("id").single();
    if (error) {
      console.error("crearLeadManualAction", error);
      if (error.code === "23505") {
        throw new AdminActionError("Ese lote ya está reservado o vendido a otro cliente. Elegí otro lote o dejalo sin lote.");
      }
      throw new AdminActionError(`No se pudo guardar el cliente: ${error.message}`);
    }

    guardarContactoDespues(data.id as string);
    await registrarActividad(actor, "crear", "lead", data.id, {
      origen: "manual",
      ...(manzana ? { manzana } : {}),
      ...(numeroLote ? { lote: numeroLote } : {}),
    });
    revalidatePath("/admin/crm");
    revalidatePath("/admin/consultas");
    revalidatePath("/admin/cobranzas");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/** Cambia la forma de pago de un lead ya cargado (contado / financiado + plan).
 * Antes solo se podía definir desde la reserva web, así que un cliente cargado o
 * cerrado a mano nunca podía pasar a financiado ni aparecer en Cobranzas. */
export async function actualizarFormaPagoLeadAction(
  id: string,
  formaPago: "contado" | "financiado",
  anticipoUsd: string,
  cuotas: string,
  valorCuotaUsd: string,
  moneda?: string,
  monedaAnticipo?: string
): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor", "vendedor");
    await verificarPropiedadLead(actor.id, actor.rol, id);
    const admin = (await getSupabaseAdminClient())!;

    const { count } = await admin.from("cuotas").select("id", { count: "exact", head: true }).eq("lead_id", id);
    if ((count ?? 0) > 0) {
      throw new AdminActionError("Este cliente ya tiene cuotas generadas: no se puede cambiar el plan desde acá.");
    }

    const plan = formaPago === "financiado" ? validarPlanFinanciacion(anticipoUsd, cuotas, valorCuotaUsd, moneda, monedaAnticipo) : null;
    const { error } = await admin
      .from("leads")
      .update({ forma_pago: formaPago, plan_financiacion: plan, actualizado_en: new Date().toISOString() })
      .eq("id", id);
    if (error) throw new Error(error.message);

    await registrarActividad(actor, "actualizar", "lead", id, {
      ...(await contextoLead(admin, id)),
      formaPago,
      ...(plan ? { planFinanciacion: `${plan.anticipoUsd} ${plan.monedaAnticipo ?? plan.moneda ?? "USD"} + ${plan.cuotas} x ${plan.valorCuotaUsd} ${plan.moneda ?? "USD"}` } : {}),
    });
    revalidatePath("/admin/crm");
    revalidatePath("/admin/cobranzas");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function actualizarEstadoLeadAction(id: string, estado: EstadoLead): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor", "vendedor");
    await verificarPropiedadLead(actor.id, actor.rol, id);
    const admin = (await getSupabaseAdminClient())!;

    const { data: lead, error: errLead } = await admin
      .from("leads")
      .select("lote_id, lead_lotes(lote_id), estado, external_id, email, telefono, nombre, apellido, honorarios_usd, honorarios_ars")
      .eq("id", id)
      .maybeSingle();
    if (errLead) throw new Error(errLead.message);

    // Al firmar, los honorarios de la seña/reserva pasan a la ficha (si no hay otros cargados).
    let honorarios: ReturnType<typeof honorariosAlFirmar> = null;
    if (lead && lead.estado !== estado && (estado === "firmado_escribania" || estado === "vendido")) {
      const { data: reserva } = await admin
        .from("doc_emitidos")
        .select("numero, datos")
        .eq("tipo", "reserva")
        .eq("lead_id", id)
        .in("estado", ESTADOS_RESERVA_VIGENTE)
        .order("emitido_en", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (reserva)
        honorarios = honorariosAlFirmar(
          estado,
          lead.honorarios_usd as number | null,
          lead.honorarios_ars as number | null,
          honorariosDeReserva(reserva.numero as string, reserva.datos as DatosReserva)
        );
    }

    const { error } = await admin
      .from("leads")
      .update({
        estado,
        actualizado_en: new Date().toISOString(),
        ...(honorarios ? { honorarios_usd: honorarios.usd, honorarios_ars: honorarios.ars } : {}),
      })
      .eq("id", id);
    if (error) {
      if (error.code === "23505") {
        throw new AdminActionError(
          "Ese lote ya está reservado, vendido o en trámite de escribanía con otro cliente. Revisá el otro lead que tiene el mismo lote asignado antes de continuar."
        );
      }
      throw new Error(error.message);
    }

    const loteIdsDelLead = Array.from(
      new Set([
        ...((lead?.lead_lotes ?? []) as unknown as { lote_id: string }[]).map((ll) => ll.lote_id),
        ...(lead?.lote_id ? [lead.lote_id] : []),
      ])
    );

    if (loteIdsDelLead.length > 0) {
      if (estado === "reservado") {
        await admin.from("lotes").update({ estado: "reservado" }).in("id", loteIdsDelLead);
      } else if (estado === "vendido") {
        await admin.from("lotes").update({ estado: "vendido" }).in("id", loteIdsDelLead);
      } else if (estado === "descartado") {
        await admin.from("lotes").update({ estado: "disponible" }).in("id", loteIdsDelLead).eq("estado", "reservado");
      }
    }

    // Integración CRM → Meta: avisa el cambio de etapa (no frena si falla).
    if (lead && lead.estado !== estado) {
      await enviarEtapaCrm({
        estado,
        metaLeadId: lead.external_id as string | null,
        email: lead.email as string | null,
        telefono: lead.telefono as string | null,
        nombre: lead.nombre as string | null,
        apellido: lead.apellido as string | null,
      });
    }

    const ctxLead = await contextoLead(admin, id);
    await registrarActividad(actor, "cambiar-estado", "lead", id, {
      ...ctxLead,
      estado,
      ...(honorarios ? { honorariosUsd: honorarios.usd, honorariosArs: honorarios.ars } : {}),
    });
    revalidatePath("/admin/crm");
    revalidatePath("/admin/consultas");
    revalidatePath("/admin/lotes");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/** Estados del lead a partir de los cuales el lote asociado ya no está libre. */
const ESTADOS_LEAD_LOTE_RESERVADO: EstadoLead[] = [
  "reservado",
  "pago_confirmado",
  "pendiente_firma_escribania",
  "firmado_escribania",
];

/**
 * Ata (o cambia) el lote puntual de un lead que se cargó sin elegirlo al crearlo
 * (ej. un lead manual donde la manzana/lote se anotó como texto libre). Además de
 * guardar el vínculo, sincroniza el estado del lote con el estado actual del lead
 * (si el lead ya está en "Reservado" o más adelante, el lote pasa a reservado/vendido),
 * para que no quede figurando como disponible en el listado público.
 */
export async function asignarLoteLeadAction(leadId: string, loteId: string | null): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;

    const { data: lead, error: errLead } = await admin
      .from("leads")
      .select("lote_id, estado, proyecto_id")
      .eq("id", leadId)
      .maybeSingle();
    if (errLead) throw new Error(errLead.message);
    const loteAnteriorId = lead?.lote_id ?? null;

    let manzana: string | null = null;
    let proyectoDelLote: string | null = null;
    if (loteId) {
      const { data: lote } = await admin.from("lotes").select("manzana, proyecto_id").eq("id", loteId).maybeSingle();
      manzana = lote?.manzana ?? null;
      proyectoDelLote = lote?.proyecto_id ?? null;
    }

    // Si el cliente vino por una propiedad (sin desarrollo cargado), al asignarle
    // un lote se le completa también el barrio, para Cobranzas y reportes.
    const cambios: Record<string, unknown> = { lote_id: loteId, manzana, actualizado_en: new Date().toISOString() };
    if (proyectoDelLote && !lead?.proyecto_id) cambios.proyecto_id = proyectoDelLote;
    // El lote de la lista reemplaza al proyecto y lote escritos a mano.
    if (loteId) Object.assign(cambios, { proyecto_manual: null, lote_manual: null });

    const { error } = await admin.from("leads").update(cambios).eq("id", leadId);
    if (error) {
      if (error.code === "23505") throw new AdminActionError("Ese lote ya está asignado a otro cliente.");
      throw new Error(error.message);
    }

    if (loteAnteriorId && loteAnteriorId !== loteId) {
      await admin.from("lotes").update({ estado: "disponible" }).eq("id", loteAnteriorId).eq("estado", "reservado");
    }

    if (loteId && lead) {
      const estadoLead = lead.estado as EstadoLead;
      const estadoLote = estadoLead === "vendido" ? "vendido" : ESTADOS_LEAD_LOTE_RESERVADO.includes(estadoLead) ? "reservado" : null;
      if (estadoLote) await admin.from("lotes").update({ estado: estadoLote }).eq("id", loteId);
    }

    await registrarActividad(actor, "asignar-lote", "lead", leadId, await contextoLead(admin, leadId));
    revalidatePath("/admin/crm");
    revalidatePath("/admin/lotes");
    revalidatePath("/desarrollos/[slug]", "page");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/**
 * Proyecto, barrio, manzana y lote escritos a mano, para clientes de un desarrollo que no
 * está cargado en la web. Quedan solo en la ficha: no crean desarrollos ni lotes públicos.
 */
export async function guardarOperacionManualLeadAction(
  leadId: string,
  datos: { proyecto: string; barrio: string; manzana: string; lote: string }
): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const { data: lead, error: errLead } = await admin.from("leads").select("lote_id, lead_lotes(lote_id)").eq("id", leadId).maybeSingle();
    if (errLead) throw new Error(errLead.message);
    if (!lead) throw new AdminActionError("No se encontró el cliente.");
    // Un lote de la lista está reservado para este cliente: no se pisa sin que lo saquen antes.
    if (lead.lote_id || (lead.lead_lotes ?? []).length)
      throw new AdminActionError('Este cliente ya tiene un lote de la lista. Elegí primero "Sin lote puntual asignado" y después cargá los datos a mano.');

    const limpio = (v: string, max: number) => v.trim().slice(0, max) || null;
    const proyecto = limpio(datos.proyecto, 120);
    const { error } = await admin
      .from("leads")
      .update({
        ...(proyecto ? { proyecto_id: null } : {}),
        proyecto_manual: proyecto,
        barrio: limpio(datos.barrio, 120),
        manzana: limpio(datos.manzana, 40),
        lote_manual: limpio(datos.lote, 40),
        actualizado_en: new Date().toISOString(),
      })
      .eq("id", leadId);
    if (error) throw new Error(error.message);

    await registrarActividad(actor, "asignar-lote", "lead", leadId, { ...(await contextoLead(admin, leadId)), ...(proyecto ? { proyecto } : {}), aMano: true });
    revalidatePath("/admin/crm");
    revalidatePath("/admin/consultas");
    revalidatePath("/admin/cobranzas");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/** Lo más repetido de una lista (para tomar medidas/precio "típicos" de una manzana o barrio). */
function masRepetido<T>(valores: T[]): T | undefined {
  const cuenta = new Map<T, number>();
  for (const v of valores) cuenta.set(v, (cuenta.get(v) ?? 0) + 1);
  let mejor: T | undefined;
  let max = 0;
  for (const [v, n] of cuenta) if (n > max) [mejor, max] = [v, n];
  return mejor;
}

/**
 * Crea un lote que todavía no estaba cargado en el barrio (a veces se suman
 * lotes nuevos) y se lo asigna al lead. Superficie, medidas y precio se toman
 * de los lotes de la misma manzana (o del barrio); después se corrigen en
 * Lotes y precios si hace falta.
 */
export async function crearLoteParaLeadAction(
  leadId: string,
  proyectoId: string,
  manzana: string,
  numero: string
): Promise<
  | { ok: true; lote: { id: string; proyectoId: string; manzana: string; numero: string; nombre: string; superficieM2: number; dimensiones: string; precioUsd: number } }
  | { ok: false; error: string }
> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const mz = manzana.trim();
    const nro = numero.trim();
    if (!mz || !nro) throw new AdminActionError("Completá manzana y lote.");
    const admin = (await getSupabaseAdminClient())!;

    const { data: existentes, error: errLotes } = await admin
      .from("lotes")
      .select("id, manzana, numero, superficie_m2, dimensiones, precio_usd")
      .eq("proyecto_id", proyectoId)
      .limit(1000);
    if (errLotes) throw new Error(errLotes.message);

    const ya = (existentes ?? []).find((l) => l.manzana === mz && l.numero === nro);
    let creado = ya ?? null;
    if (!creado) {
      const mismaManzana = (existentes ?? []).filter((l) => l.manzana === mz);
      const base = mismaManzana.length ? mismaManzana : existentes ?? [];
      const superficie = Number(masRepetido(base.map((l) => Number(l.superficie_m2))) ?? 0);
      const dimensiones = masRepetido(base.map((l) => l.dimensiones as string)) ?? "A definir";
      const precio = Number(masRepetido(base.map((l) => Number(l.precio_usd)).filter((n) => n > 0)) ?? 0);

      const { data, error } = await admin
        .from("lotes")
        .insert({
          proyecto_id: proyectoId,
          nombre: `Lote ${mz}-${nro}`,
          manzana: mz,
          numero: nro,
          superficie_m2: superficie,
          dimensiones,
          precio_usd: precio,
          estado: "disponible",
        })
        .select("id, manzana, numero, superficie_m2, dimensiones, precio_usd")
        .single();
      if (error) throw new Error(error.code === "23505" ? "Ese lote ya existe en el barrio." : error.message);
      creado = data;
      await registrarActividad(actor, "crear", "lote", data.id, { manzana: mz, lote: nro, desdeCrm: true });
    }

    const asignado = await asignarLoteLeadAction(leadId, creado.id);
    if (!asignado.ok) return asignado;
    revalidatePath("/admin/lotes");

    return {
      ok: true,
      lote: {
        id: creado.id,
        proyectoId,
        manzana: creado.manzana,
        numero: creado.numero,
        nombre: `Lote ${creado.manzana}-${creado.numero}`,
        superficieM2: Number(creado.superficie_m2),
        dimensiones: creado.dimensiones,
        precioUsd: Number(creado.precio_usd),
      },
    };
  } catch (err) {
    return fail(err) as { ok: false; error: string };
  }
}

export async function actualizarObservacionesLeadAction(id: string, observaciones: string): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor", "vendedor");
    await verificarPropiedadLead(actor.id, actor.rol, id);
    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin
      .from("leads")
      .update({ observaciones, actualizado_en: new Date().toISOString() })
      .eq("id", id);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "anotar", "lead", id, await contextoLead(admin, id));
    revalidatePath("/admin/crm");
    revalidatePath("/admin/consultas");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function actualizarFechaNacimientoLeadAction(id: string, fecha: string | null): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor", "vendedor");
    await verificarPropiedadLead(actor.id, actor.rol, id);
    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin
      .from("leads")
      .update({ fecha_nacimiento: fecha, actualizado_en: new Date().toISOString() })
      .eq("id", id);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "actualizar", "lead", id, { ...(await contextoLead(admin, id)), fechaNacimiento: fecha });
    revalidatePath("/admin/crm");
    revalidatePath("/admin/consultas");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function actualizarDatosContactoLeadAction(
  id: string,
  datos: { nombre: string; apellido: string; dni: string; email: string; telefono: string }
): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor", "vendedor");
    await verificarPropiedadLead(actor.id, actor.rol, id);

    const nombre = datos.nombre.trim();
    const email = datos.email.trim();
    const telefono = datos.telefono.trim();
    if (!nombre) return { ok: false, error: "El nombre no puede quedar vacío." };
    // Email y teléfono pueden quedar vacíos (hay clientes que llegan sin uno de
    // los dos); si se carga un email, tiene que tener formato válido.
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      return { ok: false, error: `El email "${email}" no es válido. Revisalo o dejalo vacío.` };

    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin
      .from("leads")
      .update({
        nombre,
        apellido: datos.apellido.trim() || null,
        dni: datos.dni.trim() || null,
        email,
        telefono,
        actualizado_en: new Date().toISOString(),
      })
      .eq("id", id);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "actualizar", "lead", id, { ...(await contextoLead(admin, id)), datosContacto: true });
    revalidatePath("/admin/crm");
    revalidatePath("/admin/consultas");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/** Barrio, municipio (código de ARBA) y número de partida inmobiliaria del inmueble de la ficha. */
export async function actualizarPartidaLeadAction(id: string, codigo: string, partida: string, barrio: string): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor", "vendedor");
    await verificarPropiedadLead(actor.id, actor.rol, id);
    const partidoCodigo = normalizarCodigoPartido(codigo);
    if (partidoCodigo && !nombrePartido(partidoCodigo))
      return { ok: false, error: `El código de municipio "${codigo}" no existe.` };

    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin
      .from("leads")
      .update({
        partido_codigo: partidoCodigo || null,
        partida: partida.trim().slice(0, 40) || null,
        barrio: barrio.trim().slice(0, 120) || null,
        actualizado_en: new Date().toISOString(),
      })
      .eq("id", id);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "actualizar", "lead", id, { ...(await contextoLead(admin, id)), partida: true });
    revalidatePath("/admin/crm");
    revalidatePath("/admin/consultas");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function actualizarPagoLeadAction(
  id: string,
  numeroTransaccion: string,
  importeCobrado: string,
  medioPago?: string
): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor", "vendedor");
    await verificarPropiedadLead(actor.id, actor.rol, id);
    const admin = (await getSupabaseAdminClient())!;
    const importe = importeCobrado.trim() ? Number(importeCobrado) : null;
    const { error } = await admin
      .from("leads")
      .update({
        numero_transaccion: numeroTransaccion.trim() || null,
        importe_cobrado: importe,
        medio_pago_sena: medioPago || null,
        actualizado_en: new Date().toISOString(),
      })
      .eq("id", id);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "actualizar", "lead", id, {
      ...(await contextoLead(admin, id)),
      numeroTransaccion,
      importeCobrado: importe,
      medioPago,
    });
    revalidatePath("/admin/crm");
    revalidatePath("/admin/consultas");
    revalidatePath("/admin/cobranzas");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function actualizarComisionHonorariosLeadAction(
  id: string,
  comisionUsd: string,
  honorariosUsd: string,
  honorariosArs: string,
  gastosArs: string
): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    await verificarPropiedadLead(actor.id, actor.rol, id);
    const admin = (await getSupabaseAdminClient())!;
    const comision = comisionUsd.trim() ? Number(comisionUsd) : null;
    const honorariosU = honorariosUsd.trim() ? Number(honorariosUsd) : null;
    const honorariosA = honorariosArs.trim() ? Number(honorariosArs) : null;
    const gastosA = gastosArs.trim() ? Number(gastosArs) : null;
    const { error } = await admin
      .from("leads")
      .update({
        comision_usd: comision,
        honorarios_usd: honorariosU,
        honorarios_ars: honorariosA,
        gastos_ars: gastosA,
        actualizado_en: new Date().toISOString(),
      })
      .eq("id", id);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "actualizar", "lead", id, {
      ...(await contextoLead(admin, id)),
      comisionUsd: comision,
      honorariosUsd: honorariosU,
      honorariosArs: honorariosA,
      gastosArs: gastosA,
    });
    revalidatePath("/admin/crm");
    revalidatePath("/admin/facturacion");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function actualizarFirmaEscribaniaLeadAction(
  id: string,
  fecha: string,
  horario: string
): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor", "vendedor");
    await verificarPropiedadLead(actor.id, actor.rol, id);
    const admin = (await getSupabaseAdminClient())!;
    const r = await agendarFirmaEscribania(admin, id, fecha, horario);
    await registrarActividad(actor, "actualizar", "lead", id, {
      ...(r.manzana ? { manzana: r.manzana } : {}),
      ...(r.numerosLote.length > 0 ? { lote: r.numerosLote.join(", ") } : {}),
      fechaFirmaEscribania: fecha,
      horarioFirmaEscribania: horario,
    });
    revalidatePath("/admin/crm");
    revalidatePath("/admin/consultas");
    return { ok: true, aviso: r.aviso };
  } catch (err) {
    return fail(err);
  }
}

/** Genera el link para que el cliente elija día y horario de firma (valida con su DNI). */
export async function generarLinkFirmaAction(
  id: string,
  opciones: { fecha: string; horario: string }[]
): Promise<{ ok: true; url: string; vence: string } | { ok: false; error: string }> {
  try {
    const actor = await requireRole("administrador", "supervisor", "vendedor");
    await verificarPropiedadLead(actor.id, actor.rol, id);
    const admin = (await getSupabaseAdminClient())!;
    const { data: lead } = await admin.from("leads").select("dni").eq("id", id).maybeSingle();
    if (!lead) throw new AdminActionError("No se encontró el cliente.");
    if (soloDigitos(lead.dni as string | null).length < 6) {
      throw new AdminActionError("Cargá primero el DNI del cliente en la ficha: el cliente lo usa para validar el link.");
    }
    const r = await crearLinkFirma(admin, id, opciones);
    await registrarActividad(actor, "actualizar", "lead", id, { linkFirmaEscribania: "generado", opciones: opciones.length });
    revalidatePath("/admin/crm");
    return { ok: true, ...r };
  } catch (err) {
    const f = fail(err);
    return { ok: false, error: f.ok ? "Error" : f.error };
  }
}

export async function actualizarDocumentosLeadAction(id: string, documentos: string[]): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor", "vendedor");
    await verificarPropiedadLead(actor.id, actor.rol, id);
    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin
      .from("leads")
      .update({ documentos_entregados: documentos, actualizado_en: new Date().toISOString() })
      .eq("id", id);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "actualizar", "lead", id, {
      ...(await contextoLead(admin, id)),
      documentosEntregados: documentos,
    });
    revalidatePath("/admin/crm");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

// ── Cuotario ───────────────────────────────────────────────────────────

/** Genera las cuotas de un cliente financiado, a partir de la fecha de la primera
 * cuota pactada con el cliente (no se generan solas al reservar). No hace nada si
 * el lead ya tiene cuotas generadas, para no duplicarlas. */
export async function generarCuotasLeadAction(leadId: string, fechaPrimeraCuota: string): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;

    const { data: lead, error: leadError } = await admin
      .from("leads")
      .select("forma_pago, plan_financiacion")
      .eq("id", leadId)
      .maybeSingle();
    if (leadError) throw new Error(leadError.message);
    if (!lead || lead.forma_pago !== "financiado" || !lead.plan_financiacion) {
      return { ok: false, error: "Este cliente no tiene un plan de financiación elegido." };
    }

    const { count } = await admin.from("cuotas").select("id", { count: "exact", head: true }).eq("lead_id", leadId);
    if (count && count > 0) {
      return { ok: false, error: "Ya se generaron las cuotas de este cliente." };
    }

    const plan = lead.plan_financiacion as { anticipoUsd: number; cuotas: number; valorCuotaUsd: number };
    const filas = Array.from({ length: plan.cuotas }, (_, i) => ({
      lead_id: leadId,
      numero: i + 1,
      monto_usd: plan.valorCuotaUsd,
      vencimiento: sumarMeses(fechaPrimeraCuota, i),
    }));

    const { error } = await admin.from("cuotas").insert(filas);
    if (error) throw new Error(error.message);

    await registrarActividad(actor, "actualizar", "lead", leadId, {
      ...(await contextoLead(admin, leadId)),
      cuotasGeneradas: plan.cuotas,
      primeraCuota: fechaPrimeraCuota,
    });
    revalidatePath("/admin/crm");
    revalidatePath("/admin/cobranzas");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function marcarCuotaPagadaAction(
  cuotaId: string,
  montoPagadoUsd: string,
  fechaPago: string,
  medioPago?: string,
  /** Solo para cuotas en dólares pagadas en pesos. */
  pagoEnPesos?: { montoArs: string; cotizacion: string }
): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;

    const { data: cuota, error: cuotaError } = await admin
      .from("cuotas")
      .select("lead_id, numero, monto_usd")
      .eq("id", cuotaId)
      .maybeSingle();
    if (cuotaError) throw new Error(cuotaError.message);
    if (!cuota) return { ok: false, error: "La cuota no existe." };

    // Acepta "500.000", "500000", "1.234,50" y "300.5".
    const leer = (t: string) => {
      let v = t.trim().replace(/[$\s]/g, "");
      if (v.includes(",")) v = v.replace(/\./g, "").replace(",", ".");
      else if (/^\d{1,3}(\.\d{3})+$/.test(v)) v = v.replace(/\./g, "");
      return Number(v);
    };
    let montoPagado = montoPagadoUsd.trim() ? leer(montoPagadoUsd) : Number(cuota.monto_usd);
    let extraPesos: { monto_pagado_ars: number; cotizacion: number } | null = null;
    if (pagoEnPesos && (pagoEnPesos.montoArs.trim() || pagoEnPesos.cotizacion.trim())) {
      const ars = leer(pagoEnPesos.montoArs);
      const cot = leer(pagoEnPesos.cotizacion);
      if (!Number.isFinite(ars) || ars <= 0 || !Number.isFinite(cot) || cot <= 0) {
        throw new AdminActionError("Completá los pesos recibidos y el tipo de cambio.");
      }
      extraPesos = { monto_pagado_ars: ars, cotizacion: cot };
      montoPagado = Math.round((ars / cot) * 100) / 100;
    }
    if (!Number.isFinite(montoPagado) || montoPagado < 0) throw new AdminActionError("El monto pagado no es válido.");

    const { error } = await admin
      .from("cuotas")
      .update({
        pagada: true,
        pagado_en: new Date(`${fechaPago}T12:00:00`).toISOString(),
        monto_pagado_usd: montoPagado,
        medio_pago: medioPago || null,
        ...(extraPesos ?? {}),
      })
      .eq("id", cuotaId);
    if (error) {
      if (/monto_pagado_ars|cotizacion/.test(error.message)) {
        throw new AdminActionError("Falta crear las columnas: corré sql-cuotas-pesos.sql en Supabase → SQL Editor.");
      }
      throw new Error(error.message);
    }

    await registrarActividad(actor, "actualizar", "lead", cuota.lead_id, {
      ...(await contextoLead(admin, cuota.lead_id)),
      cuotaPagada: cuota.numero,
      medioPago,
    });
    revalidatePath("/admin/cobranzas");
    revalidatePath("/admin/crm");

    // Facturación ARCA: si el cliente tiene honorario fijo de gestión de cobranza, se factura SOLO el honorario
    // (la cuota es de la desarrolladora y no se factura).
    try {
      const { data: lh } = await admin
        .from("leads")
        .select("nombre, apellido, dni, email, telefono, manzana, proyecto_manual, honorario_cobranza, honorario_cobranza_moneda, facturar_honorario, plan_financiacion, proyectos(nombre)")
        .eq("id", cuota.lead_id)
        .maybeSingle();
      const honorario = Number(lh?.honorario_cobranza) || 0;
      if (lh && honorario > 0 && lh.facturar_honorario !== false) {
        const plan = lh.plan_financiacion as { cuotas?: number; moneda?: string } | null;
        const proyecto = (lh.proyectos as unknown as { nombre: string } | null)?.nombre ?? lh.proyecto_manual ?? "";
        await registrarCobroFacturable(admin, {
          origen: "honorario_cuota",
          origenRef: `cuota:${cuotaId}`,
          leadId: cuota.lead_id,
          receptor: { nombre: `${lh.apellido ?? ""} ${lh.nombre ?? ""}`.trim(), dni: lh.dni, email: lh.email, telefono: lh.telefono },
          moneda: lh.honorario_cobranza_moneda === "ARS" ? "PES" : "DOL",
          importe: honorario,
          descripcion: "Honorarios profesionales · gestión de cobranza",
          detalle: detalleHonorarioCuota({
            numero: cuota.numero,
            manzana: lh.manzana,
            proyecto,
            montoCuota: Number(montoPagado) || Number(cuota.monto_usd) || 0,
            monedaCuota: plan?.moneda === "ARS" ? "ARS" : "USD",
            honorario,
            monedaHonorario: lh.honorario_cobranza_moneda === "ARS" ? "ARS" : "USD",
          }),
          medioPago: medioPago || null,
          actor: actor.email,
        });
      }
    } catch (err) {
      console.error("No se pudo registrar el honorario para facturar", err);
    }

    try {
      const [{ data: lead }, { data: cuotasLead }] = await Promise.all([
        admin
          .from("leads")
          .select("nombre, email, plan_financiacion, portal_token, proyecto_manual, proyectos(nombre)")
          .eq("id", cuota.lead_id)
          .maybeSingle(),
        admin.from("cuotas").select("pagada, vencimiento").eq("lead_id", cuota.lead_id),
      ]);

      if (lead?.email) {
        const plan = lead.plan_financiacion as { cuotas: number; moneda?: string } | null;
        const proyectoNombre = (lead.proyectos as unknown as { nombre: string } | null)?.nombre ?? lead.proyecto_manual ?? "";
        const pendientes = (cuotasLead ?? []).filter((c) => !c.pagada).sort((a, b) => a.vencimiento.localeCompare(b.vencimiento));

        await sendEmail(
          lead.email,
          `Confirmamos tu pago — ${proyectoNombre}`,
          armarMailConfirmacionCuotaPagada({
            nombre: lead.nombre,
            proyectoNombre,
            numeroCuota: cuota.numero,
            totalCuotas: plan?.cuotas ?? cuota.numero,
            montoPagadoUsd: montoPagado,
            moneda: plan?.moneda,
            pagoEnPesos: extraPesos ? { montoArs: extraPesos.monto_pagado_ars, cotizacion: extraPesos.cotizacion } : null,
            cuotasRestantes: pendientes.length,
            proximoVencimiento: pendientes[0]?.vencimiento ?? null,
            linkPortal: linkMisCuotas(lead.portal_token as string | null),
          })
        );
      }
    } catch (err) {
      console.error("No se pudo enviar el mail de confirmación de cuota pagada", err);
    }

    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/** Verifica la clave de ingreso del usuario logueado (para acciones sensibles como borrar un pago). */
async function verificarClave(email: string, clave: string): Promise<boolean> {
  if (!clave) return false;
  const pub = await getSupabasePublicClient();
  if (!pub) return false;
  const { error } = await pub.auth.signInWithPassword({ email, password: clave });
  // Sin signOut: por defecto cerraría TODAS las sesiones del usuario. Este cliente no guarda la sesión.
  return !error;
}

export async function desmarcarCuotaPagadaAction(cuotaId: string, clave: string): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    if (!(await verificarClave(actor.email, clave))) return { ok: false, error: "Clave incorrecta. El pago NO se borró." };
    const admin = (await getSupabaseAdminClient())!;

    const { data: cuota, error: cuotaError } = await admin
      .from("cuotas")
      .select("lead_id, numero")
      .eq("id", cuotaId)
      .maybeSingle();
    if (cuotaError) throw new Error(cuotaError.message);
    if (!cuota) return { ok: false, error: "La cuota no existe." };

    const { error } = await admin
      .from("cuotas")
      .update({ pagada: false, pagado_en: null, monto_pagado_usd: null, medio_pago: null })
      .eq("id", cuotaId);
    if (error) throw new Error(error.message);
    // Si el honorario de esa cuota quedó en borrador sin emitir, se descarta (si ya se emitió, va nota de crédito).
    await admin
      .from("arca_facturas")
      .update({ estado: "descartada", origen_ref: null, actualizado_en: new Date().toISOString() })
      .eq("origen_ref", `cuota:${cuotaId}`)
      .in("estado", ["borrador", "rechazada"]);

    await registrarActividad(actor, "actualizar", "lead", cuota.lead_id, {
      ...(await contextoLead(admin, cuota.lead_id)),
      cuotaDesmarcada: cuota.numero,
    });
    revalidatePath("/admin/cobranzas");
    revalidatePath("/admin/crm");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function actualizarSexoLeadAction(id: string, sexo: "M" | "F" | null): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor", "vendedor");
    await verificarPropiedadLead(actor.id, actor.rol, id);
    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin.from("leads").update({ sexo, actualizado_en: new Date().toISOString() }).eq("id", id);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "actualizar", "lead", id, { ...(await contextoLead(admin, id)), sexo });
    revalidatePath("/admin/crm");
    revalidatePath("/admin/consultas");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function asignarLeadAction(id: string, vendedorId: string | null): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin.from("leads").update({ asignado_a: vendedorId }).eq("id", id);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "asignar", "lead", id, { ...(await contextoLead(admin, id)), vendedorId });
    revalidatePath("/admin/crm");
    revalidatePath("/admin/consultas");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function cambiarProyectoLeadAction(id: string, proyectoId: string | null): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;

    const [{ data: actual }, { data: nuevo }] = await Promise.all([
      admin.from("leads").select("proyectos(nombre)").eq("id", id).maybeSingle(),
      proyectoId
        ? admin.from("proyectos").select("nombre").eq("id", proyectoId).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const { error } = await admin
      .from("leads")
      .update({ proyecto_id: proyectoId, actualizado_en: new Date().toISOString() })
      .eq("id", id);
    if (error) throw new Error(error.message);

    await registrarActividad(actor, "cambiar-proyecto", "lead", id, {
      ...(await contextoLead(admin, id)),
      anterior: (actual?.proyectos as unknown as { nombre: string } | null)?.nombre ?? "Sin desarrollo",
      nuevo: nuevo?.nombre ?? "Sin desarrollo",
    });
    revalidatePath("/admin/crm");
    revalidatePath("/admin/consultas");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/** Lo que le interesa al lead: un desarrollo o una propiedad (venta, alquiler, campo…). */
export async function cambiarInteresLeadAction(
  id: string,
  interes: { proyectoId: string | null; propiedadId: string | null },
): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const [{ data: proyecto }, { data: propiedad }] = await Promise.all([
      interes.proyectoId ? admin.from("proyectos").select("nombre").eq("id", interes.proyectoId).maybeSingle() : Promise.resolve({ data: null }),
      interes.propiedadId ? admin.from("propiedades").select("titulo").eq("id", interes.propiedadId).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    const { error } = await admin
      .from("leads")
      .update({
        proyecto_id: interes.proyectoId,
        propiedad_id: interes.propiedadId,
        // Elegir un desarrollo de la lista (o "Sin asignar") reemplaza al proyecto escrito a mano.
        ...(interes.propiedadId ? {} : { proyecto_manual: null }),
        actualizado_en: new Date().toISOString(),
      })
      .eq("id", id);
    if (error) throw new Error(/propiedad_id/.test(error.message) ? "Falta la columna de propiedades en leads: corré sql-propiedades.sql en Supabase." : error.message);
    await registrarActividad(actor, "cambiar-proyecto", "lead", id, {
      ...(await contextoLead(admin, id)),
      nuevo: (proyecto as { nombre: string } | null)?.nombre ?? (propiedad as { titulo: string } | null)?.titulo ?? "Sin asignar",
    });
    revalidatePath("/admin/crm");
    revalidatePath("/admin/consultas");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function cambiarProyectoVisitaAction(id: string, proyectoId: string | null): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor", "vendedor");
    const admin = (await getSupabaseAdminClient())!;

    const [{ data: actual }, { data: nuevo }] = await Promise.all([
      admin.from("visitas").select("proyectos(nombre)").eq("id", id).maybeSingle(),
      proyectoId
        ? admin.from("proyectos").select("nombre").eq("id", proyectoId).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const { error } = await admin.from("visitas").update({ proyecto_id: proyectoId }).eq("id", id);
    if (error) throw new Error(error.message);

    // Actualiza el lugar en el evento de Google Calendar.
    const { data: v } = await admin
      .from("visitas")
      .select("nombre, email, telefono, google_event_id, proyectos(nombre, ubicacion, ubicacion_maps_url)")
      .eq("id", id)
      .maybeSingle();
    if (v?.google_event_id) {
      const p = v.proyectos as unknown as { nombre: string; ubicacion: string | null; ubicacion_maps_url: string | null } | null;
      await actualizarLugarEventoVisita(v.google_event_id as string, {
        nombre: v.nombre as string,
        email: v.email as string,
        telefono: v.telefono as string,
        proyectoNombre: p?.nombre,
        ubicacion: p?.ubicacion,
        mapsUrl: p?.ubicacion_maps_url,
      });
    }

    await registrarActividad(actor, "cambiar-proyecto", "visita", id, {
      anterior: (actual?.proyectos as unknown as { nombre: string } | null)?.nombre ?? "Sin desarrollo",
      nuevo: nuevo?.nombre ?? "Sin desarrollo",
    });
    revalidatePath("/admin/consultas");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function deleteLeadAction(id: string): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador");
    const admin = (await getSupabaseAdminClient())!;
    const ctx = await contextoLead(admin, id);
    const { error } = await admin.from("leads").delete().eq("id", id);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "eliminar", "lead", id, ctx);
    revalidatePath("/admin/crm");
    revalidatePath("/admin/consultas");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

const ESTADO_VISITA_MENSAJE: Record<EstadoVisita, { asunto: string; titulo: string; cuerpo: string }> = {
  pendiente: {
    asunto: "Tu visita está pendiente de confirmación",
    titulo: "Tu visita está pendiente de confirmación",
    cuerpo: "En breve nos pondremos en contacto para confirmar el horario.",
  },
  confirmada: {
    asunto: "¡Tu visita fue confirmada!",
    titulo: "¡Tu visita fue confirmada!",
    cuerpo: "Te esperamos en la fecha y horario coordinados.",
  },
  cancelada: {
    asunto: "Tu visita fue cancelada",
    titulo: "Tu visita fue cancelada",
    cuerpo: "Si querés coordinar un nuevo horario, escribinos por WhatsApp o volvé a agendar desde la web.",
  },
  realizada: {
    asunto: "¡Gracias por tu visita!",
    titulo: "¡Gracias por tu visita!",
    cuerpo:
      "Esperamos que te haya gustado el lote. Cualquier consulta, o si querés avanzar con la reserva, estamos a disposición.",
  },
};

/** Manda el mail de "visita cancelada" con link para volver a agendar. */
async function enviarMailVisitaCancelada(
  visita: { id?: string; email: string | null; nombre: string; fecha: string; horario: string; proyectos?: unknown },
  motivo?: string | null
) {
  if (!visita.email) return;
  const proyecto = visita.proyectos as { nombre: string; slug?: string | null; ubicacion?: string | null } | null;
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://matulotes.app").replace(/\/+$/, "");
  const linkAgendar = proyecto?.slug ? `${site}/desarrollos/${proyecto.slug}#visita` : site;
  const { asunto, html } = armarMailVisitaCancelada({
    nombre: visita.nombre,
    fecha: visita.fecha,
    horario: visita.horario,
    lugar: proyecto?.nombre ? `${proyecto.nombre}${proyecto.ubicacion ? ` — ${proyecto.ubicacion}` : ""}` : null,
    motivo: motivo || null,
    linkAgendar,
    linkWhatsapp: `https://wa.me/${NUMEROS_WHATSAPP_CONSULTAS[0]}?text=${encodeURIComponent(
      `Hola, soy ${visita.nombre}. Me cancelaron la visita del ${visita.fecha} y quiero coordinar otra.`
    )}`,
  });
  await sendEmail(visita.email, asunto, html);
}

/**
 * Cancela una visita: la saca del Google Calendar, libera el horario en la agenda
 * de la web y le avisa al cliente por mail.
 */
export async function cancelarVisitaAction(id: string, motivo?: string): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor", "vendedor");
    const admin = (await getSupabaseAdminClient())!;
    const { data: visita } = await admin
      .from("visitas")
      .select("id, estado, google_event_id, email, nombre, fecha, horario, proyectos(nombre, slug, ubicacion)")
      .eq("id", id)
      .maybeSingle();
    if (!visita) throw new AdminActionError("No se encontró la visita.");
    if (visita.estado === "cancelada") throw new AdminActionError("Esa visita ya estaba cancelada.");

    if (visita.google_event_id) await cancelarEventoVisita(visita.google_event_id);
    const { error } = await admin.from("visitas").update({ estado: "cancelada", google_event_id: null }).eq("id", id);
    if (error) throw new Error(error.message);
    const motivoLimpio = (motivo ?? "").trim().slice(0, 300) || null;
    await registrarActividad(actor, "cancelar", "visita", id, {
      cliente: visita.nombre,
      fecha: `${visita.fecha} ${visita.horario}`,
      ...(motivoLimpio ? { motivo: motivoLimpio } : {}),
    });

    let mailEnviado = false;
    try {
      await enviarMailVisitaCancelada(visita, motivoLimpio);
      mailEnviado = !!visita.email;
    } catch (err) {
      console.error("No se pudo enviar el mail de visita cancelada", err);
    }
    revalidatePath("/admin/consultas");
    revalidatePath("/admin/crm");
    return {
      ok: true,
      aviso: mailEnviado
        ? `Visita cancelada. Se sacó de la agenda y se le avisó por mail a ${visita.email}.`
        : visita.email
          ? "Visita cancelada y sacada de la agenda, pero no se pudo enviar el mail al cliente."
          : "Visita cancelada y sacada de la agenda. El cliente no tiene mail cargado: avisale por WhatsApp.",
    };
  } catch (err) {
    return fail(err);
  }
}

export async function actualizarEstadoVisitaAction(id: string, estado: EstadoVisita): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor", "vendedor");
    const admin = (await getSupabaseAdminClient())!;

    const { data: visita } = await admin
      .from("visitas")
      .select("google_event_id, email, nombre, fecha, horario, proyectos(nombre, ubicacion_maps_url)")
      .eq("id", id)
      .maybeSingle();

    if (estado === "cancelada") {
      const r = await cancelarVisitaAction(id);
      return r.ok ? { ok: true } : r;
    }

    const { error } = await admin.from("visitas").update({ estado }).eq("id", id);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "cambiar-estado", "visita", id, { estado });

    if (visita?.email) {
      try {
        const proyecto = visita.proyectos as unknown as { nombre: string; ubicacion_maps_url: string | null } | null;
        const mensaje = ESTADO_VISITA_MENSAJE[estado];
        await sendEmail(
          visita.email,
          mensaje.asunto,
          `<h2>${mensaje.titulo}</h2>
           <p>Hola ${visita.nombre}, te contamos que tu visita${proyecto?.nombre ? ` a <b>${proyecto.nombre}</b>` : ""} cambió de estado:</p>
           <ul>
             <li><b>Fecha:</b> ${visita.fecha}</li>
             <li><b>Horario:</b> ${visita.horario}</li>
             <li><b>Estado:</b> ${estado}</li>
           </ul>
           <p>${mensaje.cuerpo}</p>
           ${
             estado === "confirmada" && proyecto?.ubicacion_maps_url
               ? `<div style="margin: 12px 0; padding: 10px 14px; border: 2px solid #16a34a; border-radius: 8px; background: #f0fdf4; display: inline-block;">
                    <b>Ubicación:</b> <a href="${proyecto.ubicacion_maps_url}" target="_blank" rel="noopener noreferrer" style="color: #16a34a; font-weight: 600;">${proyecto.ubicacion_maps_url}</a>
                  </div>`
               : ""
           }
           ${estado === "confirmada" ? bloqueReprogramarHtml(id) : ""}
           ${estado === "realizada" ? NOTA_RESERVA_LOTE_HTML : ""}`
        );
      } catch (err) {
        console.error("No se pudo enviar el email de cambio de estado de la visita", err);
      }
    }

    revalidatePath("/admin/consultas");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function eliminarVisitaAction(id: string): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;

    const { data: visita } = await admin.from("visitas").select("google_event_id").eq("id", id).maybeSingle();
    if (visita?.google_event_id) await cancelarEventoVisita(visita.google_event_id);

    const { error } = await admin.from("visitas").delete().eq("id", id);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "eliminar", "visita", id);
    revalidatePath("/admin/consultas");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

// ── Usuarios y roles ─────────────────────────────────────────────────────

/**
 * Crea un usuario con nombre de usuario y contraseña (sin email de invitación).
 * El email de Supabase es interno: <usuario>@usuarios.matulotes.app.
 */
export async function crearUsuarioConClaveAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador");
    const admin = (await getSupabaseAdminClient())!;
    const usuario = str(formData, "usuario").trim().toLowerCase();
    const nombre = str(formData, "nombre").trim();
    const password = str(formData, "password");
    const rol = str(formData, "rol") as Rol;
    if (!/^[a-z0-9._-]{3,30}$/.test(usuario)) {
      return { ok: false, error: "El usuario debe tener de 3 a 30 caracteres: letras, números, punto, guion." };
    }
    if (password.length < 8) return { ok: false, error: "La contraseña debe tener al menos 8 caracteres." };
    if (!["administrador", "supervisor", "vendedor", "revisor"].includes(rol)) return { ok: false, error: "Rol inválido." };

    const { data: existe } = await admin.from("perfiles").select("id").eq("usuario", usuario).maybeSingle();
    if (existe) return { ok: false, error: "Ese usuario ya existe." };

    const email = `${usuario}@usuarios.matulotes.app`;
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { nombre },
      app_metadata: { rol },
    });
    if (error || !data.user) throw new Error(error?.message ?? "No se pudo crear el usuario.");

    const { error: e2 } = await admin
      .from("perfiles")
      .upsert({ id: data.user.id, email, nombre, rol, usuario, activo: true }, { onConflict: "id" });
    if (e2) throw new Error(e2.message);

    await registrarActividad(actor, "crear", "usuario", data.user.id, { usuario, rol });
    revalidatePath("/admin/usuarios");
    return { ok: true, aviso: `Listo: ya puede entrar con el usuario "${usuario}".` };
  } catch (err) {
    return fail(err);
  }
}

export async function invitarUsuarioAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador");
    const admin = (await getSupabaseAdminClient())!;
    const email = str(formData, "email");
    const nombre = str(formData, "nombre");
    const rol = str(formData, "rol") as Rol;

    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://matulotes.app";
    const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
      data: { nombre },
      redirectTo: `${siteUrl}/admin/login`,
    });
    if (error) throw new Error(error.message);

    if (data.user) {
      await admin.from("perfiles").update({ rol, nombre }).eq("id", data.user.id);
      await admin.auth.admin.updateUserById(data.user.id, { app_metadata: { rol } });
    }

    await registrarActividad(actor, "invitar", "usuario", data.user?.id ?? null, { email, rol });
    revalidatePath("/admin/usuarios");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function cambiarRolUsuarioAction(id: string, rol: Rol): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador");
    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin.from("perfiles").update({ rol }).eq("id", id);
    if (error) throw new Error(error.message);
    // El rol también va en el usuario de Auth: el proxy lo usa para limitar al revisor.
    await admin.auth.admin.updateUserById(id, { app_metadata: { rol } });
    await registrarActividad(actor, "cambiar-rol", "usuario", id, { rol });
    revalidatePath("/admin/usuarios");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function actualizarNombreUsuarioAction(id: string, nombre: string): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador");
    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin.from("perfiles").update({ nombre: nombre.trim() || null }).eq("id", id);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "actualizar", "usuario", id, { nombre });
    revalidatePath("/admin/usuarios");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function toggleActivoUsuarioAction(id: string, activo: boolean): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador");
    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin.from("perfiles").update({ activo }).eq("id", id);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, activo ? "activar" : "desactivar", "usuario", id);
    revalidatePath("/admin/usuarios");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

// ── Facturación (gastos) ──────────────────────────────────────────────

export async function crearGastoAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;

    const payload = {
      proyecto_id: optStr(formData, "proyectoId"),
      fecha: str(formData, "fecha"),
      concepto: str(formData, "concepto"),
      categoria: optStr(formData, "categoria"),
      monto_ars: Number(str(formData, "montoArs")),
    };
    if (!payload.fecha || !payload.concepto || !Number.isFinite(payload.monto_ars) || payload.monto_ars <= 0) {
      return { ok: false, error: "Completá fecha, concepto y un monto válido." };
    }

    const { data, error } = await admin.from("gastos").insert(payload).select("id").single();
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "crear", "gasto", data.id, payload);
    revalidatePath("/admin/facturacion");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function actualizarGastoAction(
  id: string,
  fecha: string,
  concepto: string,
  categoria: string,
  montoArs: string
): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;

    const monto = Number(montoArs);
    if (!fecha || !concepto.trim() || !Number.isFinite(monto) || monto <= 0) {
      return { ok: false, error: "Completá fecha, concepto y un monto válido." };
    }

    const { error } = await admin
      .from("gastos")
      .update({ fecha, concepto: concepto.trim(), categoria: categoria.trim() || null, monto_ars: monto })
      .eq("id", id);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "actualizar", "gasto", id, { fecha, concepto, categoria, montoArs: monto });
    revalidatePath("/admin/facturacion");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function eliminarGastoAction(id: string): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin.from("gastos").delete().eq("id", id);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "eliminar", "gasto", id);
    revalidatePath("/admin/facturacion");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/** Honorarios de gestión de cobranza de un cliente: monto fijo por cuota, en USD o ARS. */
export async function guardarHonorarioCobranzaAction(leadId: string, monto: string, moneda: string): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const limpio = monto.trim().replace(/\./g, "").replace(",", ".");
    const valor = limpio ? Number(limpio) : null;
    if (valor !== null && (!Number.isFinite(valor) || valor < 0)) return { ok: false, error: "El monto no es válido." };
    const mon = moneda === "ARS" ? "ARS" : "USD";

    const { error } = await admin
      .from("leads")
      .update({ honorario_cobranza: valor, honorario_cobranza_moneda: mon })
      .eq("id", leadId);
    if (error) {
      if (/honorario_cobranza/.test(error.message)) {
        return { ok: false, error: "Falta crear las columnas: corré sql-honorarios-cobranza.sql en Supabase → SQL Editor." };
      }
      throw new Error(error.message);
    }

    await registrarActividad(actor, "actualizar", "lead", leadId, {
      ...(await contextoLead(admin, leadId)),
      honorarioCobranza: valor === null ? "sin honorarios" : `${valor} ${mon} por cuota`,
    });
    revalidatePath("/admin/cobranzas");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/** Facturar o no en ARCA el honorario de cobranza de este cliente (el honorario se sigue registrando igual). */
export async function guardarFacturarHonorarioAction(leadId: string, facturar: boolean): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin.from("leads").update({ facturar_honorario: facturar }).eq("id", leadId);
    if (error) throw new Error(error.message);
    await registrarActividad(actor, "actualizar", "lead", leadId, {
      ...(await contextoLead(admin, leadId)),
      facturarHonorario: facturar ? "sí" : "no",
    });
    revalidatePath("/admin/cobranzas");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/* ── Edición manual de cuotas (Cobranzas) ─────────────────────────────── */

/** Lee montos escritos a mano: "500.000", "1.234,50", "300.5". */
function leerMonto(t: string) {
  let v = t.trim().replace(/[$\s]/g, "");
  if (v.includes(",")) v = v.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(v)) v = v.replace(/\./g, "");
  return Number(v);
}

/** Deja la cantidad de cuotas del plan igual a las cuotas reales (para los mails "cuota X de Y"). */
async function sincronizarTotalCuotas(admin: AdminClient, leadId: string) {
  const [{ count }, { data: lead }] = await Promise.all([
    admin.from("cuotas").select("id", { count: "exact", head: true }).eq("lead_id", leadId),
    admin.from("leads").select("plan_financiacion").eq("id", leadId).maybeSingle(),
  ]);
  const plan = lead?.plan_financiacion as Record<string, unknown> | null;
  if (plan && typeof count === "number" && plan.cuotas !== count) {
    await admin.from("leads").update({ plan_financiacion: { ...plan, cuotas: count } }).eq("id", leadId);
  }
}

/**
 * Anula la operación de un cliente que no va a seguir: borra las cuotas que no pagó
 * (las pagadas quedan como historial), libera sus lotes y lo pasa a "Descartado".
 * Sale de Cobranzas pero su ficha queda en el CRM con el motivo.
 */
export async function anularOperacionAction(leadId: string, motivo: string): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const motivoLimpio = (motivo ?? "").trim().slice(0, 500);
    if (!motivoLimpio) return { ok: false, error: "Escribí el motivo de la anulación." };

    const { data: lead, error: e1 } = await admin
      .from("leads")
      .select("id, lote_id, lead_lotes(lote_id)")
      .eq("id", leadId)
      .maybeSingle();
    if (e1) throw new Error(e1.message);
    if (!lead) return { ok: false, error: "No se encontró el cliente." };

    const { data: borradas, error: e2 } = await admin.from("cuotas").delete().eq("lead_id", leadId).eq("pagada", false).select("id");
    if (e2) throw new Error(e2.message);
    const { count: pagadas } = await admin.from("cuotas").select("id", { count: "exact", head: true }).eq("lead_id", leadId);

    const loteIds = [
      ...((lead.lead_lotes ?? []) as unknown as { lote_id: string }[]).map((x) => x.lote_id),
      ...(lead.lote_id ? [lead.lote_id as string] : []),
    ];
    if (loteIds.length) {
      await admin.from("lotes").update({ estado: "disponible" }).in("id", loteIds).in("estado", ["reservado", "vendido"]);
    }

    const ahora = new Date().toISOString();
    const { error: e3 } = await admin
      .from("leads")
      .update({ estado: "descartado", operacion_anulada_en: ahora, operacion_anulada_motivo: motivoLimpio, actualizado_en: ahora })
      .eq("id", leadId);
    if (e3) throw new Error(e3.message);

    await registrarActividad(actor, "actualizar", "lead", leadId, {
      ...(await contextoLead(admin, leadId)),
      operacionAnulada: true,
      motivo: motivoLimpio,
      cuotasBorradas: borradas?.length ?? 0,
      cuotasPagadasQuedan: pagadas ?? 0,
      lotesLiberados: loteIds.length,
    });
    revalidatePath("/admin/cobranzas");
    revalidatePath("/admin/crm");
    revalidatePath("/admin/lotes");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/** Cambia el monto y/o el vencimiento de una cuota todavía no pagada. */
export async function editarCuotaAction(cuotaId: string, monto: string, vencimiento: string): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const { data: cuota, error: e1 } = await admin
      .from("cuotas")
      .select("lead_id, numero, monto_usd, vencimiento, pagada")
      .eq("id", cuotaId)
      .maybeSingle();
    if (e1) throw new Error(e1.message);
    if (!cuota) return { ok: false, error: "La cuota no existe." };
    if (cuota.pagada) return { ok: false, error: "La cuota ya está pagada: deshacé el pago para modificarla." };

    const valor = leerMonto(monto);
    if (!Number.isFinite(valor) || valor <= 0) return { ok: false, error: "El monto no es válido." };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(vencimiento)) return { ok: false, error: "Elegí la fecha de vencimiento." };

    const cambiaFecha = vencimiento !== cuota.vencimiento;
    const { error } = await admin
      .from("cuotas")
      .update({ monto_usd: valor, vencimiento, ...(cambiaFecha ? { recordatorio_enviado_en: null } : {}) })
      .eq("id", cuotaId);
    if (error) throw new Error(error.message);

    await registrarActividad(actor, "actualizar", "lead", cuota.lead_id, {
      ...(await contextoLead(admin, cuota.lead_id)),
      cuotaEditada: cuota.numero,
      ...(Number(cuota.monto_usd) !== valor ? { montoAnterior: Number(cuota.monto_usd), montoNuevo: valor } : {}),
      ...(cambiaFecha ? { vencimientoAnterior: cuota.vencimiento, vencimientoNuevo: vencimiento } : {}),
    });
    revalidatePath("/admin/cobranzas");
    revalidatePath("/admin/crm");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/** Agrega una cuota al final del plan de un cliente. */
export async function agregarCuotaAction(leadId: string, monto: string, vencimiento: string): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const valor = leerMonto(monto);
    if (!Number.isFinite(valor) || valor <= 0) return { ok: false, error: "El monto no es válido." };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(vencimiento)) return { ok: false, error: "Elegí la fecha de vencimiento." };

    const { data: ultima } = await admin
      .from("cuotas")
      .select("numero")
      .eq("lead_id", leadId)
      .order("numero", { ascending: false })
      .limit(1)
      .maybeSingle();
    const numero = (ultima?.numero ?? 0) + 1;

    const { error } = await admin.from("cuotas").insert({ lead_id: leadId, numero, monto_usd: valor, vencimiento });
    if (error) throw new Error(error.message);
    await sincronizarTotalCuotas(admin, leadId);

    await registrarActividad(actor, "actualizar", "lead", leadId, {
      ...(await contextoLead(admin, leadId)),
      cuotaAgregada: numero,
      monto: valor,
      vencimiento,
    });
    revalidatePath("/admin/cobranzas");
    revalidatePath("/admin/crm");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/** Borra una cuota no pagada y corre la numeración de las siguientes. */
export async function eliminarCuotaAction(cuotaId: string): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const { data: cuota, error: e1 } = await admin
      .from("cuotas")
      .select("lead_id, numero, monto_usd, vencimiento, pagada")
      .eq("id", cuotaId)
      .maybeSingle();
    if (e1) throw new Error(e1.message);
    if (!cuota) return { ok: false, error: "La cuota no existe." };
    if (cuota.pagada) return { ok: false, error: "No se puede borrar una cuota pagada: deshacé el pago primero." };

    const { error } = await admin.from("cuotas").delete().eq("id", cuotaId);
    if (error) throw new Error(error.message);

    // Renumerar las siguientes de a una, en orden, para no chocar con (lead_id, numero) único.
    const { data: siguientes } = await admin
      .from("cuotas")
      .select("id, numero")
      .eq("lead_id", cuota.lead_id)
      .gt("numero", cuota.numero)
      .order("numero", { ascending: true });
    for (const s of siguientes ?? []) {
      const { error: e2 } = await admin.from("cuotas").update({ numero: s.numero - 1 }).eq("id", s.id);
      if (e2) throw new Error(e2.message);
    }
    await sincronizarTotalCuotas(admin, cuota.lead_id);

    await registrarActividad(actor, "actualizar", "lead", cuota.lead_id, {
      ...(await contextoLead(admin, cuota.lead_id)),
      cuotaEliminada: cuota.numero,
      monto: Number(cuota.monto_usd),
      vencimiento: cuota.vencimiento,
    });
    revalidatePath("/admin/cobranzas");
    revalidatePath("/admin/crm");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}


/** Perfil de búsqueda del cliente (presupuesto, zona, forma de pago, anticipo) y su origen. */
export async function actualizarBusquedaLeadAction(
  id: string,
  datos: {
    presupuestoUsd: string;
    zona: string;
    pago: string;
    anticipo: string;
    notas: string;
    origen?: string;
  }
): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor", "vendedor");
    await verificarPropiedadLead(actor.id, actor.rol, id);
    const presupuesto = datos.presupuestoUsd.trim() ? Number(datos.presupuestoUsd.replace(/[^\d.]/g, "")) : null;
    if (presupuesto !== null && (!Number.isFinite(presupuesto) || presupuesto < 0)) {
      throw new AdminActionError("El presupuesto tiene que ser un número en dólares.");
    }
    const fila: Record<string, unknown> = {
      busqueda_presupuesto_usd: presupuesto,
      busqueda_zona: datos.zona.trim().slice(0, 120) || null,
      busqueda_pago: ["contado", "cuotas", "ambas"].includes(datos.pago) ? datos.pago : null,
      busqueda_anticipo: ["si", "no"].includes(datos.anticipo) ? datos.anticipo : null,
      busqueda_notas: datos.notas.trim().slice(0, 1000) || null,
      actualizado_en: new Date().toISOString(),
    };
    if (datos.origen !== undefined) fila.origen = datos.origen.trim().slice(0, 40) || null;
    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin.from("leads").update(fila).eq("id", id);
    if (error) {
      if (/column|schema cache/i.test(error.message)) {
        throw new AdminActionError("Falta correr sql-crm-mejoras.sql en Supabase para guardar el perfil de búsqueda.");
      }
      throw new Error(error.message);
    }
    await registrarActividad(actor, "actualizar", "lead", id, { busqueda: true, ...(await contextoLead(admin, id)) });
    revalidatePath("/admin/crm");
    revalidatePath("/admin/coincidencias");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/**
 * Bloquea (o desbloquea) a una persona para que no pueda agendar más visitas desde
 * la web. Queda atada a su mail y a su teléfono.
 */
export async function bloquearAgendaLeadAction(id: string, bloquear: boolean): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor", "vendedor");
    await verificarPropiedadLead(actor.id, actor.rol, id);
    const admin = (await getSupabaseAdminClient())!;
    const { data: lead } = await admin.from("leads").select("email, telefono").eq("id", id).maybeSingle();
    if (!lead) throw new AdminActionError("No se encontró el cliente.");
    const email = String(lead.email ?? "").trim().toLowerCase() || null;
    const tel = normalizarTelefono(lead.telefono as string) || null;
    if (!email && !tel) throw new AdminActionError("Este cliente no tiene mail ni teléfono cargado para bloquearlo.");

    if (bloquear) {
      const { error } = await admin.from("agenda_bloqueos").insert({ email, telefono_norm: tel, lead_id: id, motivo: `Bloqueado por ${actor.nombre || actor.email}` });
      if (error && error.code !== "23505") {
        if (/relation|schema cache/i.test(error.message)) throw new AdminActionError("Falta crear la tabla agenda_bloqueos en Supabase.");
        throw new Error(error.message);
      }
    } else {
      const filtros = [email ? `email.ilike.${email.replace(/[,()]/g, "")}` : null, tel ? `telefono_norm.eq.${tel}` : null, `lead_id.eq.${id}`].filter(Boolean);
      const { error } = await admin.from("agenda_bloqueos").delete().or(filtros.join(","));
      if (error) throw new Error(error.message);
    }
    await registrarActividad(actor, "actualizar", "lead", id, {
      agenda: bloquear ? "bloqueada" : "desbloqueada",
      ...(await contextoLead(admin, id)),
    });
    revalidatePath("/admin/crm");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/* ───────────── Google Contactos ───────────── */

export async function sincronizarContactosAction(): Promise<ActionResult> {
  try {
    await requireRole("administrador");
    if (!oauthConfigurado()) throw new AdminActionError("Falta configurar el acceso de Google (Client ID y Client Secret).");
    const r = await sincronizarContactos({ limite: 200, verificar: true });
    if ("sinConexion" in r && r.sinConexion) throw new AdminActionError("Primero conectá tu cuenta de Google.");
    revalidatePath("/admin/crm");
    const partes = [
      r.creados ? `${r.creados} contacto(s) nuevo(s)` : null,
      r.recreados ? `${r.recreados} que faltaban en Google se volvieron a guardar` : null,
      r.actualizados ? `${r.actualizados} actualizado(s) con teléfono y datos del CRM` : null,
      r.errores ? `${r.errores} con error` : null,
    ].filter(Boolean);
    return { ok: true, aviso: partes.length ? `Listo: ${partes.join(", ")}.` : "Todo al día: los contactos ya están en Google con sus datos." };
  } catch (err) {
    return fail(err);
  }
}

export async function desconectarContactosAction(): Promise<ActionResult> {
  try {
    await requireRole("administrador");
    const admin = (await getSupabaseAdminClient())!;
    await admin.from("google_contactos_config").delete().eq("id", 1);
    revalidatePath("/admin/crm");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/** Reenvía al cliente el mail de su visita con el lugar y la ubicación. */
export async function reenviarMailVisitaAction(id: string): Promise<ActionResult> {
  try {
    const actor = await requireRole("administrador", "supervisor", "vendedor");
    const admin = (await getSupabaseAdminClient())!;
    const r = await reenviarMailVisita(admin, id);
    if (!r.ok) throw new AdminActionError(r.error);
    await registrarActividad(actor, "reenviar-mail", "visita", id, { a: r.a });
    return { ok: true, aviso: `Mail con la ubicación reenviado a ${r.a}.` };
  } catch (err) {
    return fail(err);
  }
}
