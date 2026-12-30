-- Procedencia de los leads de formularios de Meta. Solo agrega columnas; no modifica datos.
alter table public.leads add column if not exists meta_conjunto text;
alter table public.leads add column if not exists meta_anuncio text;
alter table public.leads add column if not exists tipo_interes text;
