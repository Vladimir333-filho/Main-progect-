-- Enforce tenant boundaries at the database level, not only in API filters.
-- Email addresses remain globally unique, case-insensitively, for simple login.

alter table public.app_users
  drop constraint if exists app_users_email_key;

create unique index if not exists app_users_email_global_uidx
  on public.app_users (lower(email));

create unique index if not exists products_store_id_id_uidx
  on public.products (store_id, id);

create unique index if not exists movements_store_id_id_uidx
  on public.movements (store_id, id);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'movements_store_product_fkey'
      and conrelid = 'public.movements'::regclass
  ) then
    alter table public.movements
      add constraint movements_store_product_fkey
      foreign key (store_id, product_id)
      references public.products (store_id, id)
      on delete restrict;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'movements_store_reversal_fkey'
      and conrelid = 'public.movements'::regclass
  ) then
    alter table public.movements
      add constraint movements_store_reversal_fkey
      foreign key (store_id, reverses_id)
      references public.movements (store_id, id)
      on delete restrict;
  end if;
end;
$$;

create index if not exists movements_store_product_idx
  on public.movements (store_id, product_id);
