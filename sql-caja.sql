-- Gastos y flujo de caja (panel → Finanzas → Gastos y flujo de caja)
-- Cada fila es un movimiento de plata: ingreso, gasto o extracción bancaria.
-- Correr una sola vez en Supabase → SQL Editor.

create table if not exists caja_movimientos (
  id uuid primary key default gen_random_uuid(),
  creado_en timestamptz not null default now(),
  fecha date not null default current_date,
  tipo text not null check (tipo in ('ingreso', 'gasto', 'extraccion')),
  categoria text not null,
  monto numeric not null check (monto > 0),
  moneda text not null default 'ARS' check (moneda in ('ARS', 'USD')),
  medio text check (medio in ('efectivo', 'transferencia', 'mercado_pago', 'tarjeta', 'cheque')),
  concepto text,
  notas text,
  proyecto_id uuid references proyectos(id) on delete set null,
  creado_por uuid references perfiles(id) on delete set null
);

create index if not exists caja_movimientos_fecha_idx on caja_movimientos (fecha desc);
create index if not exists caja_movimientos_tipo_idx on caja_movimientos (tipo, categoria);

-- Solo el servidor (service role) lee y escribe esta tabla.
alter table caja_movimientos enable row level security;
