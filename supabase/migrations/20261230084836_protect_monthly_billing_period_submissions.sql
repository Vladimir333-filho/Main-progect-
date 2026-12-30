-- Canonical SQL recovered from applied Supabase migration 20261230084836 (protect_monthly_billing_period_submissions).
create unique index if not exists billing_payments_one_active_monthly_period_per_account_idx
on public.billing_payments (account_id, period_start)
where payment_type = 'MONTHLY' and status in ('PENDING', 'APPROVED');
