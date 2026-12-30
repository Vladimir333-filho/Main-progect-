-- Canonical SQL recovered from applied Supabase migration 20261227134032 (create_inventory_management_schema).
create table if not exists public.store_config (
  id text primary key default 'default',
  name text not null default 'Loja Online',
  location text not null default 'Luanda, Angola',
  manager text not null default 'Administrador',
  conference_date date not null default current_date,
  phone text not null default '',
  email text not null default '',
  main_supplier text not null default '',
  supplier_contact text not null default '',
  default_profit_margin numeric(10,2) not null default 30,
  currency text not null default 'Kz',
  updated_at timestamptz not null default now()
);

create table if not exists public.app_users (
  id text primary key,
  name text not null,
  email text not null unique,
  password_hash text not null,
  recovery_pin_hash text,
  role text not null check (role in ('ADMINISTRADOR', 'OPERADOR')),
  active boolean not null default true,
  email_verified boolean not null default true,
  email_verification_code_hash text,
  email_verification_expires bigint,
  email_verification_attempts integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.categories (
  id text primary key,
  name text not null unique,
  description text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.suppliers (
  id text primary key,
  name text not null,
  company text not null,
  phone text not null default '',
  email text not null default '',
  address text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.products (
  id text primary key,
  code text not null unique,
  name text not null,
  category text not null default 'Geral',
  description text not null default '',
  unit text not null default 'Un',
  quantity integer not null default 0 check (quantity >= 0),
  min_quantity integer not null default 0 check (min_quantity >= 0),
  cost_price numeric(14,2) not null default 0 check (cost_price >= 0),
  profit_margin numeric(10,2) not null default 30 check (profit_margin >= 0),
  selling_price numeric(14,2) not null default 0,
  total_cost numeric(14,2) not null default 0,
  total_sale numeric(14,2) not null default 0,
  status text not null check (status in ('OK', 'BAIXO', 'FORA')) default 'OK',
  updated_at timestamptz not null default now()
);

create table if not exists public.movements (
  id text primary key,
  "date" timestamptz not null default now(),
  type text not null check (type in ('ENTRADA', 'SAIDA')),
  sub_type text not null,
  product_id text not null,
  product_code text not null,
  product_name text not null,
  category text not null,
  quantity integer not null check (quantity > 0),
  unit_price numeric(14,2) not null default 0,
  total_value numeric(14,2) not null default 0,
  responsible text not null,
  observation text not null default '',
  reversed boolean not null default false,
  reverses_id text
);

create table if not exists public.audit_logs (
  id text primary key,
  "timestamp" timestamptz not null default now(),
  user_name text not null,
  action text not null,
  details text not null default ''
);

create index if not exists idx_products_category on public.products(category);
create index if not exists idx_products_status on public.products(status);
create index if not exists idx_movements_product_id on public.movements(product_id);
create index if not exists idx_movements_date_desc on public.movements("date" desc);

insert into public.store_config (id, name, currency)
values ('default', 'Loja Online', 'Kz')
on conflict (id) do nothing;

insert into public.categories (id, name, description)
values ('cat-1', 'Geral', 'Categoria padrão de produtos')
on conflict (id) do nothing;

alter table public.store_config enable row level security;
alter table public.app_users enable row level security;
alter table public.categories enable row level security;
alter table public.suppliers enable row level security;
alter table public.products enable row level security;
alter table public.movements enable row level security;
alter table public.audit_logs enable row level security;

revoke all on table public.store_config, public.app_users, public.categories,
  public.suppliers, public.products, public.movements, public.audit_logs
from anon, authenticated;

grant usage on schema public to service_role;
grant all privileges on table public.store_config, public.app_users, public.categories,
  public.suppliers, public.products, public.movements, public.audit_logs
to service_role;
