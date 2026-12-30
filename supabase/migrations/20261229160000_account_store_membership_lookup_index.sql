-- Supports account-scoped store listing and membership checks.
create index if not exists account_store_memberships_account_user_active_idx
  on public.account_store_memberships (account_id, user_id, active, created_at);
