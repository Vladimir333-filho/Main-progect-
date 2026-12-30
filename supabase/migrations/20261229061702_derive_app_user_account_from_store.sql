-- Canonical SQL recovered from applied Supabase migration 20261229061702 (derive_app_user_account_from_store).
-- Preserve compatibility with older application deployments that insert app_users
-- with store_id only. The account identity is always derived and verified server-side.
create or replace function public.derive_app_user_account_from_store()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_store_account_id text;
begin
  select s.account_id into v_store_account_id
  from public.stores s
  where s.id = new.store_id;

  if v_store_account_id is null then
    raise exception 'Loja inválida ou sem conta associada.';
  end if;

  if new.account_id is null then
    new.account_id := v_store_account_id;
  elsif new.account_id <> v_store_account_id then
    raise exception 'A conta indicada não corresponde à loja seleccionada.';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_derive_app_user_account_from_store on public.app_users;
create trigger trg_derive_app_user_account_from_store
before insert or update of store_id, account_id on public.app_users
for each row execute function public.derive_app_user_account_from_store();

revoke all on function public.derive_app_user_account_from_store() from public, anon, authenticated;
grant execute on function public.derive_app_user_account_from_store() to service_role;

comment on function public.derive_app_user_account_from_store() is
  'Deriva e valida account_id a partir de store_id para compatibilidade e isolamento multi-conta.';
