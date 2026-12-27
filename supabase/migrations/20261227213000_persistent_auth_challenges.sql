-- Durable, store-scoped verification and password-recovery challenges.
-- Composite key supports an enforced same-store user relationship.
create unique index if not exists app_users_store_id_id_uidx on public.app_users(store_id, id);

-- Challenges are accessed only by the trusted server using service_role.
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
  constraint auth_challenges_store_user_fkey
    foreign key (store_id, user_id)
    references public.app_users(store_id, id)
    on delete cascade
);

create index if not exists auth_challenges_lookup_idx
  on public.auth_challenges(store_id, user_id, purpose, created_at desc);

create index if not exists auth_challenges_expiry_idx
  on public.auth_challenges(expires_at)
  where consumed_at is null;

alter table public.auth_challenges enable row level security;
revoke all on public.auth_challenges from public, anon, authenticated;
grant select, insert, update, delete on public.auth_challenges to service_role;

comment on table public.auth_challenges is
  'Short-lived email verification and password recovery challenges. Server-only access; code_hash must contain a one-way hash, never a plaintext code.';