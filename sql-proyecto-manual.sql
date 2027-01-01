-- Proyecto y lote escritos a mano en la ficha del CRM, para clientes de un
-- desarrollo que no está cargado en la web (manzana y barrio ya existían).
--
-- Corré esto en Supabase → SQL Editor.

alter table leads add column if not exists proyecto_manual text;
alter table leads add column if not exists lote_manual text;
