-- =====================================================================
-- App de manejo pastoril — 06 · Factor del ternero al pie
-- El 19 % pasa a ser un dato de la categoría, con el mismo valor de antes.
-- Ejecutar después de 05-elementos.sql. Si se vuelve a correr 04-vistas.sql,
-- hay que correr este de nuevo: aquella repone la vista con el 1,19 fijo.
-- Después, sumar 1 a VERSION_CATALOGO en js/config.js.
-- =====================================================================

alter table categorias_animales
  add column if not exists factor_ternero numeric
  check (factor_ternero is null or factor_ternero >= 1);
update categorias_animales set factor_ternero = 1.19
 where sumar_ternero and factor_ternero is null;

comment on column categorias_animales.factor_ternero is
  'Multiplica el consumo de la madre cuando el ternero se suma. 1,19 = 19 % adicional (bloque 7, D4).';

-- La vista va completa porque también tenía el 1,19 escrito.
create or replace view v_rodeo_demanda
with (security_invoker = true) as
select r.id                as rodeo_id,
       r.establecimiento_id,
       r.nombre,
       r.cabezas,
       c.id                as categoria_id,
       c.nombre            as categoria,
       round(pa.peso_actual_kg, 1)                     as peso_actual_kg,
       coalesce(r.consumo_pct_pv_override, c.consumo_pct_pv) as pct_pv,
       round(cons.kg_ms_animal_dia, 2)                 as kg_ms_animal_dia,
       round(cons.kg_ms_animal_dia * r.cabezas, 1)     as kg_ms_dia_rodeo,
       round(c.ev * r.cabezas, 2)                      as ev_rodeo,
       c.kg_ms_dia_nrc                                 as kg_ms_dia_nrc_referencia
from rodeos r
join categorias_animales c on c.id = r.categoria_id
cross join lateral (
  select case when r.aplicar_ganancia
              then r.peso_promedio_kg + r.ganancia_kg_dia * (current_date - r.peso_fecha)
              else r.peso_promedio_kg end as peso_actual_kg) pa
cross join lateral (
  select coalesce(
           r.consumo_kg_ms_dia_override,
           pa.peso_actual_kg
             * coalesce(r.consumo_pct_pv_override, c.consumo_pct_pv) / 100
             * case when r.sumar_ternero then coalesce(c.factor_ternero, 1.19) else 1 end
         ) as kg_ms_animal_dia) cons
where not r.archivado;
