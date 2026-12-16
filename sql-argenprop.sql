-- Integración con Argenprop (API de integradores).
-- Guarda el token de sesión, un caché del catálogo/localidades y el estado de cada aviso publicado.

create table if not exists public.argenprop_config (
  id int primary key default 1 check (id = 1),
  auth_token text,
  actualizado_en timestamptz not null default now()
);

create table if not exists public.argenprop_cache (
  clave text primary key,
  valor jsonb not null,
  actualizado_en timestamptz not null default now()
);

create table if not exists public.argenprop_avisos (
  origen text not null check (origen in ('propiedad', 'proyecto')),
  ref_id uuid not null,
  codigo text not null unique,
  id_argenprop bigint,
  estado text not null default 'pendiente',
  ultimo_error text,
  sincronizado_en timestamptz,
  creado_en timestamptz not null default now(),
  primary key (origen, ref_id)
);

alter table public.argenprop_config enable row level security;
alter table public.argenprop_cache enable row level security;
alter table public.argenprop_avisos enable row level security;
