type LeadConOperacion = {
  manzana?: unknown;
  proyecto_manual?: unknown;
  lote_manual?: unknown;
  proyectos?: unknown;
  lotes?: unknown;
  lead_lotes?: unknown;
};

/**
 * Proyecto y lote escritos a mano en la ficha del CRM (cuando no están cargados en la web):
 * si el lead no tiene un proyecto o un lote de la lista, usa los escritos a mano en su lugar,
 * para que salgan en reservas, contratos, recibos, pagarés y mails. Los datos de la lista
 * siempre tienen prioridad.
 */
export function conOperacionManual<T extends LeadConOperacion>(l: T): T {
  const sinLote = !l.lotes && !((l.lead_lotes ?? []) as unknown[]).length;
  return {
    ...l,
    ...(!l.proyectos && l.proyecto_manual ? { proyectos: { nombre: l.proyecto_manual } } : {}),
    ...(sinLote && l.lote_manual ? { lotes: { numero: l.lote_manual, manzana: l.manzana ?? null, superficie_m2: null } } : {}),
  };
}
