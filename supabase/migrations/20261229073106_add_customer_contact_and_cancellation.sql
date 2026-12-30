-- Canonical SQL recovered from applied Supabase migration 20261229073106 (add_customer_contact_and_cancellation).
alter table public.customer_accounts
  add column if not exists owner_phone text,
  add column if not exists owner_address text,
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancellation_reason text;

comment on column public.customer_accounts.owner_phone is 'Telefone de contacto do responsável da conta.';
comment on column public.customer_accounts.owner_address is 'Endereço de contacto do responsável da conta.';
comment on column public.customer_accounts.cancelled_at is 'Data em que a conta foi cancelada pelo administrador da plataforma.';
comment on column public.customer_accounts.cancellation_reason is 'Motivo registado para o cancelamento da conta.';
