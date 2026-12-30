-- Canonical SQL recovered from applied Supabase migration 20261229061556 (customer_accounts_and_billing_foundation).
-- Customer accounts, multi-store ownership and manual billing foundation.
-- This migration is intended for review/deployment after backend changes are ready.
-- It does not suspend existing customers or delete/alter inventory records.

create table if not exists public.customer_accounts (
  id text primary key,
  name text not null check (length(trim(name)) between 2 and 160),
  owner_user_id text,
  status text not null default 'PENDING_PAYMENT'
    check (status in ('PENDING_PAYMENT', 'ACTIVE', 'SUSPENDED')),
  acquisition_fee_kz integer not null default 8900 check (acquisition_fee_kz >= 0),
  acquisition_payment_status text not null default 'PENDING'
    check (acquisition_payment_status in ('PENDING', 'PAID', 'WAIVED')),
  monthly_fee_kz integer not null default 3000 check (monthly_fee_kz >= 0),
  next_due_at date,
  grace_until date,
  suspended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.stores
  add column if not exists account_id text;
alter table public.app_users
  add column if not exists account_id text;

-- Existing stores become separate legacy accounts. Their current access remains active,
-- and the historical acquisition fee is waived so no existing customer is charged twice.
insert into public.customer_accounts (
  id, name, owner_user_id, status, acquisition_payment_status,
  acquisition_fee_kz, monthly_fee_kz
)
select
  'acct-' || s.id,
  case
    when s.id = 'store-default' then 'Loja técnica (não facturável)'
    else s.name
  end,
  (
    select u.id
    from public.app_users u
    where u.store_id = s.id
    order by case when u.role = 'ADMINISTRADOR' then 0 else 1 end, u.created_at
    limit 1
  ),
  'ACTIVE',
  'WAIVED',
  8900,
  case when s.id = 'store-default' then 0 else 3000 end
from public.stores s
on conflict (id) do nothing;

update public.stores s
set account_id = 'acct-' || s.id
where s.account_id is null;

update public.app_users u
set account_id = s.account_id
from public.stores s
where s.id = u.store_id
  and u.account_id is null;

alter table public.stores
  alter column account_id set not null;
alter table public.app_users
  alter column account_id set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'stores_account_id_fkey'
      and conrelid = 'public.stores'::regclass
  ) then
    alter table public.stores
      add constraint stores_account_id_fkey
      foreign key (account_id) references public.customer_accounts(id)
      on delete restrict;
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'app_users_account_id_fkey'
      and conrelid = 'public.app_users'::regclass
  ) then
    alter table public.app_users
      add constraint app_users_account_id_fkey
      foreign key (account_id) references public.customer_accounts(id)
      on delete restrict;
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'customer_accounts_owner_user_id_fkey'
      and conrelid = 'public.customer_accounts'::regclass
  ) then
    alter table public.customer_accounts
      add constraint customer_accounts_owner_user_id_fkey
      foreign key (owner_user_id) references public.app_users(id)
      on delete restrict;
  end if;
end;
$$;

create index if not exists stores_account_id_idx
  on public.stores(account_id);
create index if not exists app_users_account_id_idx
  on public.app_users(account_id);

create table if not exists public.account_stores (
  account_id text not null references public.customer_accounts(id) on delete restrict,
  store_id text not null references public.stores(id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (account_id, store_id),
  unique (store_id)
);

insert into public.account_stores(account_id, store_id)
select account_id, id from public.stores
on conflict (store_id) do nothing;

create table if not exists public.billing_payments (
  id text primary key,
  account_id text not null references public.customer_accounts(id) on delete restrict,
  submitted_by_user_id text not null references public.app_users(id) on delete restrict,
  payment_type text not null check (payment_type in ('ACQUISITION', 'MONTHLY')),
  payment_method text not null check (payment_method in ('BANK_TRANSFER', 'MULTICAIXA_EXPRESS')),
  amount_kz integer not null check (amount_kz > 0),
  period_start date,
  period_end date,
  status text not null default 'PENDING'
    check (status in ('PENDING', 'APPROVED', 'REJECTED')),
  proof_storage_path text not null,
  customer_note text not null default '',
  admin_note text not null default '',
  reviewed_by_user_id text references public.app_users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (payment_type = 'ACQUISITION' and amount_kz = 8900 and period_start is null and period_end is null)
    or
    (payment_type = 'MONTHLY' and amount_kz = 3000 and period_start is not null and period_end is not null and period_end >= period_start)
  )
);

create index if not exists billing_payments_account_created_idx
  on public.billing_payments(account_id, created_at desc);
create index if not exists billing_payments_status_created_idx
  on public.billing_payments(status, created_at desc);
create unique index if not exists billing_one_active_acquisition_payment_idx
  on public.billing_payments(account_id, payment_type)
  where payment_type = 'ACQUISITION' and status in ('PENDING', 'APPROVED');
create unique index if not exists billing_one_active_monthly_period_idx
  on public.billing_payments(account_id, payment_type, period_start)
  where payment_type = 'MONTHLY' and status in ('PENDING', 'APPROVED');

create table if not exists public.billing_payment_events (
  id text primary key,
  payment_id text not null references public.billing_payments(id) on delete restrict,
  actor_user_id text references public.app_users(id) on delete set null,
  event_type text not null check (event_type in ('SUBMITTED', 'APPROVED', 'REJECTED', 'NOTE_ADDED')),
  details text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists billing_payment_events_payment_idx
  on public.billing_payment_events(payment_id, created_at);

-- Only the backend service role reads payment instructions and customer proofs.
create table if not exists public.billing_payment_instructions (
  id text primary key check (id = 'default'),
  bank_name text not null,
  bank_account_number text not null,
  account_holder text not null,
  express_phone text not null,
  updated_at timestamptz not null default now()
);

insert into public.billing_payment_instructions (
  id, bank_name, bank_account_number, account_holder, express_phone
)
values (
  'default',
  'Banco BFA',
  '0006 0000 09201662301 79',
  'Vladimiro Suzana Laurindo',
  '931059636'
)
on conflict (id) do nothing;

-- Private bucket. Uploads/downloads are mediated by the server using its secret key;
-- never expose payment proofs through a public URL.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'billing-proofs',
  'billing-proofs',
  false,
  8388608,
  array['image/jpeg', 'image/png', 'application/pdf']
)
on conflict (id) do update set
  public = false,
  file_size_limit = 8388608,
  allowed_mime_types = array['image/jpeg', 'image/png', 'application/pdf'];

alter table public.customer_accounts enable row level security;
alter table public.account_stores enable row level security;
alter table public.billing_payments enable row level security;
alter table public.billing_payment_events enable row level security;
alter table public.billing_payment_instructions enable row level security;

revoke all on public.customer_accounts, public.account_stores,
  public.billing_payments, public.billing_payment_events,
  public.billing_payment_instructions from anon, authenticated;

grant select, insert, update, delete on public.customer_accounts,
  public.account_stores, public.billing_payments,
  public.billing_payment_events, public.billing_payment_instructions
  to service_role;

-- Keep the registration RPC server-only. New customers start with an unpaid
-- acquisition fee; the application remains accessible until billing enforcement
-- and grace-period policy are explicitly enabled in a later release.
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
  v_account_id text := 'acct-' || p_store_id;
begin
  if length(trim(p_store_name)) < 2 or length(trim(p_store_name)) > 120 then
    raise exception 'Nome da loja inválido.';
  end if;
  if v_email = '' or p_password_hash is null or p_recovery_pin_hash is null then
    raise exception 'Dados obrigatórios em falta.';
  end if;

  insert into public.customer_accounts(
    id, name, owner_user_id, status, acquisition_payment_status,
    acquisition_fee_kz, monthly_fee_kz
  )
  values (
    v_account_id, trim(p_store_name), null, 'PENDING_PAYMENT',
    'PENDING', 8900, 3000
  );

  insert into public.stores(id, account_id, name, slug)
  values (p_store_id, v_account_id, trim(p_store_name), lower(trim(p_store_slug)));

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
    id, store_id, account_id, name, email, password_hash, recovery_pin_hash, role,
    active, email_verified, email_verification_code_hash,
    email_verification_expires, email_verification_attempts
  )
  values (
    p_user_id, p_store_id, v_account_id, trim(p_user_name), v_email, p_password_hash,
    p_recovery_pin_hash, 'ADMINISTRADOR', true, p_email_verified,
    p_email_verification_code_hash, p_email_verification_expires, 0
  );

  update public.customer_accounts
  set owner_user_id = p_user_id, updated_at = now()
  where id = v_account_id;

  insert into public.account_stores(account_id, store_id)
  values (v_account_id, p_store_id);

  return jsonb_build_object(
    'account_id', v_account_id,
    'store_id', p_store_id,
    'user_id', p_user_id
  );
end;
$$;

revoke all on function public.register_store_admin(text,text,text,text,text,text,text,text,boolean,text,bigint)
  from public, anon, authenticated;
grant execute on function public.register_store_admin(text,text,text,text,text,text,text,text,boolean,text,bigint)
  to service_role;
