-- Canonical SQL recovered from applied Supabase migration 20261228110150 (add_auth_rate_limit_reset).
create or replace function public.clear_auth_rate_limit(
  p_key_hash text,
  p_scope text
) returns void
language sql
security definer
set search_path = public, pg_temp
as $function$
  delete from public.auth_rate_limits
  where key_hash = p_key_hash and scope = p_scope;
$function$;
revoke all on function public.clear_auth_rate_limit(text, text) from public, anon, authenticated;
grant execute on function public.clear_auth_rate_limit(text, text) to service_role;
