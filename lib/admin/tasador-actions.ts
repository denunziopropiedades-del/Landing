"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { getPerfilActual, requireRole, AdminActionError } from "@/lib/admin/auth";
import { registrarActividad } from "@/lib/admin/activity";
import { PARTIDOS, nombrePartido } from "@/lib/zonas";
import { normalizarTelefono } from "@/lib/leads";
import { buscarPuntosDeInteres, geocodificar } from "@/lib/puntos-interes";
import { lineasCercanas } from "@/lib/transporte";
import {
  CAMPOS_VALOR,
  ESTADOS_TASACION,
  TIPOS_TASADOR,
  GRUPOS_COEF,
  calcularTasacion,
  detallesSchema,
  esLinkCortoMaps,
  informeEfectivo,
  parsearCoordenadas,
  mapTasacion,
  valoresDesdeFilas,
  type Coeficientes,
  type DetallesTasacion,
  type Comparable,
  type EstadoTasacion,
  type InformeTasacion,
  type Tasacion,
  type ValoresZona,
} from "@/lib/tasador";

type Resultado<T = object> = ({ ok: true } & T) | { ok: false; error: string };

function fail(err: unknown): { ok: false; error: string } {
  if (err instanceof AdminActionError) return { ok: false, error: err.message };
  const msg = err instanceof Error ? err.message : String(err);
  if (/tasaciones|tasador_valores|schema cache|does not exist/i.test(msg)) {
    return { ok: false, error: "Faltan las tablas del tasador (sql-tasador.sql) en Supabase." };
  }
  console.error(err);
  return { ok: false, error: "Ocurrió un error inesperado. Intentá nuevamente." };
}

const sitio = () => (process.env.NEXT_PUBLIC_SITE_URL ?? "https://matulotes.app").replace(/\/+$/, "");
const refrescar = () => revalidatePath("/admin/tasador");

export type DocDeTasacion = { id: string; numero: string; estado: string };

export type DatosPanelTasador = {
  tasaciones: (Tasacion & { doc: DocDeTasacion | null })[];
  valores: Record<string, ValoresZona>;
  coeficientes: Coeficientes;
  faltaTabla: boolean;
};

/** Pedidos del tasador (más nuevos primero) y valores por zona. faltaTabla = no se corrió sql-tasador.sql. */
export async function getDatosTasador(): Promise<DatosPanelTasador> {
  const vacio: DatosPanelTasador = { tasaciones: [], valores: valoresDesdeFilas(null), coeficientes: {}, faltaTabla: false };
  const admin = await getSupabaseAdminClient();
  if (!admin) return vacio;
  // Este archivo es "use server": cualquiera podría invocarlo, así que se valida el rol.
  const perfil = await getPerfilActual();
  if (!perfil || !["administrador", "supervisor"].includes(perfil.rol)) return vacio;

  const [tas, val, coef] = await Promise.all([
    admin.from("tasaciones").select("*").order("creado_en", { ascending: false }).limit(500),
    admin.from("tasador_valores").select("*"),
    admin.from("tasador_coeficientes").select("clave, valor"),
  ]);
  if (tas.error) return { ...vacio, faltaTabla: true };

  const docIds = (tas.data ?? []).map((r) => r.doc_id).filter(Boolean) as string[];
  const docs = new Map<string, DocDeTasacion>();
  if (docIds.length) {
    const { data } = await admin.from("doc_emitidos").select("id, numero, estado").in("id", docIds);
    for (const d of data ?? []) docs.set(d.id as string, { id: d.id as string, numero: d.numero as string, estado: d.estado as string });
  }

  return {
    tasaciones: (tas.data ?? []).map((r) => ({ ...mapTasacion(r), doc: r.doc_id ? (docs.get(r.doc_id as string) ?? null) : null })),
    valores: valoresDesdeFilas(val.data),
    coeficientes: coeficientesDesdeFilas(coef.data),
    faltaTabla: false,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function coeficientesDesdeFilas(filas: any[] | null | undefined): Coeficientes {
  const c: Coeficientes = {};
  for (const f of filas ?? []) {
    const n = Number(f?.valor);
    if (f?.clave && Number.isFinite(n)) c[String(f.clave)] = n;
  }
  return c;
}

/** Guarda los coeficientes de ajuste (criterio del martillero). */
export async function guardarCoeficientesAction(valores: Record<string, number>): Promise<Resultado> {
  try {
    const perfil = await requireRole("administrador", "supervisor");
    const filas: { clave: string; valor: number; actualizado_en: string; actualizado_por: string }[] = [];
    for (const g of GRUPOS_COEF) {
      for (const o of g.opciones) {
        const clave = `${g.key}.${o.value}`;
        if (!(clave in valores)) continue;
        const n = Number(valores[clave]);
        const valido = g.tipo === "factor" ? n > 0 && n <= 3 : n >= 0 && n <= 1_000_000;
        if (!Number.isFinite(n) || !valido) throw new AdminActionError(`Revisá el valor de "${g.titulo}: ${o.label}".`);
        filas.push({ clave, valor: n, actualizado_en: new Date().toISOString(), actualizado_por: perfil.email });
      }
    }
    if (!filas.length) return { ok: true };
    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin.from("tasador_coeficientes").upsert(filas, { onConflict: "clave" });
    if (error) throw error;
    await registrarActividad(perfil, "actualizar", "tasador_coeficientes", null, { cantidad: filas.length });
    refrescar();
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/**
 * Guarda la ficha de detalles y genera la tasación final: recalcula el valor con los detalles,
 * busca los puntos de interés reales si hay coordenadas y deja los valores en el informe (borrador).
 * Los comparables y las observaciones del informe se conservan.
 */
export async function generarTasacionFinalAction(
  id: string,
  detalles: DetallesTasacion
): Promise<Resultado<{ minimo: number; central: number; maximo: number; publicacion: number; puntos: number; buscandoPuntos: boolean }>> {
  try {
    const perfil = await requireRole("administrador", "supervisor");
    const parsed = detallesSchema.safeParse(detalles);
    if (!parsed.success) throw new AdminActionError("Revisá los datos de la ficha: hay un valor fuera de rango.");
    const det: DetallesTasacion = parsed.data;
    const admin = (await getSupabaseAdminClient())!;
    const [{ data: fila, error: errLeer }, { data: val }, { data: coefFilas }] = await Promise.all([
      admin.from("tasaciones").select("*").eq("id", id).maybeSingle(),
      admin.from("tasador_valores").select("*"),
      admin.from("tasador_coeficientes").select("clave, valor"),
    ]);
    if (errLeer) throw errLeer;
    if (!fila) throw new AdminActionError("No se encontró la tasación.");
    const t = mapTasacion(fila);
    const zona = valoresDesdeFilas(val)[t.partido];
    if (!zona) throw new AdminActionError("No hay valores de referencia para ese partido.");

    // Los puntos de interés se buscan después de responder (los servidores de mapas pueden tardar):
    // mientras tanto se conservan los anteriores si las coordenadas no cambiaron.
    const conCoordenadas = det.lat != null && det.lng != null;
    if (conCoordenadas) {
      const mismas = t.detalles?.lat === det.lat && t.detalles?.lng === det.lng;
      det.puntos = mismas ? t.detalles?.puntos : [];
      const { lat, lng } = det as { lat: number; lng: number };
      after(async () => {
        // Se buscan en paralelo con los mapas (la primera vez importa los recorridos oficiales).
        const lineas = lineasCercanas(admin, lat, lng, 1500);
        const inicio = Date.now();
        for (let intento = 0; intento < 2; intento++) {
          // Se reintenta solo si queda tiempo (la función tiene 60 s en total).
          if (intento > 0 && Date.now() - inicio > 20_000) break;
          let nuevos = await buscarPuntosDeInteres(lat, lng, lineas);
          if (!nuevos.length) continue;
          const { data: actual } = await admin.from("tasaciones").select("detalles").eq("id", id).maybeSingle();
          const d = (actual?.detalles ?? {}) as DetallesTasacion;
          if (d.lat !== lat || d.lng !== lng) return; // cambiaron las coordenadas mientras tanto
          // Si los mapas no respondieron (solo vinieron los datos oficiales), se conservan los puntos anteriores.
          const soloOficiales = nuevos.every((p) => (p.fuente ?? "") === "Ministerio de Transporte");
          if (soloOficiales) {
            nuevos = [...nuevos, ...(d.puntos ?? []).filter((p) => !(p.fuente ?? "").includes("Ministerio de Transporte"))];
            if (intento === 0 && Date.now() - inicio < 20_000) {
              await admin.from("tasaciones").update({ detalles: { ...d, puntos: nuevos } }).eq("id", id);
              continue; // se guarda lo oficial y se reintenta con los mapas
            }
          }
          await admin.from("tasaciones").update({ detalles: { ...d, puntos: nuevos } }).eq("id", id);
          try {
            refrescar();
          } catch {
            /* la próxima carga del panel ya los muestra */
          }
          return;
        }
        console.error("Puntos de interés: sin respuesta de los servidores de mapas para la tasación", id);
      });
    }

    // El tipo puede haberse cambiado desde el panel: manda el de la tasación.
    const r = calcularTasacion({ ...t.datos, tipo: t.tipo as typeof t.datos.tipo }, zona, det, coeficientesDesdeFilas(coefFilas));
    det.desgloseFinal = r.desglose;
    det.generadoEn = new Date().toISOString();
    const previo = informeEfectivo(t);
    const informe: InformeTasacion = {
      minimo: r.minimo,
      central: r.central,
      maximo: r.maximo,
      publicacion: r.publicacion,
      comparables: previo.comparables,
      observaciones: previo.observaciones,
    };
    const { error } = await admin.from("tasaciones").update({ detalles: det, informe }).eq("id", id);
    if (error) throw error;
    await registrarActividad(perfil, "generar", "tasacion_final", id, { central: r.central, puntos: det.puntos?.length ?? 0 });
    refrescar();
    return { ok: true, minimo: r.minimo, central: r.central, maximo: r.maximo, publicacion: r.publicacion, puntos: det.puntos?.length ?? 0, buscandoPuntos: conCoordenadas };
  } catch (err) {
    return fail(err);
  }
}

/** Guarda la ficha de detalles sin recalcular. */
export async function guardarDetallesAction(id: string, detalles: DetallesTasacion): Promise<Resultado> {
  try {
    const perfil = await requireRole("administrador", "supervisor");
    const parsed = detallesSchema.safeParse(detalles);
    if (!parsed.success) throw new AdminActionError("Revisá los datos de la ficha: hay un valor fuera de rango.");
    const admin = (await getSupabaseAdminClient())!;
    const { data: fila } = await admin.from("tasaciones").select("detalles").eq("id", id).maybeSingle();
    const previo = (fila?.detalles ?? {}) as DetallesTasacion;
    const det: DetallesTasacion = { ...parsed.data };
    // Se conservan los puntos y el desglose si no cambiaron las coordenadas.
    if (previo.lat === det.lat && previo.lng === det.lng) det.puntos = previo.puntos;
    det.desgloseFinal = previo.desgloseFinal;
    det.generadoEn = previo.generadoEn;
    const { error } = await admin.from("tasaciones").update({ detalles: det }).eq("id", id);
    if (error) throw error;
    await registrarActividad(perfil, "actualizar", "tasacion_detalles", id);
    refrescar();
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/** Guarda los valores de referencia de un partido (USD/m² y USD/ha). */
export async function guardarValoresZonaAction(partido: string, valores: Record<string, number>): Promise<Resultado> {
  try {
    const perfil = await requireRole("administrador", "supervisor");
    if (!PARTIDOS.some((p) => p.slug === partido)) throw new AdminActionError("Partido inválido.");
    const fila: Record<string, unknown> = { partido, actualizado_en: new Date().toISOString(), actualizado_por: perfil.email };
    for (const { campo, label } of CAMPOS_VALOR) {
      const n = Number(valores[campo]);
      if (!Number.isFinite(n) || n <= 0 || n > 10_000_000) throw new AdminActionError(`Revisá el valor de "${label}".`);
      fila[campo] = n;
    }
    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin.from("tasador_valores").upsert(fila, { onConflict: "partido" });
    if (error) throw error;
    await registrarActividad(perfil, "actualizar", "tasador_valores", null, fila);
    refrescar();
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function actualizarTasacionAction(
  id: string,
  cambios: { estado?: EstadoTasacion; notas?: string; nombre?: string; telefono?: string; email?: string; tipo?: string }
): Promise<Resultado> {
  try {
    const perfil = await requireRole("administrador", "supervisor");
    const fila: Record<string, string | null> = {};
    if (cambios.tipo !== undefined) {
      if (!TIPOS_TASADOR.some((x) => x.value === cambios.tipo)) throw new AdminActionError("Tipo de inmueble inválido.");
      fila.tipo = cambios.tipo;
    }
    if (cambios.nombre !== undefined) {
      const nombre = cambios.nombre.trim().slice(0, 160);
      if (nombre.length < 2) throw new AdminActionError("Ingresá el nombre del propietario.");
      fila.nombre = nombre;
    }
    if (cambios.telefono !== undefined) {
      const tel = normalizarTelefono(cambios.telefono);
      if (tel.length !== 10) throw new AdminActionError("Revisá el teléfono: tiene que tener característica y número (ej. 11 6437-6906).");
      fila.telefono = `549${tel}`;
    }
    if (cambios.email !== undefined) {
      const email = cambios.email.trim().toLowerCase().slice(0, 200);
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AdminActionError("Revisá el mail.");
      fila.email = email || null;
    }
    if (cambios.estado) {
      if (!ESTADOS_TASACION.some((e) => e.value === cambios.estado)) throw new AdminActionError("Estado inválido.");
      fila.estado = cambios.estado;
    }
    if (cambios.notas !== undefined) fila.notas = cambios.notas.slice(0, 4000);
    const admin = (await getSupabaseAdminClient())!;
    if (cambios.tipo !== undefined) {
      // También se actualiza el tipo dentro de los datos del pedido, que es el que usa el cálculo.
      const { data: actual } = await admin.from("tasaciones").select("datos").eq("id", id).maybeSingle();
      (fila as Record<string, unknown>).datos = { ...((actual?.datos as Record<string, unknown>) ?? {}), tipo: cambios.tipo };
    }
    const { error } = await admin.from("tasaciones").update(fila).eq("id", id);
    if (error) throw error;
    await registrarActividad(perfil, "actualizar", "tasacion", id, fila);
    refrescar();
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

function limpiarInforme(i: InformeTasacion): InformeTasacion {
  const num = (v: unknown, nombre: string) => {
    const n = Number(v);
    if (!Number.isFinite(n) || n <= 0) throw new AdminActionError(`Revisá el ${nombre}.`);
    return Math.round(n);
  };
  const minimo = num(i.minimo, "valor mínimo");
  const central = num(i.central, "valor central");
  const maximo = num(i.maximo, "valor máximo");
  if (!(minimo <= central && central <= maximo)) throw new AdminActionError("Los valores tienen que ir de menor a mayor: mínimo, central, máximo.");
  const comparables: Comparable[] = (i.comparables ?? [])
    .slice(0, 12)
    .map((c) => ({
      descripcion: String(c.descripcion ?? "").trim().slice(0, 200),
      fuente: String(c.fuente ?? "").trim().slice(0, 400),
      precio: Number(c.precio) || 0,
      superficie: Number(c.superficie) || 0,
    }))
    .filter((c) => c.descripcion && c.precio > 0);
  return {
    minimo,
    central,
    maximo,
    publicacion: num(i.publicacion, "precio de publicación"),
    comparables,
    observaciones: String(i.observaciones ?? "").trim().slice(0, 4000),
  };
}

/** Guarda el informe comparativo (valores finales, comparables y observaciones) sin enviarlo. */
export async function guardarInformeAction(id: string, informe: InformeTasacion): Promise<Resultado> {
  try {
    const perfil = await requireRole("administrador", "supervisor");
    const limpio = limpiarInforme(informe);
    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin.from("tasaciones").update({ informe: limpio }).eq("id", id);
    if (error) throw error;
    await registrarActividad(perfil, "actualizar", "tasacion_informe", id, { central: limpio.central });
    refrescar();
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/** Aprueba el informe y devuelve el link privado para enviárselo al propietario. */
export async function aprobarInformeAction(id: string, informe: InformeTasacion): Promise<Resultado<{ link: string }>> {
  try {
    const perfil = await requireRole("administrador", "supervisor");
    const limpio = limpiarInforme(informe);
    const admin = (await getSupabaseAdminClient())!;
    const { data: actual, error: errLeer } = await admin.from("tasaciones").select("informe_token, estado").eq("id", id).maybeSingle();
    if (errLeer) throw errLeer;
    if (!actual) throw new AdminActionError("No se encontró la tasación.");
    const token = (actual.informe_token as string | null) ?? randomBytes(24).toString("base64url");
    const fila: Record<string, unknown> = { informe: limpio, informe_token: token, informe_aprobado_en: new Date().toISOString() };
    if (actual.estado === "nuevo" || actual.estado === "contactado") fila.estado = "informe_enviado";
    const { error } = await admin.from("tasaciones").update(fila).eq("id", id);
    if (error) throw error;
    await registrarActividad(perfil, "aprobar", "tasacion_informe", id, { central: limpio.central });
    refrescar();
    return { ok: true, link: `${sitio()}/tasador/informe/${token}` };
  } catch (err) {
    return fail(err);
  }
}

/** Da de baja el link del informe (el propietario deja de verlo). */
export async function retirarInformeAction(id: string): Promise<Resultado> {
  try {
    const perfil = await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const { error } = await admin.from("tasaciones").update({ informe_token: null, informe_aprobado_en: null }).eq("id", id);
    if (error) throw error;
    await registrarActividad(perfil, "retirar", "tasacion_informe", id);
    refrescar();
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function eliminarTasacionAction(id: string): Promise<Resultado> {
  try {
    const perfil = await requireRole("administrador");
    const admin = (await getSupabaseAdminClient())!;
    const { data: fila } = await admin.from("tasaciones").select("nombre").eq("id", id).maybeSingle();
    const { error } = await admin.from("tasaciones").delete().eq("id", id);
    if (error) throw error;
    await registrarActividad(perfil, "eliminar", "tasacion", id, { nombre: fila?.nombre });
    refrescar();
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/** Busca las coordenadas a partir de la dirección cargada (Google Maps y, si no, OpenStreetMap). */
export async function ubicarPorDireccionAction(id: string, texto?: string): Promise<Resultado<{ lat: number; lng: number; fuente: string; texto: string }>> {
  try {
    await requireRole("administrador", "supervisor");
    const admin = (await getSupabaseAdminClient())!;
    const { data: fila } = await admin.from("tasaciones").select("direccion, localidad, partido").eq("id", id).maybeSingle();
    if (!fila) throw new AdminActionError("No se encontró la tasación.");
    // Si escribieron una dirección en el campo Ubicación ("Calle 1234, Localidad"), se usa esa.
    const escrita = String(texto ?? "").trim();
    const [calle, ...resto] = escrita.split(",").map((x) => x.trim()).filter(Boolean);
    const direccion = calle || (fila.direccion as string | null);
    const localidad = resto[0] || ((fila.localidad as string | null) ?? null);
    if (!direccion) throw new AdminActionError("Escribí la dirección en Ubicación (calle y altura, localidad) o cargala en el pedido.");
    const u = await geocodificar(String(direccion), localidad, nombrePartido(String(fila.partido)));
    if (!u) throw new AdminActionError("No se encontró esa dirección con precisión: en muchas zonas los registros públicos no tienen la numeración de las calles. Pegá en Ubicación el link de Google Maps del lugar o las coordenadas.");
    return { ok: true, ...u };
  } catch (err) {
    return fail(err);
  }
}

/** Sigue un link corto de Google Maps (maps.app.goo.gl) y devuelve las coordenadas del lugar marcado. */
export async function coordenadasDeLinkAction(url: string): Promise<Resultado<{ lat: number; lng: number }>> {
  try {
    await requireRole("administrador", "supervisor");
    const link = /https?:\/\/\S+/.exec(String(url ?? ""))?.[0];
    if (!link || !esLinkCortoMaps(link)) throw new AdminActionError("Pegá el link de Google Maps completo (https://maps.app.goo.gl/…).");
    const r = await fetch(link, { redirect: "follow", headers: { "User-Agent": "Mozilla/5.0", "Accept-Language": "es-AR,es" }, signal: AbortSignal.timeout(10000) });
    let destino = r.url;
    try {
      destino = decodeURIComponent(destino);
    } catch {}
    let c = parsearCoordenadas(destino);
    if (!c) {
      const html = await r.text();
      c = parsearCoordenadas(/https:\/\/www\.google\.[a-z.]+\/maps\/[^"'\s<>]*!3d-?\d[^"'\s<>]*/.exec(html)?.[0] ?? "") ?? parsearCoordenadas(/@-?\d+\.\d+,-?\d+\.\d+/.exec(html)?.[0] ?? "");
    }
    if (!c) throw new AdminActionError("No pude leer la ubicación de ese link. Copiá las coordenadas desde Google Maps (clic derecho sobre el lugar) y pegalas.");
    return { ok: true, ...c };
  } catch (err) {
    return fail(err);
  }
}
