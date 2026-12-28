-- Atomically consume persistent authentication challenges and enforce attempt limits.
create or replace function public.record_auth_challenge_attempt(
  p_challenge_id text,
  p_store_id text,
  p_user_id text,
  p_purpose text,
  p_valid boolean
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.auth_challenges%rowtype;
begin
  select * into v_row
  from public.auth_challenges
  where id = p_challenge_id
    and store_id = p_store_id
    and user_id = p_user_id
    and purpose = p_purpose
  for update;

  if not found then
    return 'NOT_FOUND';
  end if;
  if v_row.consumed_at is not null then
    return 'CONSUMED';
  end if;
  if v_row.expires_at <= now() then
    update public.auth_challenges set consumed_at = now() where id = p_challenge_id;
    return 'EXPIRED';
  end if;
  if v_row.attempts >= 5 then
    update public.auth_challenges set consumed_at = now() where id = p_challenge_id;
    return 'LOCKED';
  end if;

  if p_valid then
    update public.auth_challenges set consumed_at = now() where id = p_challenge_id;
    return 'VERIFIED';
  end if;

  update public.auth_challenges
  set attempts = attempts + 1,
      consumed_at = case when attempts + 1 >= 5 then now() else consumed_at end
  where id = p_challenge_id;

  if v_row.attempts + 1 >= 5 then
    return 'LOCKED';
  end if;
  return 'INVALID';
end;
$$;

revoke all on function public.record_auth_challenge_attempt(text,text,text,text,boolean) from public, anon, authenticated;
grant execute on function public.record_auth_challenge_attempt(text,text,text,text,boolean) to service_role, postgres;
