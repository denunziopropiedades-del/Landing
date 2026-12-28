-- Lista de valores (PDF, mapa /ubicaciones y asistente de IA). Se administra en /admin/lista-valores.
create table if not exists public.lista_valores (
  id uuid primary key default gen_random_uuid(),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  orden integer not null default 0,
  visible boolean not null default true,
  slug text not null unique,
  nombre text not null,
  etapa text,
  zona text not null,
  medida text not null default '',
  renglones jsonb not null default '[]'::jsonb, -- [{ "titulo": "Contado", "valor": "USD 3.700" }]
  escritura text,
  etiqueta text,
  color text not null default '#b8860b' check (color ~ '^#[0-9a-fA-F]{6}$'),
  maps_url text,
  lat double precision,
  lng double precision
);
create table if not exists public.lista_valores_config (
  id integer primary key default 1 check (id = 1),
  periodo text not null,
  nota text not null,
  actualizado_en timestamptz not null default now()
);
alter table public.lista_valores enable row level security;
alter table public.lista_valores_config enable row level security;
create policy "Lectura pública de barrios visibles" on public.lista_valores for select using (visible = true);
create policy "Admin/supervisor gestionan lista de valores" on public.lista_valores for all using (mi_rol() = any (array['administrador','supervisor'])) with check (mi_rol() = any (array['administrador','supervisor']));
create policy "Lectura pública de config de lista" on public.lista_valores_config for select using (true);
create policy "Admin/supervisor gestionan config de lista" on public.lista_valores_config for all using (mi_rol() = any (array['administrador','supervisor'])) with check (mi_rol() = any (array['administrador','supervisor']));
