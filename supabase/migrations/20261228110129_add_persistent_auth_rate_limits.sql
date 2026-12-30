-- Canonical SQL recovered from applied Supabase migration 20261228110129 (add_persistent_auth_rate_limits).
create table if not exists public.auth_rate_limits (
  key_hash text not null,
  scope text not null,
  attempts integer not null default 0 check (attempts >= 0),
  window_started_at timestamptz not null default now(),
  blocked_until timestamptz,
  updated_at timestamptz not null default now(),
  primary key (scope, key_hash)
);

alter table public.auth_rate_limits enable row level security;
revoke all on table public.auth_rate_limits from public, anon, authenticated;
grant all on table public.auth_rate_limits to service_role;

create or replace function public.consume_auth_rate_limit(
  p_key_hash text,
  p_scope text,
  p_max_attempts integer,
  p_window_seconds integer,
  p_block_seconds integer
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_row public.auth_rate_limits%rowtype;
begin
  if p_key_hash is null or length(p_key_hash) <> 64
     or p_scope not in ('LOGIN', 'RECOVERY')
     or p_max_attempts < 2 or p_max_attempts > 30
     or p_window_seconds < 60 or p_window_seconds > 86400
     or p_block_seconds < 60 or p_block_seconds > 86400 then
    raise exception 'Parâmetros de limite de autenticação inválidos.';
  end if;

  insert into public.auth_rate_limits(key_hash, scope)
  values (p_key_hash, p_scope)
  on conflict (scope, key_hash) do nothing;

  select * into v_row
  from public.auth_rate_limits
  where scope = p_scope and key_hash = p_key_hash
  for update;

  if v_row.blocked_until is not null and v_row.blocked_until > now() then
    return false;
  end if;

  if v_row.window_started_at + make_interval(secs => p_window_seconds) <= now() then
    update public.auth_rate_limits
    set attempts = 1,
        window_started_at = now(),
        blocked_until = null,
        updated_at = now()
    where scope = p_scope and key_hash = p_key_hash;
    return true;
  end if;

  if v_row.attempts >= p_max_attempts then
    update public.auth_rate_limits
    set blocked_until = now() + make_interval(secs => p_block_seconds),
        updated_at = now()
    where scope = p_scope and key_hash = p_key_hash;
    return false;
  end if;

  update public.auth_rate_limits
  set attempts = attempts + 1,
      blocked_until = case when attempts + 1 >= p_max_attempts
        then now() + make_interval(secs => p_block_seconds)
        else null end,
      updated_at = now()
  where scope = p_scope and key_hash = p_key_hash
  returning blocked_until is null into v_row.blocked_until;

  return v_row.blocked_until is null;
end;
$function$;

revoke all on function public.consume_auth_rate_limit(text, text, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_auth_rate_limit(text, text, integer, integer, integer) to service_role;
