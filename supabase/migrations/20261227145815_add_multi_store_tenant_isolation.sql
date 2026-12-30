-- Canonical SQL recovered from applied Supabase migration 20261227145815 (add_multi_store_tenant_isolation).
create table if not exists public.stores (
  id text primary key,
  name text not null check (length(trim(name)) between 2 and 120),
  slug text not null unique,
  created_at timestamptz not null default now()
);

insert into public.stores (id, name, slug)
values ('store-default', 'Loja Online', 'loja-online')
on conflict (id) do nothing;

alter table public.store_config
  add column if not exists store_id text;
update public.store_config
set store_id = 'store-default'
where store_id is null;
alter table public.store_config
  alter column store_id set not null;
alter table public.store_config
  add constraint store_config_store_id_fkey
  foreign key (store_id) references public.stores(id) on delete cascade;
create unique index if not exists store_config_store_id_uidx
  on public.store_config(store_id);

alter table public.app_users
  add column if not exists store_id text;
update public.app_users
set store_id = 'store-default'
where store_id is null;
alter table public.app_users
  alter column store_id set not null;
alter table public.app_users
  add constraint app_users_store_id_fkey
  foreign key (store_id) references public.stores(id) on delete cascade;

alter table public.categories
  add column if not exists store_id text;
update public.categories
set store_id = 'store-default'
where store_id is null;
alter table public.categories
  alter column store_id set not null;
alter table public.categories
  add constraint categories_store_id_fkey
  foreign key (store_id) references public.stores(id) on delete cascade;
alter table public.categories drop constraint if exists categories_name_key;
create unique index if not exists categories_store_name_uidx
  on public.categories(store_id, lower(name));

alter table public.suppliers
  add column if not exists store_id text;
update public.suppliers
set store_id = 'store-default'
where store_id is null;
alter table public.suppliers
  alter column store_id set not null;
alter table public.suppliers
  add constraint suppliers_store_id_fkey
  foreign key (store_id) references public.stores(id) on delete cascade;
create index if not exists suppliers_store_id_idx on public.suppliers(store_id);

alter table public.products
  add column if not exists store_id text;
update public.products
set store_id = 'store-default'
where store_id is null;
alter table public.products
  alter column store_id set not null;
alter table public.products
  add constraint products_store_id_fkey
  foreign key (store_id) references public.stores(id) on delete cascade;
alter table public.products drop constraint if exists products_code_key;
create unique index if not exists products_store_code_uidx
  on public.products(store_id, lower(code));
create index if not exists products_store_id_idx on public.products(store_id);

alter table public.movements
  add column if not exists store_id text;
update public.movements
set store_id = 'store-default'
where store_id is null;
alter table public.movements
  alter column store_id set not null;
alter table public.movements
  add constraint movements_store_id_fkey
  foreign key (store_id) references public.stores(id) on delete cascade;
create index if not exists movements_store_date_idx
  on public.movements(store_id, date desc);

alter table public.audit_logs
  add column if not exists store_id text;
update public.audit_logs
set store_id = 'store-default'
where store_id is null;
alter table public.audit_logs
  alter column store_id set not null;
alter table public.audit_logs
  add constraint audit_logs_store_id_fkey
  foreign key (store_id) references public.stores(id) on delete cascade;
create index if not exists audit_logs_store_timestamp_idx
  on public.audit_logs(store_id, "timestamp" desc);

create or replace function public.register_store_admin(
  p_store_id text,
  p_store_name text,
  p_store_slug text,
  p_user_id text,
  p_user_name text,
  p_email text,
  p_password_hash text,
  p_recovery_pin_hash text,
  p_email_verified boolean,
  p_email_verification_code_hash text default null,
  p_email_verification_expires bigint default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email text := lower(trim(p_email));
begin
  if length(trim(p_store_name)) < 2 or length(trim(p_store_name)) > 120 then
    raise exception 'Nome da loja inválido.';
  end if;
  if v_email = '' or p_password_hash is null or p_recovery_pin_hash is null then
    raise exception 'Dados obrigatórios em falta.';
  end if;

  insert into public.stores(id, name, slug)
  values (p_store_id, trim(p_store_name), lower(trim(p_store_slug)));

  insert into public.store_config(
    id, store_id, name, location, manager, conference_date, phone, email,
    main_supplier, supplier_contact, default_profit_margin, currency
  )
  values (
    'config-' || p_store_id, p_store_id, trim(p_store_name), 'Luanda, Angola',
    trim(p_user_name), current_date, '', v_email, '', '', 30, 'Kz'
  );

  insert into public.categories(id, store_id, name, description)
  values ('cat-general-' || p_store_id, p_store_id, 'Geral', 'Categoria padrão de produtos');

  insert into public.app_users(
    id, store_id, name, email, password_hash, recovery_pin_hash, role,
    active, email_verified, email_verification_code_hash,
    email_verification_expires, email_verification_attempts
  )
  values (
    p_user_id, p_store_id, trim(p_user_name), v_email, p_password_hash,
    p_recovery_pin_hash, 'ADMINISTRADOR', true, p_email_verified,
    p_email_verification_code_hash, p_email_verification_expires, 0
  );

  return jsonb_build_object('store_id', p_store_id, 'user_id', p_user_id);
end;
$$;

revoke all on function public.register_store_admin(text,text,text,text,text,text,text,text,boolean,text,bigint)
  from public, anon, authenticated;
grant execute on function public.register_store_admin(text,text,text,text,text,text,text,text,boolean,text,bigint)
  to service_role;

alter table public.stores enable row level security;
revoke all on public.stores from anon, authenticated;

-- Reconcile database-level tenant constraints that were applied outside the migration ledger.
alter table public.app_users drop constraint if exists app_users_email_key;
create unique index if not exists app_users_email_global_uidx on public.app_users (lower(email));
create unique index if not exists app_users_store_id_id_uidx on public.app_users (store_id, id);
create unique index if not exists products_store_id_id_uidx on public.products (store_id, id);
create unique index if not exists movements_store_id_id_uidx on public.movements (store_id, id);
do $$
begin
  if not exists (select 1 from pg_constraint where conname='movements_store_product_fkey' and conrelid='public.movements'::regclass) then
    alter table public.movements add constraint movements_store_product_fkey
      foreign key (store_id, product_id) references public.products (store_id, id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname='movements_store_reversal_fkey' and conrelid='public.movements'::regclass) then
    alter table public.movements add constraint movements_store_reversal_fkey
      foreign key (store_id, reverses_id) references public.movements (store_id, id) on delete restrict;
  end if;
end;
$$;
create index if not exists movements_store_product_idx on public.movements (store_id, product_id);
