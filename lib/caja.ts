// Gastos y flujo de caja: tipos, categorías y medios de pago.

export type TipoMovimiento = "ingreso" | "gasto" | "extraccion";
export type MonedaCaja = "ARS" | "USD";
export type MedioCaja = "efectivo" | "transferencia" | "mercado_pago" | "tarjeta" | "cheque";

export type MovimientoCaja = {
  id: string;
  fecha: string; // YYYY-MM-DD
  tipo: TipoMovimiento;
  categoria: string;
  monto: number;
  moneda: MonedaCaja;
  medio: MedioCaja | null;
  concepto: string | null;
  notas: string | null;
  proyectoId: string | null;
  proyectoNombre?: string;
  /** Si viene de un cobro del sistema (seña, honorarios): se actualiza solo. */
  automatico: boolean;
  creadoEn: string;
};

export const TIPOS_MOVIMIENTO: { value: TipoMovimiento; label: string }[] = [
  { value: "gasto", label: "Gasto" },
  { value: "ingreso", label: "Ingreso" },
  { value: "extraccion", label: "Extracción bancaria" },
];

export const CATEGORIAS_POR_TIPO: Record<TipoMovimiento, string[]> = {
  gasto: ["Albañiles", "Mercado", "Combustible", "Salidas", "Contador", "Agrimensor", "Abogado", "Otros gastos"],
  ingreso: ["Honorarios", "Señas / Reservas", "Cobranzas", "Alquileres", "Otros ingresos"],
  extraccion: ["Extracción bancaria"],
};

export const MEDIOS_CAJA: { value: MedioCaja; label: string }[] = [
  { value: "efectivo", label: "Efectivo" },
  { value: "transferencia", label: "Transferencia" },
  { value: "mercado_pago", label: "Mercado Pago" },
  { value: "tarjeta", label: "Tarjeta" },
  { value: "cheque", label: "Cheque" },
];

export const labelTipo = (t: string) => TIPOS_MOVIMIENTO.find((x) => x.value === t)?.label ?? t;
export const labelMedio = (m: string | null) => (m ? MEDIOS_CAJA.find((x) => x.value === m)?.label ?? m : "");

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export function mapMovimientoCaja(fila: Record<string, unknown>): MovimientoCaja {
  return {
    id: String(fila.id),
    fecha: String(fila.fecha),
    tipo: fila.tipo as TipoMovimiento,
    categoria: String(fila.categoria ?? ""),
    monto: num(fila.monto),
    moneda: fila.moneda === "USD" ? "USD" : "ARS",
    medio: (fila.medio as MedioCaja | null) ?? null,
    concepto: (fila.concepto as string | null) ?? null,
    notas: (fila.notas as string | null) ?? null,
    proyectoId: (fila.proyecto_id as string | null) ?? null,
    proyectoNombre: (fila.proyectos as { nombre: string } | null)?.nombre,
    automatico: Boolean(fila.origen_ref),
    creadoEn: String(fila.creado_en ?? ""),
  };
}
