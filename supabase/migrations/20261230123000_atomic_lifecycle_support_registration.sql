-- Atomic account lifecycle, support messaging, registration and registration throttling.

alter table public.customer_accounts
  drop constraint if exists customer_accounts_status_check,
  add constraint customer_accounts_status_check
    check (status in ('PENDING_PAYMENT', 'ACTIVE', 'SUSPENDED', 'CANCELLED'));

-- Index the foreign-key columns flagged by the read-only database audit.
create index if not exists billing_payment_events_actor_user_id_idx
  on public.billing_payment_events(actor_user_id);
create index if not exists billing_payments_reviewed_by_user_id_idx
  on public.billing_payments(reviewed_by_user_id);
create index if not exists billing_payments_submitted_by_user_id_idx
  on public.billing_payments(submitted_by_user_id);
create index if not exists customer_accounts_owner_user_id_idx
  on public.customer_accounts(owner_user_id);

create or replace function public.platform_cancel_customer_account(
  p_account_id text,
  p_actor_user_id text,
  p_reason text,
  p_today date
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_account public.customer_accounts%rowtype;
  v_unpaid boolean;
  v_has_pending boolean;
begin
  if p_account_id is null or p_account_id = 'acct-store-default'
     or length(trim(coalesce(p_reason,''))) < 5
     or length(trim(coalesce(p_reason,''))) > 500 then
    return jsonb_build_object('success',false,'code','INVALID_REQUEST');
  end if;

  -- Lock payments before the account row, matching the payment-review RPC lock order.
  -- This prevents a review/cancellation deadlock and serializes concurrent submissions.
  perform 1
  from public.billing_payments
  where account_id=p_account_id
  order by id
  for update;

  select * into v_account
  from public.customer_accounts
  where id=p_account_id
  for update;
  if not found then return jsonb_build_object('success',false,'code','NOT_FOUND'); end if;
  if v_account.status='CANCELLED' then return jsonb_build_object('success',false,'code','ALREADY_CANCELLED'); end if;

  v_unpaid := v_account.acquisition_payment_status not in ('PAID','WAIVED');
  if not v_unpaid and v_account.next_due_at is not null and v_account.next_due_at <= p_today then
    select not exists (
      select 1 from public.billing_payments
      where account_id=p_account_id
        and payment_type='MONTHLY'
        and period_start=v_account.next_due_at
        and status='APPROVED'
    ) into v_unpaid;
  end if;
  if not v_unpaid then return jsonb_build_object('success',false,'code','NOT_ELIGIBLE'); end if;

  select exists(
    select 1 from public.billing_payments
    where account_id=p_account_id and status='PENDING'
  ) into v_has_pending;
  if v_has_pending then return jsonb_build_object('success',false,'code','PENDING_PAYMENT'); end if;

  update public.customer_accounts
  set status='CANCELLED',
      cancelled_at=clock_timestamp(),
      cancelled_by_user_id=p_actor_user_id,
      cancellation_reason=trim(p_reason),
      updated_at=clock_timestamp()
  where id=p_account_id;

  update public.app_users
  set active=false
  where account_id=p_account_id;

  return jsonb_build_object('success',true,'account_id',p_account_id,'status','CANCELLED');
end;
$function$;

create or replace function public.guard_billing_payment_account_active()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_status text;
begin
  select status into v_status
  from public.customer_accounts
  where id=new.account_id
  for update;
  if not found then raise exception 'Conta de cliente não encontrada.'; end if;
  if v_status='CANCELLED' then raise exception 'Não é possível submeter pagamento numa conta cancelada.'; end if;
  return new;
end;
$function$;

drop trigger if exists trg_guard_billing_payment_account_active on public.billing_payments;
create trigger trg_guard_billing_payment_account_active
before insert on public.billing_payments
for each row execute function public.guard_billing_payment_account_active();

create or replace function public.create_support_conversation_with_message(
  p_conversation_id text,
  p_message_id text,
  p_account_id text,
  p_user_id text,
  p_subject text,
  p_body text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_now timestamptz := clock_timestamp();
begin
  if length(trim(coalesce(p_subject,''))) not between 4 and 120
     or length(trim(coalesce(p_body,''))) not between 1 and 5000 then
    raise exception 'Assunto ou mensagem de suporte inválidos.';
  end if;
  if p_account_id is null or p_account_id='acct-store-default' then
    raise exception 'Esta conta não pode abrir pedidos de suporte.';
  end if;
  insert into public.support_conversations(
    id,account_id,created_by_user_id,subject,status,created_at,updated_at,last_message_at
  ) values (
    p_conversation_id,p_account_id,p_user_id,trim(p_subject),'OPEN',v_now,v_now,v_now
  );
  insert into public.support_messages(
    id,conversation_id,sender_user_id,sender_role,body,created_at
  ) values (
    p_message_id,p_conversation_id,p_user_id,'CUSTOMER',trim(p_body),v_now
  );
  return jsonb_build_object('conversation_id',p_conversation_id,'created_at',v_now);
end;
$function$;

create or replace function public.append_support_message(
  p_message_id text,
  p_conversation_id text,
  p_user_id text,
  p_sender_role text,
  p_body text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_conversation public.support_conversations%rowtype;
  v_now timestamptz := clock_timestamp();
begin
  if p_sender_role not in ('CUSTOMER','ADMIN')
     or length(trim(coalesce(p_body,''))) not between 1 and 5000 then
    raise exception 'Mensagem de suporte inválida.';
  end if;
  select * into v_conversation
  from public.support_conversations
  where id=p_conversation_id
  for update;
  if not found then raise exception 'Conversa não encontrada.'; end if;
  if v_conversation.status='CLOSED' then
    return jsonb_build_object('success',false,'code','CLOSED');
  end if;
  insert into public.support_messages(
    id,conversation_id,sender_user_id,sender_role,body,created_at
  ) values (
    p_message_id,p_conversation_id,p_user_id,p_sender_role,trim(p_body),v_now
  );
  update public.support_conversations
  set updated_at=v_now,last_message_at=v_now
  where id=p_conversation_id;
  return jsonb_build_object('success',true,'created_at',v_now);
end;
$function$;

create or replace function public.register_store_admin_v2(
  p_store_id text,
  p_store_name text,
  p_store_slug text,
  p_user_id text,
  p_user_name text,
  p_email text,
  p_password_hash text,
  p_recovery_pin_hash text,
  p_email_verified boolean,
  p_email_verification_code_hash text,
  p_email_verification_expires bigint,
  p_owner_phone text,
  p_owner_address text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_email text := lower(trim(p_email));
  v_account_id text := 'acct-' || p_store_id;
begin
  if length(trim(coalesce(p_store_name,''))) not between 2 and 120
     or v_email = ''
     or p_password_hash is null
     or p_recovery_pin_hash is null
     or length(trim(coalesce(p_owner_phone,''))) not between 6 and 24
     or length(trim(coalesce(p_owner_address,''))) not between 5 and 250 then
    raise exception 'Dados de registo inválidos.';
  end if;

  insert into public.customer_accounts(
    id,name,owner_user_id,status,acquisition_payment_status,
    acquisition_fee_kz,monthly_fee_kz,owner_phone,owner_address
  ) values (
    v_account_id,trim(p_store_name),null,'PENDING_PAYMENT','PENDING',
    8900,3000,trim(p_owner_phone),trim(p_owner_address)
  );

  insert into public.stores(id,account_id,name,slug)
  values(p_store_id,v_account_id,trim(p_store_name),lower(trim(p_store_slug)));

  insert into public.store_config(
    id,store_id,name,location,manager,conference_date,phone,email,
    main_supplier,supplier_contact,default_profit_margin,currency
  ) values (
    'config-'||p_store_id,p_store_id,trim(p_store_name),'Luanda, Angola',
    trim(p_user_name),current_date,'',v_email,'','',30,'Kz'
  );

  insert into public.categories(id,store_id,name,description)
  values('cat-general-'||p_store_id,p_store_id,'Geral','Categoria padrão de produtos');

  insert into public.app_users(
    id,store_id,account_id,name,email,password_hash,recovery_pin_hash,role,
    active,email_verified,email_verification_code_hash,
    email_verification_expires,email_verification_attempts
  ) values (
    p_user_id,p_store_id,v_account_id,trim(p_user_name),v_email,p_password_hash,
    p_recovery_pin_hash,'ADMINISTRADOR',true,p_email_verified,
    p_email_verification_code_hash,p_email_verification_expires,0
  );

  if p_email_verification_code_hash is not null and p_email_verification_expires is not null then
    insert into public.auth_challenges(
      id,store_id,user_id,purpose,code_hash,expires_at,attempts
    ) values (
      'register-' || p_user_id,
      p_store_id,
      p_user_id,
      'EMAIL_VERIFICATION',
      p_email_verification_code_hash,
      to_timestamp(p_email_verification_expires::double precision / 1000.0),
      0
    );
  end if;

  update public.customer_accounts
  set owner_user_id=p_user_id,updated_at=clock_timestamp()
  where id=v_account_id;

  insert into public.account_stores(account_id,store_id)
  values(v_account_id,p_store_id);

  return jsonb_build_object('account_id',v_account_id,'store_id',p_store_id,'user_id',p_user_id);
end;
$function$;

alter table public.auth_rate_limits
  drop constraint if exists auth_rate_limits_scope_check;
alter table public.auth_rate_limits
  add constraint auth_rate_limits_scope_check
  check (scope in ('LOGIN','RECOVERY','REGISTER_IP','REGISTER_EMAIL'));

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
  v_allowed boolean;
begin
  if p_key_hash is null or length(p_key_hash) <> 64
     or p_scope not in ('LOGIN','RECOVERY','REGISTER_IP','REGISTER_EMAIL')
     or p_max_attempts < 2 or p_max_attempts > 30
     or p_window_seconds < 60 or p_window_seconds > 86400
     or p_block_seconds < 60 or p_block_seconds > 86400 then
    raise exception 'Parâmetros de limite de autenticação inválidos.';
  end if;
  insert into public.auth_rate_limits(key_hash,scope)
  values(p_key_hash,p_scope)
  on conflict(scope,key_hash) do nothing;
  select * into v_row from public.auth_rate_limits
  where scope=p_scope and key_hash=p_key_hash
  for update;
  if v_row.blocked_until is not null and v_row.blocked_until>now() then return false; end if;
  if v_row.window_started_at + make_interval(secs=>p_window_seconds)<=now() then
    update public.auth_rate_limits set attempts=1,window_started_at=now(),blocked_until=null,updated_at=now()
    where scope=p_scope and key_hash=p_key_hash;
    return true;
  end if;
  if v_row.attempts>=p_max_attempts then
    update public.auth_rate_limits set blocked_until=now()+make_interval(secs=>p_block_seconds),updated_at=now()
    where scope=p_scope and key_hash=p_key_hash;
    return false;
  end if;
  update public.auth_rate_limits
  set attempts=attempts+1,
      blocked_until=case when attempts+1>=p_max_attempts then now()+make_interval(secs=>p_block_seconds) else null end,
      updated_at=now()
  where scope=p_scope and key_hash=p_key_hash
  returning blocked_until is null into v_allowed;
  return v_allowed;
end;
$function$;

revoke all on function public.platform_cancel_customer_account(text,text,text,date) from public,anon,authenticated;
grant execute on function public.platform_cancel_customer_account(text,text,text,date) to service_role;
revoke all on function public.guard_billing_payment_account_active() from public,anon,authenticated;
revoke all on function public.create_support_conversation_with_message(text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.create_support_conversation_with_message(text,text,text,text,text,text) to service_role;
revoke all on function public.append_support_message(text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.append_support_message(text,text,text,text,text) to service_role;
revoke all on function public.register_store_admin_v2(text,text,text,text,text,text,text,text,boolean,text,bigint,text,text) from public,anon,authenticated;
grant execute on function public.register_store_admin_v2(text,text,text,text,text,text,text,text,boolean,text,bigint,text,text) to service_role;
revoke all on function public.consume_auth_rate_limit(text,text,integer,integer,integer) from public,anon,authenticated;
grant execute on function public.consume_auth_rate_limit(text,text,integer,integer,integer) to service_role;
