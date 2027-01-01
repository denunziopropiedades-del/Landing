export type DistanciaAcceso = {
  destino: string;
  tiempo: string;
};

export type Beneficio = {
  icono: string;
  titulo: string;
};

/** "revisor": acceso de demostración (p. ej. revisores de Meta): solo Mensajes y Plantillas del número de prueba. */
export type Rol = "administrador" | "vendedor" | "supervisor" | "revisor";

export type Perfil = {
  id: string;
  email: string;
  nombre: string | null;
  rol: Rol;
  activo: boolean;
  creadoEn: string;
};

export type Proyecto = {
  id: string;
  nombre: string;
  slug: string;
  descripcion: string;
  ubicacion: string;
  ubicacionMapsUrl: string | null;
  metaDescripcion: string | null;
  imagenPortada: string | null;
  publicado: boolean;
  destacado: boolean;
  whatsappNumero: string | null;
  orden: number;
  celdaAnchoPct: number | null;
  celdaAltoPct: number | null;
  /** Si es false, la web del desarrollo no muestra precios (se consultan por WhatsApp). */
  mostrarPrecios?: boolean;
  /** Datos de la escribanía asignada a este proyecto, para el mail de firma al cliente. */
  escribaniaNombre?: string | null;
  escribaniaDireccion?: string | null;
  escribaniaMapsUrl?: string | null;
  escribaniaInstrucciones?: string | null;
  /** Documentación que hay que llevar a la firma, específica de este proyecto. */
  documentosRequeridos?: string[];
};

export type EstadoLote = "disponible" | "reservado" | "vendido" | "no_disponible";

export type Lote = {
  id: string;
  proyectoId: string;
  nombre: string;
  manzana: string;
  numero: string;
  superficieM2: number;
  dimensiones: string;
  precioUsd: number;
  estado: EstadoLote;
  destacado: boolean;
  posX: number | null;
  posY: number | null;
  /** Plan de financiación fijo (anticipo + cuotas en USD). Si no está cargado, se usa la calculadora por porcentaje. */
  anticipoFinanciadoUsd: number | null;
  cuotasFinanciado: number | null;
  valorCuotaFinanciadoUsd: number | null;
};

/** Agrupación comercial de lotes por tipología (para las tarjetas de la landing). */
export type LoteTipo = {
  nombre: string;
  superficieM2: number;
  dimensiones: string;
  precioUsd: number;
  disponibles: number;
  destacado: boolean;
  anticipoFinanciadoUsd: number | null;
  cuotasFinanciado: number | null;
  valorCuotaFinanciadoUsd: number | null;
};

/** Precio por comprar 1, 2 o 3 lotes contiguos juntos en una misma operación. */
export type ComboLotes = {
  proyectoId: string;
  label1Lote: string;
  precio1LoteUsd: number | null;
  label2Lotes: string;
  precio2LotesUsd: number | null;
  label3Lotes: string;
  precio3LotesUsd: number | null;
  beneficio1: string | null;
  beneficio2: string | null;
  beneficio3: string | null;
};

export type Banner = {
  id: string;
  proyectoId: string | null;
  titulo: string;
  imagenUrl: string;
  linkUrl: string | null;
  activo: boolean;
};

export type Promocion = {
  id: string;
  proyectoId: string;
  activa: boolean;
  titulo: string;
  bajada: string;
  fechaFin: string;
};

export type PlanFinanciacionFijo = {
  /** Montos en la moneda del plan (por compatibilidad los campos se llaman "Usd"). */
  anticipoUsd: number;
  cuotas: number;
  valorCuotaUsd: number;
  /** Moneda de las cuotas; sin dato = USD. */
  moneda?: MonedaHonorario;
  /** Moneda del anticipo; sin dato = la misma que las cuotas. */
  monedaAnticipo?: MonedaHonorario;
};

export type ConfigFinanciacion = {
  anticipoMinimoPct: number;
  anticipoMaximoPct: number;
  cuotasOpciones: number[];
  interesAnualPct: number;
  /** Hasta 3 planes de financiación a monto fijo en USD (ej. "anticipo $X, 6 cuotas
   * de $Y"), independientes del simulador por porcentaje de arriba. */
  planesFijos: PlanFinanciacionFijo[];
};

export type ItemGaleria = {
  id: string;
  proyectoId: string;
  categoria: "fotos" | "videos" | "drone" | "plano" | "masterplan";
  url: string;
  titulo: string;
};

export type ProgresoItem = {
  id: string;
  proyectoId: string;
  etapa: string;
  porcentaje: number;
};

export type Testimonio = {
  id: string;
  proyectoId: string | null;
  nombre: string;
  ubicacion: string;
  foto: string;
  comentario: string;
  estrellas: number;
};

export type FaqItem = {
  id: string;
  proyectoId: string | null;
  pregunta: string;
  respuesta: string;
};

export type SiteTextos = {
  heroTitulo: string;
  heroSubtitulo: string;
  whatsappNumero: string;
  whatsappMensajeDefault: string;
  telefonoOficina: string;
  email: string;
  instagram: string;
  facebook: string;
  youtube: string;
};

export type EstadoLead =
  | "nuevo"
  | "contactado"
  | "visita_programada"
  | "visita_realizada"
  | "reservado"
  | "pago_confirmado"
  | "pendiente_firma_escribania"
  | "firmado_escribania"
  | "vendido"
  | "descartado";

/** Datos resumidos de un lote vinculado a un lead, para operaciones de 1 a 3 lotes. */
export type LoteDeLead = {
  id: string;
  manzana: string;
  numero: string;
  superficieM2: number;
  nombre: string;
};

export type Lead = {
  id: string;
  creadoEn: string;
  actualizadoEn: string;
  tipo: "reserva" | "contacto" | "meta" | "manual" | "visita";
  proyectoId: string | null;
  proyectoNombre?: string;
  /** Propiedad (venta, alquiler, campo…) que le interesa, en vez de un desarrollo. */
  propiedadId?: string | null;
  propiedadTitulo?: string;
  loteId: string | null;
  loteNombre?: string;
  loteNumero?: string;
  /** Todos los lotes de la operación (1 a 3). Para leads viejos de un solo lote, tiene 1 elemento. */
  lotes: LoteDeLead[];
  nombre: string;
  apellido?: string;
  dni?: string;
  email: string;
  telefono: string;
  mensaje?: string;
  manzana?: string;
  /** Código de municipio de ARBA ("129" = Presidente Perón) y número de partida inmobiliaria. */
  partidoCodigo?: string | null;
  partida?: string | null;
  /** Proyecto y lote escritos a mano, cuando no están cargados en la web. */
  proyectoManual?: string | null;
  loteManual?: string | null;
  /** Barrio escrito a mano. */
  barrio?: string | null;
  observaciones: string;
  estado: EstadoLead;
  asignadoA: string | null;
  asignadoNombre?: string;
  fechaNacimiento?: string | null;
  numeroTransaccion?: string | null;
  importeCobrado?: number | null;
  medioPagoSena?: MedioPago | null;
  sexo?: "M" | "F" | null;
  fechaFirmaEscribania?: string | null;
  /** Link para que el cliente elija la firma: vencimiento y cuándo eligió. */
  firmaLinkVence?: string | null;
  firmaElegidaEn?: string | null;
  horarioFirmaEscribania?: string | null;
  comisionUsd?: number | null;
  honorariosUsd?: number | null;
  honorariosArs?: number | null;
  /** Honorarios que figuran en la última seña/reserva vigente del cliente (% sobre el total de la operación). */
  honorariosReserva?: HonorariosReserva | null;
  gastosArs?: number | null;
  pagoConfirmadoEn?: string | null;
  pagoMercadopagoId?: string | null;
  /** Documentación (del listado requerido del proyecto) que este cliente ya entregó. */
  documentosEntregados?: string[];
  formaPago?: "contado" | "financiado";
  /** Copia del plan fijo elegido al reservar (no cambia si el plan del proyecto se edita después). */
  planFinanciacion?: PlanFinanciacionFijo | null;
  /** Resumen del cuotario de este lead, para mostrar en la tarjeta del CRM sin ir a Cobranzas. */
  cantidadCuotas?: number;
  cuotasPagadas?: number;
  cuotasEnMora?: number;
  proximoVencimientoCuota?: string | null;
  /** Link de pago de la seña (Mercado Pago) generado al reservar, para reenviarlo por WhatsApp. */
  linkPagoSena?: string | null;
  /** Canal por el que llegó (meta, instagram, google, preventa…) y campaña. */
  origen?: string | null;
  utmCampaign?: string | null;
  /** IP, ubicación aproximada y navegador de quien completó el formulario web. */
  ip?: string | null;
  ubicacion?: string | null;
  dispositivo?: string | null;
  /** Otras fichas que llegaron desde la misma IP. */
  mismaIp?: { nombre: string; fecha: string }[];
  /** Cuántas consultas repetidas de esta persona se sumaron a esta ficha. */
  consultasUnificadas?: number;
  /** Qué busca el cliente, para cruzarlo con los lotes disponibles. */
  busqueda?: BusquedaLead;
  /** Cuántas visitas agendó esta persona (por mail o teléfono), contando todas. */
  visitasAgendadas?: number;
  /** Si está bloqueada para agendar más visitas desde la web. */
  agendaBloqueada?: boolean;
  /** Visitas pendientes o confirmadas de hoy en adelante (para verlas y cancelarlas desde el CRM). */
  visitasActivas?: { id: string; fecha: string; horario: string; estado: EstadoVisita }[];
  /** Próxima visita (hoy en adelante) o, si no tiene, la última que tuvo: "YYYY-MM-DD HH:MM". Para ordenar el CRM. */
  proximaVisita?: string | null;
  ultimaVisita?: string | null;
};

export type BusquedaLead = {
  presupuestoUsd: number | null;
  zona: string | null;
  pago: "contado" | "cuotas" | "ambas" | null;
  anticipo: "si" | "no" | null;
  notas: string | null;
};

export type HonorariosReserva = { numero: string; monto: number; moneda: "USD" | "ARS"; pct: number };

/** Una cuota del cuotario de un cliente financiado. */
export type MedioPago = "transferencia" | "efectivo" | "mercadopago";

export type Cuota = {
  id: string;
  leadId: string;
  numero: number;
  montoUsd: number;
  vencimiento: string;
  pagada: boolean;
  pagadoEn?: string | null;
  montoPagadoUsd?: number | null;
  /** Moneda de la cuota (la del plan del cliente). */
  moneda?: MonedaHonorario;
  /** Cuota en dólares pagada en pesos: pesos recibidos y tipo de cambio. */
  montoPagadoArs?: number | null;
  cotizacion?: number | null;
  medioPago?: MedioPago | null;
  /** Días de atraso respecto de hoy; 0 si está pagada o todavía no venció. */
  diasMora: number;
  lead?: {
    nombre: string;
    apellido?: string;
    email: string;
    telefono: string;
    proyectoNombre?: string;
    manzana?: string;
    lotes: LoteDeLead[];
  };
};

/**
 * Un cliente financiado para el panel de Cobranzas: agrupa sus datos (barrio,
 * manzana/lote, titular, plan elegido, seña abonada) junto con sus cuotas —
 * incluso si todavía no se generaron (para que ya aparezca apenas paga la seña,
 * en vez de recién cuando se cargan las cuotas).
 */
export type ClienteCobranzas = {
  leadId: string;
  nombre: string;
  apellido?: string;
  email: string;
  telefono: string;
  proyectoNombre?: string;
  /** Empresa dueña del loteo (las cuotas son de ella; yo cobro honorarios). */
  desarrolladora?: string | null;
  manzana?: string;
  lotes: LoteDeLead[];
  planFinanciacion: PlanFinanciacionFijo | null;
  senaImporteArs: number | null;
  senaMedioPago: MedioPago | null;
  senaNumeroTransaccion: string | null;
  senaPagoConfirmadoEn: string | null;
  /** Honorarios de gestión de cobranza: monto fijo por cuota que se descuenta de la cuota. */
  honorarioCobranza: number | null;
  honorarioCobranzaMoneda: MonedaHonorario;
  /** false = el honorario se registra pero no se factura en ARCA. */
  facturarHonorario: boolean;
  /** Link personal del cliente a "Mis cuotas". */
  linkPortal?: string | null;
  cuotas: Cuota[];
};

export type MonedaHonorario = "USD" | "ARS";

export type Gasto = {
  id: string;
  proyectoId: string | null;
  proyectoNombre?: string;
  fecha: string;
  concepto: string;
  categoria: string | null;
  montoArs: number;
  creadoEn: string;
};

export type EstadoVisita = "pendiente" | "confirmada" | "cancelada" | "realizada";

export type Visita = {
  id: string;
  creadoEn: string;
  leadId: string | null;
  proyectoId: string | null;
  proyectoNombre?: string;
  nombre: string;
  email: string;
  telefono: string;
  fecha: string;
  horario: string;
  estado: EstadoVisita;
  googleEventId: string | null;
  ip?: string | null;
  ubicacion?: string | null;
  dispositivo?: string | null;
};

export type ActividadLog = {
  id: string;
  creadoEn: string;
  usuarioEmail: string | null;
  accion: string;
  entidad: string;
  entidadId: string | null;
  detalle: Record<string, unknown> | null;
};
