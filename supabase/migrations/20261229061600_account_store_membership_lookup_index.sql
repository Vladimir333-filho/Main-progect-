-- Canonical SQL recovered from applied Supabase migration 20261229061600 (account_store_membership_lookup_index).
-- Supports account-scoped store listing and membership checks.
create index if not exists account_store_memberships_account_user_active_idx
  on public.account_store_memberships (account_id, user_id, active, created_at);
