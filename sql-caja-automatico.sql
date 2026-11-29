-- Gastos y flujo de caja: ingresos automáticos (señas/reservas, honorarios de ventas,
-- honorarios de gestión de cobranza y de administración de alquileres).
-- origen_ref identifica el cobro de origen, para actualizarlo o borrarlo sin duplicar.

alter table caja_movimientos add column if not exists origen_ref text;
alter table caja_movimientos add column if not exists lead_id uuid references leads(id) on delete set null;
create unique index if not exists caja_movimientos_origen_ref_key on caja_movimientos (origen_ref);

-- Carga inicial de lo que ya estaba cobrado en el sistema (no duplica si se corre de nuevo).

-- Señas / reservas en pesos cargadas en las fichas del CRM
insert into caja_movimientos (fecha, tipo, categoria, monto, moneda, medio, concepto, lead_id, proyecto_id, origen_ref)
select coalesce((l.pago_confirmado_en at time zone 'America/Argentina/Buenos_Aires')::date, (l.actualizado_en at time zone 'America/Argentina/Buenos_Aires')::date),
       'ingreso', 'Señas / Reservas', l.importe_cobrado, 'ARS',
       case lower(coalesce(l.medio_pago_sena, '')) when 'mercadopago' then 'mercado_pago' when 'transferencia' then 'transferencia' when 'efectivo' then 'efectivo' else null end,
       left(concat_ws(' · ', 'Seña / reserva', nullif(trim(concat(l.nombre, ' ', l.apellido)), ''), p.nombre, case when l.manzana is not null then 'Mz. ' || l.manzana end), 300),
       l.id, l.proyecto_id, 'sena-lead:' || l.id
from leads l left join proyectos p on p.id = l.proyecto_id
where l.importe_cobrado > 0
on conflict (origen_ref) do nothing;

-- Honorarios de ventas (USD y ARS) de las fichas del CRM
insert into caja_movimientos (fecha, tipo, categoria, monto, moneda, concepto, lead_id, proyecto_id, origen_ref)
select (l.actualizado_en at time zone 'America/Argentina/Buenos_Aires')::date, 'ingreso', 'Honorarios', h.monto, h.moneda,
       left(concat_ws(' · ', 'Honorarios venta', nullif(trim(concat(l.nombre, ' ', l.apellido)), ''), p.nombre, case when l.manzana is not null then 'Mz. ' || l.manzana end), 300),
       l.id, l.proyecto_id, 'honorarios-lead:' || l.id || ':' || h.moneda
from leads l
left join proyectos p on p.id = l.proyecto_id
cross join lateral (values ('USD', l.honorarios_usd), ('ARS', l.honorarios_ars)) as h(moneda, monto)
where h.monto > 0
on conflict (origen_ref) do nothing;

-- Honorarios de gestión de cobranza de las cuotas ya pagadas
insert into caja_movimientos (fecha, tipo, categoria, monto, moneda, medio, concepto, lead_id, proyecto_id, origen_ref)
select (c.pagado_en at time zone 'America/Argentina/Buenos_Aires')::date, 'ingreso', 'Cobranzas', l.honorario_cobranza,
       case when l.honorario_cobranza_moneda = 'ARS' then 'ARS' else 'USD' end,
       case lower(coalesce(c.medio_pago, '')) when 'mercadopago' then 'mercado_pago' when 'mercado_pago' then 'mercado_pago' when 'transferencia' then 'transferencia' when 'efectivo' then 'efectivo' else null end,
       left(concat_ws(' · ', 'Honorarios gestión de cobranza', 'Cuota ' || c.numero, nullif(trim(concat(l.nombre, ' ', l.apellido)), ''), p.nombre, case when l.manzana is not null then 'Mz. ' || l.manzana end), 300),
       l.id, l.proyecto_id, 'cuota:' || c.id
from cuotas c join leads l on l.id = c.lead_id left join proyectos p on p.id = l.proyecto_id
where c.pagada and c.pagado_en is not null and l.honorario_cobranza > 0
on conflict (origen_ref) do nothing;

-- Honorarios de administración de alquileres (liquidaciones)
insert into caja_movimientos (fecha, tipo, categoria, monto, moneda, concepto, origen_ref)
select (q.creado_en at time zone 'America/Argentina/Buenos_Aires')::date, 'ingreso', 'Alquileres', q.comision,
       case when k.moneda = 'USD' then 'USD' else 'ARS' end,
       left('Honorarios administración alquiler · ' || coalesce(k.direccion, '') || ' · ' || coalesce(q.periodo::text, ''), 300),
       'alq-liq:' || q.id
from alq_liquidaciones q join alq_contratos k on k.id = q.contrato_id
where q.comision > 0
on conflict (origen_ref) do nothing;
