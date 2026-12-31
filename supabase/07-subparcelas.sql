-- =====================================================================
-- App de manejo pastoril — 07 · Subparcelas
-- Una parcela se puede dividir en subparcelas, por ejemplo con un hilo móvil.
-- Ejecutar después de 05-elementos.sql. Se puede volver a correr.
-- No toca ninguna parcela cargada: todas quedan como están, sin subdividir.
-- =====================================================================

alter table parcelas
  add column if not exists parcela_madre_id uuid references parcelas on delete cascade;

comment on column parcelas.parcela_madre_id is
  'Parcela de la que esta es una subparcela. null = parcela del lote. Un solo nivel.';

create index if not exists ix_parcelas_madre on parcelas (parcela_madre_id)
  where parcela_madre_id is not null;

-- Coherencia: la subparcela va en el lote de su parcela, y no se subdivide otra vez.
create or replace function subparcela_coherente() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.parcela_madre_id is not null then
    if not exists (select 1 from parcelas m
                   where m.id = new.parcela_madre_id and m.id <> new.id
                     and m.lote_id = new.lote_id and m.parcela_madre_id is null) then
      raise exception 'La subparcela tiene que estar dentro de una parcela del mismo lote'
        using errcode = 'check_violation';
    end if;
    if exists (select 1 from parcelas h where h.parcela_madre_id = new.id) then
      raise exception 'Una parcela con subparcelas no puede ser subparcela de otra'
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists t_parcelas_madre on parcelas;
create trigger t_parcelas_madre before insert or update of parcela_madre_id, lote_id on parcelas
  for each row execute function subparcela_coherente();

-- Para que la API vea la columna nueva sin esperar.
notify pgrst, 'reload schema';
