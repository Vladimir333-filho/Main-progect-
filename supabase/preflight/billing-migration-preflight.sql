-- Gestão de Estoque Pro — read-only preflight for the customer-account/billing migrations.
-- Safe to run in the Supabase SQL Editor BEFORE applying either migration.
-- This script performs SELECTs only: it does not create, update, or delete data.
--
-- Review the "stores" array before migration:
-- - Every real customer store should have at least one active ADMINISTRADOR.
-- - An empty technical/default store with no users is not a billable customer.
-- - Do not guess or assign an owner to a store with no active administrator.
--
-- Also confirms the current register_store_admin function signature expected
-- by 20261229100000_customer_accounts_and_billing_foundation.sql.

with store_review as (
  select
    s.id,
    s.name,
    count(u.id)::integer as user_count,
    count(u.id) filter (where u.role = 'ADMINISTRADOR')::integer as admin_count,
    count(u.id) filter (where u.role = 'ADMINISTRADOR' and u.active = true)::integer as active_admin_count,
    count(p.id)::integer as product_count,
    count(m.id)::integer as movement_count
  from public.stores s
  cross join lateral (
    select
      count(*)::integer as user_count,
      count(*) filter (where role = 'ADMINISTRADOR')::integer as admin_count,
      count(*) filter (where role = 'ADMINISTRADOR' and active = true)::integer as active_admin_count
    from public.app_users
    where store_id = s.id
  ) u
  cross join lateral (
    select count(*)::integer as product_count
    from public.products where store_id = s.id
  ) p
  cross join lateral (
    select count(*)::integer as movement_count
    from public.movements where store_id = s.id
  ) m
),
checks as (
  select
    (select count(*) from public.stores) as store_count,
    (select count(*) from public.app_users) as user_count,
    (select count(*) from public.app_users u
      where not exists (select 1 from public.stores s where s.id = u.store_id)
    ) as users_without_store,
    (select count(*) from (
      select lower(email) from public.app_users
      group by lower(email) having count(*) > 1
    ) duplicates) as duplicate_emails,
    (select count(*) from public.app_users
      where role not in ('ADMINISTRADOR', 'OPERADOR')
    ) as unexpected_roles,
    (select pg_get_function_identity_arguments(p.oid)
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = 'register_store_admin'
      order by p.oid desc limit 1
    ) as register_store_admin_signature
)
select jsonb_build_object(
  'summary', to_jsonb(checks),
  'stores', coalesce((
    select jsonb_agg(to_jsonb(store_review) order by store_review.name)
    from store_review
  ), '[]'::jsonb),
  'stores_without_active_admin', (
    select count(*) from store_review where active_admin_count = 0
  ),
  'empty_unowned_store_candidates', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', id,
      'name', name,
      'reason', 'No users, products, or movements; review as a technical placeholder, not a customer account.'
    ))
    from store_review
    where user_count = 0 and product_count = 0 and movement_count = 0
  ), '[]'::jsonb)
) as billing_migration_preflight
from checks;
