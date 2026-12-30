-- Canonical SQL recovered from applied Supabase migration 20261228110144 (add_auth_rate_limit_status_check).
create or replace function public.is_auth_rate_limited(
  p_key_hash text,
  p_scope text
) returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $function$
  select exists (
    select 1 from public.auth_rate_limits
    where key_hash = p_key_hash
      and scope = p_scope
      and blocked_until > now()
  );
$function$;
revoke all on function public.is_auth_rate_limited(text, text) from public, anon, authenticated;
grant execute on function public.is_auth_rate_limited(text, text) to service_role;
