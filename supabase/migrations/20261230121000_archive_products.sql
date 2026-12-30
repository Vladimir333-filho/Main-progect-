-- Archive products instead of physically deleting rows referenced by stock history.
alter table public.products
  add column if not exists archived_at timestamptz,
  add column if not exists archived_by_user_id text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname='products_archived_by_user_fkey'
      and conrelid='public.products'::regclass
  ) then
    alter table public.products
      add constraint products_archived_by_user_fkey
      foreign key (store_id, archived_by_user_id)
      references public.app_users(store_id, id)
      on delete restrict;
  end if;
end;
$$;

create index if not exists products_active_store_idx
  on public.products(store_id, name)
  where archived_at is null;
