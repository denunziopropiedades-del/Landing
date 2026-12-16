-- Cuentas para pagos que se muestran en el link "Mis cuotas" del cliente.
-- proyecto_id vacío = cuenta de De Nunzio (honorarios en USD y cuenta en pesos).
-- proyecto_id cargado = cuenta de la desarrolladora de ese desarrollo (cuota en USD).
-- Una cuenta en pesos cargada para un desarrollo reemplaza a la de De Nunzio para esos clientes.
--
-- Corré esto en Supabase → SQL Editor.

create table if not exists cuentas_pago (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid references proyectos(id) on delete cascade,
  moneda text not null check (moneda in ('USD', 'ARS')),
  titular text not null,
  banco text,
  cbu text not null,
  alias text,
  cuit text,
  creado_en timestamptz not null default now()
);
create index if not exists cuentas_pago_proyecto_idx on cuentas_pago (proyecto_id);
alter table cuentas_pago enable row level security;
