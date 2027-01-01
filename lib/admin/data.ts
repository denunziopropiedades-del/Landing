import { getSupabaseAdminClient, getSupabaseServerClient } from "@/lib/supabase/server";
import { normalizarTelefono } from "@/lib/leads";
import { linkMisCuotas } from "@/lib/mis-cuotas";
import { ESTADOS_RESERVA_VIGENTE, honorariosDeReserva, type DatosReserva } from "@/lib/docs-clientes/compartido";
import type {
  ActividadLog,
  Banner,
  ClienteCobranzas,
  MonedaHonorario,
  ComboLotes,
  ConfigFinanciacion,
  Cuota,
  FaqItem,
  Gasto,
  HonorariosReserva,
  ItemGaleria,
  Lead,
  Lote,
  LoteDeLead,
  MedioPago,
  Perfil,
  PlanFinanciacionFijo,
  ProgresoItem,
  Promocion,
  Proyecto,
  Testimonio,
  Visita,
  EstadoVisita,
} from "@/types/site";
import type { Novedad } from "@/lib/content";

// Convierte a número o null. Trata null Y undefined como "sin valor" (una columna
// que todavía no existe en la base, por ejemplo, llega como undefined y no debe
// transformarse en NaN).
function numOrNull(v: unknown): number | null {
  return v === null || v === undefined ? null : Number(v);
}

/**
 * Getters "crudos" para el panel admin: a diferencia de lib/content.ts, NO
 * devuelven contenido semilla como fallback ni filtran por publicado/activo,
 * para que el staff vea el estado real de la base de datos.
 */

export async function getProyectosAdmin(): Promise<Proyecto[]> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return [];

  const { data, error } = await supabase.from("proyectos").select("*").order("orden");
  if (error || !data) return [];

  return data.map((p) => ({
    id: p.id,
    nombre: p.nombre,
    slug: p.slug,
    descripcion: p.descripcion,
    ubicacion: p.ubicacion,
    ubicacionMapsUrl: p.ubicacion_maps_url,
    metaDescripcion: p.meta_descripcion ?? null,
    imagenPortada: p.imagen_portada,
    publicado: p.publicado,
    destacado: p.destacado,
    whatsappNumero: p.whatsapp_numero,
    orden: p.orden,
    celdaAnchoPct: p.celda_ancho_pct ?? null,
    celdaAltoPct: p.celda_alto_pct ?? null,
    mostrarPrecios: p.mostrar_precios !== false,
    escribaniaNombre: p.escribania_nombre ?? null,
    escribaniaDireccion: p.escribania_direccion ?? null,
    escribaniaMapsUrl: p.escribania_maps_url ?? null,
    escribaniaInstrucciones: p.escribania_instrucciones ?? null,
    documentosRequeridos: (p.documentos_requeridos as string[] | null) ?? [],
  }));
}

export async function getLotesAdmin(proyectoId: string): Promise<Lote[]> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("lotes")
    .select("*")
    .eq("proyecto_id", proyectoId)
    .order("manzana")
    .order("numero");
  if (error || !data) return [];

  return data.map((l) => ({
    id: l.id,
    proyectoId: l.proyecto_id,
    nombre: l.nombre,
    manzana: l.manzana,
    numero: l.numero,
    superficieM2: Number(l.superficie_m2),
    dimensiones: l.dimensiones,
    precioUsd: Number(l.precio_usd),
    estado: l.estado,
    destacado: l.destacado,
    posX: numOrNull(l.pos_x),
    posY: numOrNull(l.pos_y),
    anticipoFinanciadoUsd: numOrNull(l.anticipo_financiado_usd),
    cuotasFinanciado: numOrNull(l.cuotas_financiado),
    valorCuotaFinanciadoUsd: numOrNull(l.valor_cuota_financiado_usd),
  }));
}

/** Todos los lotes de todos los proyectos (para selectores que cruzan desarrollos, ej. carga manual de clientes). */
export async function getLotesAdminTodos(): Promise<Lote[]> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return [];

  // Supabase devuelve como máximo 1000 filas por consulta: entre todos los
  // desarrollos hay más lotes que eso, así que se traen por páginas (si no,
  // los lotes de los últimos barrios quedaban afuera del CRM).
  const PAGINA = 1000;
  const data: Record<string, unknown>[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data: pagina, error } = await supabase
      .from("lotes")
      .select("*")
      .order("manzana")
      .order("numero")
      .order("id")
      .range(desde, desde + PAGINA - 1);
    if (error) return [];
    data.push(...(pagina ?? []));
    if (!pagina || pagina.length < PAGINA) break;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data as any[]).map((l) => ({
    id: l.id,
    proyectoId: l.proyecto_id,
    nombre: l.nombre,
    manzana: l.manzana,
    numero: l.numero,
    superficieM2: Number(l.superficie_m2),
    dimensiones: l.dimensiones,
    precioUsd: Number(l.precio_usd),
    estado: l.estado,
    destacado: l.destacado,
    posX: numOrNull(l.pos_x),
    posY: numOrNull(l.pos_y),
    anticipoFinanciadoUsd: numOrNull(l.anticipo_financiado_usd),
    cuotasFinanciado: numOrNull(l.cuotas_financiado),
    valorCuotaFinanciadoUsd: numOrNull(l.valor_cuota_financiado_usd),
  }));
}

export async function getGaleriaAdmin(proyectoId: string): Promise<ItemGaleria[]> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return [];

  const { data, error } = await supabase.from("galeria").select("*").eq("proyecto_id", proyectoId).order("orden");
  if (error || !data) return [];

  return data.map((g) => ({ id: g.id, proyectoId: g.proyecto_id, categoria: g.categoria, url: g.url, titulo: g.titulo }));
}

export async function getProgresoAdmin(proyectoId: string): Promise<ProgresoItem[]> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("progreso_desarrollo")
    .select("*")
    .eq("proyecto_id", proyectoId)
    .order("orden");
  if (error || !data) return [];

  return data.map((p) => ({ id: p.id, proyectoId: p.proyecto_id, etapa: p.etapa, porcentaje: Number(p.porcentaje) }));
}

export async function getFinanciacionAdmin(proyectoId: string): Promise<ConfigFinanciacion> {
  const supabase = await getSupabaseServerClient();
  const fallback: ConfigFinanciacion = {
    anticipoMinimoPct: 20,
    anticipoMaximoPct: 50,
    cuotasOpciones: [12, 24, 36, 48, 60],
    interesAnualPct: 6,
    planesFijos: [],
  };
  if (!supabase) return fallback;

  const { data, error } = await supabase
    .from("financiacion_config")
    .select("*")
    .eq("proyecto_id", proyectoId)
    .maybeSingle();
  if (error || !data) return fallback;

  return {
    anticipoMinimoPct: Number(data.anticipo_minimo_pct),
    anticipoMaximoPct: Number(data.anticipo_maximo_pct),
    cuotasOpciones: data.cuotas_opciones,
    interesAnualPct: Number(data.interes_anual_pct),
    planesFijos: (data.planes_fijos ?? []) as ConfigFinanciacion["planesFijos"],
  };
}

export async function getComboLotesAdmin(proyectoId: string): Promise<ComboLotes> {
  const fallback: ComboLotes = {
    proyectoId,
    label1Lote: "1 lote",
    precio1LoteUsd: null,
    label2Lotes: "2 lotes juntos",
    precio2LotesUsd: null,
    label3Lotes: "3 lotes juntos",
    precio3LotesUsd: null,
    beneficio1: "Escritura garantizada",
    beneficio2: null,
    beneficio3: null,
  };
  const supabase = await getSupabaseServerClient();
  if (!supabase) return fallback;

  const { data, error } = await supabase.from("combos_lotes").select("*").eq("proyecto_id", proyectoId).maybeSingle();
  if (error || !data) return fallback;

  return {
    proyectoId,
    label1Lote: data.label_1_lote ?? "1 lote",
    precio1LoteUsd: numOrNull(data.precio_1_lote_usd),
    label2Lotes: data.label_2_lotes ?? "2 lotes juntos",
    precio2LotesUsd: numOrNull(data.precio_2_lotes_usd),
    label3Lotes: data.label_3_lotes ?? "3 lotes juntos",
    precio3LotesUsd: numOrNull(data.precio_3_lotes_usd),
    beneficio1: data.beneficio_1 ?? null,
    beneficio2: data.beneficio_2 ?? null,
    beneficio3: data.beneficio_3 ?? null,
  };
}

export async function getPromocionesAdmin(proyectoId: string): Promise<Promocion[]> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("promociones")
    .select("*")
    .eq("proyecto_id", proyectoId)
    .order("creado_en", { ascending: false });
  if (error || !data) return [];

  return data.map((p) => ({
    id: p.id,
    proyectoId: p.proyecto_id,
    activa: p.activa,
    titulo: p.titulo,
    bajada: p.bajada,
    fechaFin: p.fecha_fin,
  }));
}

export async function getBannersAdmin(): Promise<Banner[]> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return [];

  const { data, error } = await supabase.from("banners").select("*").order("orden");
  if (error || !data) return [];

  return data.map((b) => ({
    id: b.id,
    proyectoId: b.proyecto_id,
    titulo: b.titulo,
    imagenUrl: b.imagen_url,
    linkUrl: b.link_url,
    activo: b.activo,
  }));
}

export async function getTestimoniosAdmin(): Promise<Testimonio[]> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return [];

  const { data, error } = await supabase.from("testimonios").select("*").order("orden");
  if (error || !data) return [];

  return data.map((t) => ({
    id: t.id,
    proyectoId: t.proyecto_id,
    nombre: t.nombre,
    ubicacion: t.ubicacion ?? "",
    foto: t.foto ?? "",
    comentario: t.comentario,
    estrellas: t.estrellas,
  }));
}

export async function getFaqsAdmin(): Promise<FaqItem[]> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return [];

  const { data, error } = await supabase.from("faqs").select("*").order("orden");
  if (error || !data) return [];

  return data.map((f) => ({ id: f.id, proyectoId: f.proyecto_id, pregunta: f.pregunta, respuesta: f.respuesta }));
}

export async function getNovedadesAdmin(): Promise<Novedad[]> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return [];

  const { data, error } = await supabase.from("novedades").select("*").order("creado_en", { ascending: false });
  if (error || !data) return [];

  return data.map((n) => ({
    id: n.id,
    proyectoId: n.proyecto_id,
    titulo: n.titulo,
    contenido: n.contenido,
    publicado: n.publicado,
    creadoEn: n.creado_en,
  }));
}

export async function getLeads(): Promise<Lead[]> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return [];

  const baseSelect =
    "*, proyectos(nombre), lotes(nombre, numero, manzana, superficie_m2), perfiles(nombre, email), lead_lotes(lotes(id, manzana, numero, superficie_m2, nombre))";

  let { data, error } = await supabase
    .from("leads")
    .select(`${baseSelect}, cuotas(pagada, vencimiento)`)
    .order("creado_en", { ascending: false });

  if (error) {
    // La tabla "cuotas" es reciente: si todavía no se corrió su migración en este
    // entorno, este join rompe la consulta entera y antes hacía desaparecer TODO
    // el CRM. Reintentamos sin cuotas para que los leads se sigan viendo igual.
    console.error("Fallo el join con cuotas en getLeads(), reintentando sin él", error);
    ({ data, error } = await supabase.from("leads").select(baseSelect).order("creado_en", { ascending: false }));
  }
  if (error || !data) return [];

  // Fichas que llegaron desde la misma IP (posibles consultas falsas o duplicadas).
  const fichasPorIp = new Map<string, { id: string; nombre: string; fecha: string }[]>();
  for (const l of data) {
    const ip = l.ip as string | null;
    if (!ip || ip === "Asistente de IA") continue;
    fichasPorIp.set(ip, [
      ...(fichasPorIp.get(ip) ?? []),
      { id: l.id as string, nombre: `${l.nombre ?? ""} ${l.apellido ?? ""}`.trim(), fecha: String(l.creado_en).slice(0, 10) },
    ]);
  }

  const titulosPropiedad = new Map<string, string>();
  const idsPropiedad = [...new Set(data.map((l) => l.propiedad_id as string | null).filter((x): x is string => !!x))];
  if (idsPropiedad.length) {
    const { data: props } = await supabase.from("propiedades").select("id, titulo").in("id", idsPropiedad);
    for (const pr of props ?? []) titulosPropiedad.set(pr.id as string, pr.titulo as string);
  }

  // Visitas agendadas por persona (mail o teléfono) y bloqueos de agenda.
  const visitasPorMail = new Map<string, number>();
  const hoyAr = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
  const proximaPor = new Map<string, string>();
  const ultimaPor = new Map<string, string>();
  const visitasActivasPor = new Map<string, { id: string; fecha: string; horario: string; estado: EstadoVisita }[]>();
  const visitasPorTel = new Map<string, number>();
  const bloqueadosMail = new Set<string>();
  const bloqueadosTel = new Set<string>();
  const honorariosReservaPor = new Map<string, HonorariosReserva>();
  const adminDb = await getSupabaseAdminClient();
  if (adminDb) {
    const [{ data: vs }, { data: bl }, { data: rs }] = await Promise.all([
      adminDb.from("visitas").select("id, lead_id, email, telefono, fecha, horario, estado").limit(20000),
      adminDb.from("agenda_bloqueos").select("email, telefono_norm"),
      adminDb
        .from("doc_emitidos")
        .select("lead_id, numero, datos")
        .eq("tipo", "reserva")
        .in("estado", ESTADOS_RESERVA_VIGENTE)
        .not("lead_id", "is", null)
        .order("emitido_en", { ascending: false }),
    ]);
    // Vale la última reserva vigente de cada cliente.
    const conReserva = new Set<string>();
    for (const r of rs ?? []) {
      const id = r.lead_id as string;
      if (conReserva.has(id)) continue;
      conReserva.add(id);
      const h = honorariosDeReserva(r.numero as string, r.datos as DatosReserva);
      if (h) honorariosReservaPor.set(id, h);
    }
    for (const v of vs ?? []) {
      const m = String(v.email ?? "").trim().toLowerCase();
      const t = normalizarTelefono(v.telefono as string);
      if (v.estado !== "cancelada" && v.fecha) {
        const cuando = `${v.fecha} ${v.horario ?? ""}`.trim();
        const futura = String(v.fecha) >= hoyAr;
        const mapa = futura ? proximaPor : ultimaPor;
        const claves = [v.lead_id ? `id:${v.lead_id}` : null, m ? `m:${m}` : null, t.length >= 8 ? `t:${t}` : null].filter(Boolean) as string[];
        for (const k of claves) {
          const prev = mapa.get(k);
          if (!prev || (futura ? cuando < prev : cuando > prev)) mapa.set(k, cuando);
        }
      }
      if ((v.estado === "pendiente" || v.estado === "confirmada") && String(v.fecha) >= hoyAr) {
        const item = { id: v.id as string, fecha: v.fecha as string, horario: v.horario as string, estado: v.estado as EstadoVisita };
        const claves = [v.lead_id ? `id:${v.lead_id}` : null, m ? `m:${m}` : null, t.length >= 8 ? `t:${t}` : null].filter(Boolean) as string[];
        for (const k of claves) visitasActivasPor.set(k, [...(visitasActivasPor.get(k) ?? []), item]);
      }
      if (m) visitasPorMail.set(m, (visitasPorMail.get(m) ?? 0) + 1);
      else if (t) visitasPorTel.set(t, (visitasPorTel.get(t) ?? 0) + 1);
    }
    for (const b of bl ?? []) {
      if (b.email) bloqueadosMail.add(String(b.email).toLowerCase());
      if (b.telefono_norm) bloqueadosTel.add(String(b.telefono_norm));
    }
  }

  return data.map((l) => {
    const mailLead = String(l.email ?? "").trim().toLowerCase();
    const telLead = normalizarTelefono(l.telefono as string);
    const lotesOperacion = (
      (l.lead_lotes ?? []) as unknown as {
        lotes: { id: string; manzana: string; numero: string; superficie_m2: number; nombre: string } | null;
      }[]
    )
      .map((ll) => ll.lotes)
      .filter((lo): lo is NonNullable<typeof lo> => lo !== null);

    const loteSingular = l.lotes as unknown as {
      nombre: string;
      numero: string;
      manzana: string;
      superficie_m2: number;
    } | null;

    const lotes: LoteDeLead[] =
      lotesOperacion.length > 0
        ? lotesOperacion.map((lo) => ({
            id: lo.id,
            manzana: lo.manzana,
            numero: lo.numero,
            superficieM2: lo.superficie_m2,
            nombre: lo.nombre,
          }))
        : loteSingular && l.lote_id
          ? [
              {
                id: l.lote_id,
                manzana: loteSingular.manzana,
                numero: loteSingular.numero,
                superficieM2: loteSingular.superficie_m2,
                nombre: loteSingular.nombre,
              },
            ]
          : [];

    return {
    id: l.id,
    creadoEn: l.creado_en,
    actualizadoEn: l.actualizado_en,
    tipo: l.tipo,
    proyectoId: l.proyecto_id,
    proyectoNombre: (l.proyectos as { nombre: string } | null)?.nombre ?? l.proyecto_manual ?? undefined,
    proyectoManual: (l.proyecto_manual as string | null) ?? null,
    propiedadId: (l.propiedad_id as string | null) ?? null,
    propiedadTitulo: l.propiedad_id ? titulosPropiedad.get(l.propiedad_id as string) : undefined,
    loteId: l.lote_id,
    loteNombre: lotes[0]?.nombre ?? (l.lote_manual ? `Lote ${l.lote_manual}` : undefined),
    loteManual: (l.lote_manual as string | null) ?? null,
    loteNumero: lotes.length > 1 ? lotes.map((x) => x.numero).join(", ") : lotes[0]?.numero ?? l.lote_manual ?? undefined,
    lotes,
    nombre: l.nombre,
    apellido: l.apellido ?? undefined,
    dni: l.dni ?? undefined,
    email: l.email,
    telefono: l.telefono,
    mensaje: l.mensaje ?? undefined,
    manzana: l.manzana ?? undefined,
    partidoCodigo: (l.partido_codigo as string | null) ?? null,
    partida: (l.partida as string | null) ?? null,
    barrio: (l.barrio as string | null) ?? null,
    observaciones: l.observaciones ?? "",
    estado: l.estado,
    asignadoA: l.asignado_a,
    asignadoNombre: (l.perfiles as { nombre: string; email: string } | null)?.nombre,
    fechaNacimiento: l.fecha_nacimiento ?? null,
    numeroTransaccion: l.numero_transaccion ?? null,
    importeCobrado: numOrNull(l.importe_cobrado),
    sexo: l.sexo ?? null,
    fechaFirmaEscribania: l.fecha_firma_escribania ?? null,
    horarioFirmaEscribania: l.horario_firma_escribania ?? null,
    firmaLinkVence: (l.firma_link_vence as string | null) ?? null,
    firmaElegidaEn: (l.firma_elegida_en as string | null) ?? null,
    comisionUsd: numOrNull(l.comision_usd),
    honorariosUsd: numOrNull(l.honorarios_usd),
    honorariosArs: numOrNull(l.honorarios_ars),
    honorariosReserva: honorariosReservaPor.get(l.id as string) ?? null,
    gastosArs: numOrNull(l.gastos_ars),
    pagoConfirmadoEn: l.pago_confirmado_en ?? null,
    pagoMercadopagoId: l.pago_mercadopago_id ?? null,
    origen: (l.origen as string | null) ?? null,
    utmCampaign: (l.utm_campaign as string | null) ?? null,
    ip: (l.ip as string | null) ?? null,
    ubicacion: (l.ubicacion as string | null) ?? null,
    dispositivo: (l.dispositivo as string | null) ?? null,
    mismaIp: l.ip ? (fichasPorIp.get(l.ip as string) ?? []).filter((x) => x.id !== l.id).map(({ nombre, fecha }) => ({ nombre, fecha })) : [],
    consultasUnificadas: Number(l.consultas_unificadas ?? 0),
    visitasAgendadas: (mailLead ? visitasPorMail.get(mailLead) ?? 0 : 0) + (telLead ? visitasPorTel.get(telLead) ?? 0 : 0),
    agendaBloqueada: (!!mailLead && bloqueadosMail.has(mailLead)) || (telLead.length >= 8 && bloqueadosTel.has(telLead)),
    ...(() => {
      const claves = [`id:${l.id}`, mailLead ? `m:${mailLead}` : "", telLead.length >= 8 ? `t:${telLead}` : ""].filter(Boolean);
      const prox = claves.map((k) => proximaPor.get(k)).filter((x): x is string => !!x).sort()[0] ?? null;
      const ult = claves.map((k) => ultimaPor.get(k)).filter((x): x is string => !!x).sort().pop() ?? null;
      return { proximaVisita: prox, ultimaVisita: ult };
    })(),
    visitasActivas: (() => {
      const vistas = new Map<string, { id: string; fecha: string; horario: string; estado: EstadoVisita }>();
      for (const k of [`id:${l.id}`, mailLead ? `m:${mailLead}` : "", telLead.length >= 8 ? `t:${telLead}` : ""])
        for (const v of (k && visitasActivasPor.get(k)) || []) vistas.set(v.id, v);
      return [...vistas.values()].sort((a, b) => `${a.fecha} ${a.horario}`.localeCompare(`${b.fecha} ${b.horario}`));
    })(),
    busqueda: {
      presupuestoUsd: numOrNull(l.busqueda_presupuesto_usd),
      zona: (l.busqueda_zona as string | null) ?? null,
      pago: (l.busqueda_pago as "contado" | "cuotas" | "ambas" | null) ?? null,
      anticipo: (l.busqueda_anticipo as "si" | "no" | null) ?? null,
      notas: (l.busqueda_notas as string | null) ?? null,
    },
    medioPagoSena: (l.medio_pago_sena as MedioPago | null) ?? null,
    documentosEntregados: (l.documentos_entregados as string[] | null) ?? [],
    formaPago: (l.forma_pago as "contado" | "financiado" | null) ?? "contado",
    planFinanciacion: (l.plan_financiacion as Lead["planFinanciacion"]) ?? null,
    linkPagoSena: l.link_pago_sena ?? null,
    ...(() => {
      const cs = (l.cuotas ?? []) as { pagada: boolean; vencimiento: string }[];
      const hoyIso = new Date().toISOString().slice(0, 10);
      const pendientes = cs.filter((c) => !c.pagada);
      return {
        cantidadCuotas: cs.length,
        cuotasPagadas: cs.length - pendientes.length,
        cuotasEnMora: pendientes.filter((c) => c.vencimiento < hoyIso).length,
        proximoVencimientoCuota: pendientes.sort((a, b) => a.vencimiento.localeCompare(b.vencimiento))[0]?.vencimiento ?? null,
      };
    })(),
    };
  });
}

/** Todas las cuotas de clientes financiados, con los datos del cliente embebidos
 * y los días de atraso ya calculados, para el panel de Cobranzas. */
/**
 * Clientes financiados para el panel de Cobranzas. A diferencia de la versión
 * anterior (que solo miraba la tabla `cuotas`), esto arranca de los leads
 * financiados: así un cliente aparece apenas paga la seña, aunque todavía no se
 * hayan generado sus cuotas (eso pasa recién cuando se pacta la fecha de la
 * primera cuota en el CRM) — antes quedaba invisible en Cobranzas hasta ese paso.
 */
export async function getClientesCobranzasAdmin(): Promise<ClienteCobranzas[]> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("leads")
    .select(
      `id, nombre, apellido, email, telefono, manzana, proyecto_manual, lote_manual, plan_financiacion,
       importe_cobrado, numero_transaccion, medio_pago_sena, pago_confirmado_en,
       proyectos(nombre, desarrolladora),
       lead_lotes(lotes(id, manzana, numero, superficie_m2, nombre)),
       cuotas(id, numero, monto_usd, vencimiento, pagada, pagado_en, monto_pagado_usd, medio_pago)`
    )
    .eq("forma_pago", "financiado")
    .is("operacion_anulada_en", null);
  if (error || !data) return [];

  // Pagos en pesos de cuotas en dólares (consulta aparte: si no se corrió
  // sql-cuotas-pesos.sql, Cobranzas sigue funcionando sin estos datos).
  const pagosPesos = new Map<string, { ars: number | null; cot: number | null }>();
  const { data: pp } = await supabase.from("cuotas").select("id, monto_pagado_ars, cotizacion").not("monto_pagado_ars", "is", null);
  for (const p of (pp ?? []) as { id: string; monto_pagado_ars: unknown; cotizacion: unknown }[]) {
    pagosPesos.set(p.id, { ars: numOrNull(p.monto_pagado_ars), cot: numOrNull(p.cotizacion) });
  }

  // Honorarios de cobranza en una consulta aparte: si todavía no se corrió
  // sql-honorarios-cobranza.sql, Cobranzas sigue funcionando igual (sin honorarios).
  const honorarios = new Map<string, { monto: number | null; moneda: MonedaHonorario; facturar: boolean }>();
  const { data: hon } = await supabase
    .from("leads")
    .select("id, honorario_cobranza, honorario_cobranza_moneda, facturar_honorario")
    .eq("forma_pago", "financiado");
  for (const h of (hon ?? []) as { id: string; honorario_cobranza: unknown; honorario_cobranza_moneda: string | null; facturar_honorario?: boolean | null }[]) {
    honorarios.set(h.id, {
      monto: numOrNull(h.honorario_cobranza),
      moneda: h.honorario_cobranza_moneda === "ARS" ? "ARS" : "USD",
      facturar: h.facturar_honorario !== false,
    });
  }

  const tokens = new Map<string, string>();
  const { data: tk } = await supabase.from("leads").select("id, portal_token").eq("forma_pago", "financiado");
  for (const t of (tk ?? []) as { id: string; portal_token: string | null }[]) if (t.portal_token) tokens.set(t.id, t.portal_token);

  const hoyIso = new Date().toISOString().slice(0, 10);

  return data
    .map((l) => {
      const lotes: LoteDeLead[] = (
        (l.lead_lotes ?? []) as unknown as {
          lotes: { id: string; manzana: string; numero: string; superficie_m2: number; nombre: string } | null;
        }[]
      )
        .map((ll) => ll.lotes)
        .filter((lo): lo is NonNullable<typeof lo> => lo !== null)
        .map((lo) => ({ id: lo.id, manzana: lo.manzana, numero: lo.numero, superficieM2: lo.superficie_m2, nombre: lo.nombre }));
      if (!lotes.length && l.lote_manual)
        lotes.push({ id: `manual-${l.id}`, manzana: l.manzana ?? "", numero: l.lote_manual, superficieM2: 0, nombre: `Lote ${l.lote_manual}` });

      const cuotas: Cuota[] = (
        (l.cuotas ?? []) as unknown as {
          id: string;
          numero: number;
          monto_usd: number;
          vencimiento: string;
          pagada: boolean;
          pagado_en: string | null;
          monto_pagado_usd: number | null;
          medio_pago: string | null;
        }[]
      )
        .map((c) => ({
          id: c.id,
          leadId: l.id,
          numero: c.numero,
          montoUsd: Number(c.monto_usd),
          vencimiento: c.vencimiento,
          pagada: c.pagada,
          pagadoEn: c.pagado_en ?? null,
          montoPagadoUsd: numOrNull(c.monto_pagado_usd),
          medioPago: (c.medio_pago as MedioPago | null) ?? null,
          moneda: (l.plan_financiacion as PlanFinanciacionFijo | null)?.moneda === "ARS" ? ("ARS" as const) : ("USD" as const),
          montoPagadoArs: pagosPesos.get(c.id)?.ars ?? null,
          cotizacion: pagosPesos.get(c.id)?.cot ?? null,
          diasMora:
            !c.pagada && c.vencimiento < hoyIso
              ? Math.floor((Date.now() - new Date(`${c.vencimiento}T00:00:00`).getTime()) / (1000 * 60 * 60 * 24))
              : 0,
        }))
        .sort((a, b) => a.numero - b.numero);

      const cliente: ClienteCobranzas = {
        leadId: l.id,
        nombre: l.nombre,
        apellido: l.apellido ?? undefined,
        email: l.email,
        telefono: l.telefono,
        proyectoNombre: (l.proyectos as unknown as { nombre: string } | null)?.nombre ?? l.proyecto_manual ?? undefined,
        desarrolladora: (l.proyectos as unknown as { desarrolladora?: string | null } | null)?.desarrolladora ?? null,
        manzana: l.manzana ?? undefined,
        lotes,
        planFinanciacion: (l.plan_financiacion as PlanFinanciacionFijo | null) ?? null,
        senaImporteArs: numOrNull(l.importe_cobrado),
        senaMedioPago: (l.medio_pago_sena as MedioPago | null) ?? null,
        senaNumeroTransaccion: l.numero_transaccion ?? null,
        senaPagoConfirmadoEn: l.pago_confirmado_en ?? null,
        honorarioCobranza: honorarios.get(l.id)?.monto ?? null,
        honorarioCobranzaMoneda: honorarios.get(l.id)?.moneda ?? "USD",
        facturarHonorario: honorarios.get(l.id)?.facturar ?? true,
        linkPortal: linkMisCuotas(tokens.get(l.id)),
        cuotas,
      };
      return cliente;
    })
    .filter(
      (c) =>
        c.cuotas.length > 0 ||
        c.senaImporteArs !== null ||
        c.senaNumeroTransaccion !== null ||
        c.senaPagoConfirmadoEn !== null
    )
    .sort((a, b) => (a.cuotas[0]?.vencimiento ?? "9999-99").localeCompare(b.cuotas[0]?.vencimiento ?? "9999-99"));
}

export async function getVisitas(): Promise<Visita[]> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("visitas")
    .select("*, proyectos(nombre)")
    .order("fecha", { ascending: true });
  if (error || !data) return [];

  return data.map((v) => ({
    id: v.id,
    creadoEn: v.creado_en,
    leadId: v.lead_id,
    proyectoId: v.proyecto_id,
    proyectoNombre: (v.proyectos as { nombre: string } | null)?.nombre,
    nombre: v.nombre,
    email: v.email,
    telefono: v.telefono,
    fecha: v.fecha,
    horario: v.horario,
    estado: v.estado,
    googleEventId: v.google_event_id,
    ip: v.ip ?? null,
    ubicacion: v.ubicacion ?? null,
    dispositivo: v.dispositivo ?? null,
  }));
}

export async function getPerfiles(): Promise<Perfil[]> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return [];

  const { data, error } = await supabase.from("perfiles").select("*").order("creado_en");
  if (error || !data) return [];

  return data.map((p) => ({
    id: p.id,
    email: p.email,
    nombre: p.nombre,
    rol: p.rol,
    activo: p.activo,
    creadoEn: p.creado_en,
  }));
}

export async function getActividadLog(limite = 100): Promise<ActividadLog[]> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("actividad_log")
    .select("*")
    .order("creado_en", { ascending: false })
    .limit(limite);
  if (error || !data) return [];

  return data.map((a) => ({
    id: a.id,
    creadoEn: a.creado_en,
    usuarioEmail: a.usuario_email,
    accion: a.accion,
    entidad: a.entidad,
    entidadId: a.entidad_id,
    detalle: a.detalle,
  }));
}

export async function getGastosAdmin(): Promise<Gasto[]> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("gastos")
    .select("*, proyectos(nombre)")
    .order("fecha", { ascending: false });
  if (error || !data) return [];

  return data.map((g) => ({
    id: g.id,
    proyectoId: g.proyecto_id,
    proyectoNombre: (g.proyectos as { nombre: string } | null)?.nombre,
    fecha: g.fecha,
    concepto: g.concepto,
    categoria: g.categoria,
    montoArs: numOrNull(g.monto_ars) ?? 0,
    creadoEn: g.creado_en,
  }));
}
