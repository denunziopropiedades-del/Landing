-- Partida inmobiliaria y municipio (código de partido de ARBA) en la ficha del CRM.
-- El nombre del municipio sale del código (lib/partidos.ts): 129 = Presidente Perón.
--
-- Corré esto en Supabase → SQL Editor.

alter table leads add column if not exists partido_codigo text;
alter table leads add column if not exists partida text;
alter table leads add column if not exists barrio text;
