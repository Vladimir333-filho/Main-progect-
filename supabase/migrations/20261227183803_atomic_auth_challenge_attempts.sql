-- Canonical SQL recovered from applied Supabase migration 20261227183803 (atomic_auth_challenge_attempts).
-- Durable, store-scoped verification and password-recovery challenges.
create table if not exists public.auth_challenges (
  id text primary key,
  store_id text not null,
  user_id text not null,
  purpose text not null check (purpose in ('EMAIL_VERIFICATION', 'PASSWORD_RECOVERY')),
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0 check (attempts >= 0 and attempts <= 5),
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint auth_challenges_store_user_fkey foreign key (store_id, user_id)
    references public.app_users(store_id, id) on delete cascade
);
create index if not exists auth_challenges_lookup_idx on public.auth_challenges(store_id, user_id, purpose, created_at desc);
create index if not exists auth_challenges_expiry_idx on public.auth_challenges(expires_at) where consumed_at is null;
alter table public.auth_challenges enable row level security;
revoke all on public.auth_challenges from public, anon, authenticated;
grant select, insert, update, delete on public.auth_challenges to service_role;
comment on table public.auth_challenges is
  'Short-lived email verification and password recovery challenges. Server-only access; code_hash must contain a one-way hash, never a plaintext code.';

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
