-- Canonical SQL recovered from applied Supabase migration 20261229062332 (platform_billing_review_rpc).
-- Atomic, server-only review of customer billing payments.
create or replace function public.platform_review_billing_payment(
  p_payment_id text,
  p_actor_user_id text,
  p_decision text,
  p_admin_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_payment public.billing_payments%rowtype;
  v_now timestamptz := now();
  v_note text := left(trim(coalesce(p_admin_note, '')), 1000);
begin
  if p_decision not in ('APPROVED', 'REJECTED') then
    raise exception 'Decisão de pagamento inválida.';
  end if;
  if p_decision = 'REJECTED' and length(v_note) < 3 then
    raise exception 'Indique o motivo da rejeição.';
  end if;

  select * into v_payment
  from public.billing_payments
  where id = p_payment_id
  for update;

  if not found then
    raise exception 'Pagamento não encontrado.';
  end if;
  if v_payment.status <> 'PENDING' then
    raise exception 'Este pagamento já foi analisado.';
  end if;

  update public.billing_payments
  set status = p_decision,
      admin_note = v_note,
      reviewed_by_user_id = p_actor_user_id,
      reviewed_at = v_now,
      updated_at = v_now
  where id = p_payment_id;

  if p_decision = 'APPROVED' and v_payment.payment_type = 'ACQUISITION' then
    update public.customer_accounts
    set acquisition_payment_status = 'PAID',
        status = 'ACTIVE',
        updated_at = v_now
    where id = v_payment.account_id;
  end if;

  insert into public.billing_payment_events(
    id, payment_id, actor_user_id, event_type, details
  ) values (
    'bevt-' || md5(p_payment_id || ':' || p_actor_user_id || ':' || v_now::text),
    p_payment_id,
    p_actor_user_id,
    p_decision,
    v_note
  );

  return jsonb_build_object(
    'payment_id', p_payment_id,
    'status', p_decision,
    'payment_type', v_payment.payment_type,
    'account_id', v_payment.account_id,
    'reviewed_at', v_now
  );
end;
$$;

revoke all on function public.platform_review_billing_payment(text,text,text,text)
  from public, anon, authenticated;
grant execute on function public.platform_review_billing_payment(text,text,text,text)
  to service_role;
