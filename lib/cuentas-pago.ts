import type { SupabaseClient } from "@supabase/supabase-js";

/** Cuenta bancaria para pagos. proyectoId null = cuenta de De Nunzio; con proyecto = cuenta de la desarrolladora. */
export type CuentaPago = {
  id: string;
  proyectoId: string | null;
  moneda: "USD" | "ARS";
  titular: string;
  banco: string | null;
  cbu: string;
  alias: string | null;
  cuit: string | null;
};

export type CuentasCliente = {
  desarrolloUsd: CuentaPago | null;
  propiaUsd: CuentaPago | null;
  pesos: CuentaPago | null;
};

type Fila = {
  id: string;
  proyecto_id: string | null;
  moneda: string;
  titular: string;
  banco: string | null;
  cbu: string;
  alias: string | null;
  cuit: string | null;
};

export function filaACuenta(f: Fila): CuentaPago {
  return {
    id: f.id,
    proyectoId: f.proyecto_id,
    moneda: f.moneda === "ARS" ? "ARS" : "USD",
    titular: f.titular,
    banco: f.banco,
    cbu: f.cbu,
    alias: f.alias,
    cuit: f.cuit,
  };
}

/** Todas las cuentas cargadas. Si la tabla todavía no existe devuelve null (el panel avisa que falta el SQL). */
export async function listarCuentasPago(admin: SupabaseClient): Promise<CuentaPago[] | null> {
  const { data, error } = await admin.from("cuentas_pago").select("*").order("creado_en");
  if (error) return null;
  return (data as Fila[]).map(filaACuenta);
}

/**
 * Cuentas que ve un cliente en "Mis cuotas": la cuenta en USD de la desarrolladora de su desarrollo,
 * la cuenta en USD de De Nunzio (honorarios) y la cuenta en pesos (la del desarrollo si tiene, si no la de De Nunzio).
 */
export async function cuentasParaCliente(admin: SupabaseClient, proyectoId: string | null): Promise<CuentasCliente> {
  const todas = (await listarCuentasPago(admin)) ?? [];
  const de = (p: string | null, m: "USD" | "ARS") => todas.find((c) => c.proyectoId === p && c.moneda === m) ?? null;
  return {
    desarrolloUsd: proyectoId ? de(proyectoId, "USD") : null,
    propiaUsd: de(null, "USD"),
    pesos: (proyectoId ? de(proyectoId, "ARS") : null) ?? de(null, "ARS"),
  };
}
