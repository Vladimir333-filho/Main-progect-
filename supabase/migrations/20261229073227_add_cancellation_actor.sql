-- Canonical SQL recovered from applied Supabase migration 20261229073227 (add_cancellation_actor).
alter table public.customer_accounts
  add column if not exists cancelled_by_user_id text;

comment on column public.customer_accounts.cancelled_by_user_id is 'Identificador do administrador global que cancelou a conta.';
