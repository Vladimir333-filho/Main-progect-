-- Per-user access to each store inside a customer account.
-- This migration is server-only; all checks are performed by the API using service_role.
create table if not exists public.account_store_memberships (
  id bigint generated always as identity primary key,
  account_id text not null references public.customer_accounts(id) on delete cascade,
  user_id text not null references public.app_users(id) on delete cascade,
  store_id text not null references public.stores(id) on delete cascade,
  role text not null check (role in ('ADMINISTRADOR', 'OPERADOR')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (account_id, user_id, store_id)
);

create index if not exists account_store_memberships_user_idx
  on public.account_store_memberships(user_id, active);
create index if not exists account_store_memberships_store_idx
  on public.account_store_memberships(store_id, active);

-- Backfill current users into their existing store membership.
insert into public.account_store_memberships(account_id, user_id, store_id, role, active)
select u.account_id, u.id, u.store_id, u.role, u.active
from public.app_users u
where u.account_id is not null
on conflict (account_id, user_id, store_id) do update
set role = excluded.role, active = excluded.active;

-- Every newly registered user receives access to their own initial store.
create or replace function public.sync_new_user_store_membership()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $
begin
  if new.account_id is not null and new.store_id is not null then
    insert into public.account_store_memberships(account_id, user_id, store_id, role, active)
    values (new.account_id, new.id, new.store_id, new.role, new.active)
    on conflict (account_id, user_id, store_id) do update
    set role = excluded.role, active = excluded.active;
  end if;
  return new;
end;
$;

drop trigger if exists trg_sync_new_user_store_membership on public.app_users;
create trigger trg_sync_new_user_store_membership
after insert or update of account_id, store_id, role, active on public.app_users
for each row execute function public.sync_new_user_store_membership();

-- When an account owner adds another store, grant the owner access to it.
create or replace function public.grant_account_owner_store_access()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_owner_id text;
  v_role text;
begin
  select ca.owner_user_id into v_owner_id
  from public.customer_accounts ca
  where ca.id = new.account_id;

  if v_owner_id is not null then
    select au.role into v_role
    from public.app_users au
    where au.id = v_owner_id;

    if v_role is not null then
      insert into public.account_store_memberships(account_id, user_id, store_id, role, active)
      values (new.account_id, v_owner_id, new.id, v_role, true)
      on conflict (account_id, user_id, store_id) do update
      set active = true, role = excluded.role;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_grant_account_owner_store_access on public.stores;
create trigger trg_grant_account_owner_store_access
after insert on public.stores
for each row execute function public.grant_account_owner_store_access();

alter table public.account_store_memberships enable row level security;
revoke all on public.account_store_memberships from public, anon, authenticated;
grant all on public.account_store_memberships to service_role;

comment on table public.account_store_memberships is
  'Permissões por utilizador e loja dentro da conta do cliente; acesso apenas através da API server-side.';

revoke all on function public.sync_new_user_store_membership() from public, anon, authenticated;
revoke all on function public.grant_account_owner_store_access() from public, anon, authenticated;
grant execute on function public.sync_new_user_store_membership() to service_role;
grant execute on function public.grant_account_owner_store_access() to service_role;
