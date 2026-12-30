create extension if not exists pgtap with schema extensions;
begin;
select plan(17);
select has_function('public','register_store_admin_v2',array['text','text','text','text','text','text','text','text','boolean','text','bigint','text','text'],'atomic registration RPC exists');
select lives_ok($$select public.register_store_admin_v2(
  'test-atomic-store','Test Atomic Store','test-atomic-store-slug',
  'test-atomic-user','Test Owner','test-atomic@example.test',
  'password-hash','recovery-hash',false,repeat('a',64),9999999999999,
  '+244900000000','Luanda, Angola'
)$$,'registration creates account, store, owner, contacts and membership in one transaction');
select is((select owner_phone from public.customer_accounts where id='acct-test-atomic-store'),'+244900000000','owner phone is created atomically');
select is((select owner_address from public.customer_accounts where id='acct-test-atomic-store'),'Luanda, Angola','owner address is created atomically');
select is((select count(*)::integer from public.auth_challenges where user_id='test-atomic-user' and purpose='EMAIL_VERIFICATION'),1,'email verification challenge is created in the registration transaction');
select has_function('public','create_support_conversation_with_message',array['text','text','text','text','text','text'],'atomic support creation RPC exists');
select lives_ok($$select public.create_support_conversation_with_message(
  'support-test-atomic-conversation','test-atomic-message-1',
  'acct-test-atomic-store','test-atomic-user','Teste de suporte','Primeira mensagem'
)$$,'support conversation and first message are created atomically');
select is((select count(*)::integer from public.support_messages where conversation_id='support-test-atomic-conversation'),1,'first support message is present');
select lives_ok($$select public.append_support_message(
  'test-atomic-message-2','support-test-atomic-conversation',
  'test-atomic-user','CUSTOMER','Segunda mensagem'
)$$,'support message and conversation timestamp update atomically');
select is((select count(*)::integer from public.support_messages where conversation_id='support-test-atomic-conversation'),2,'second support message is present');
select has_function('public','platform_cancel_customer_account',array['text','text','text','date'],'atomic cancellation RPC exists');
select lives_ok($$select public.platform_cancel_customer_account(
  'acct-test-atomic-store','test-atomic-user','Falta de pagamento','2026-12-30'
)$$,'eligible unpaid account is cancelled atomically');
select is((select status from public.customer_accounts where id='acct-test-atomic-store'),'CANCELLED','account status is cancelled');
select is((select active from public.app_users where id='test-atomic-user'),false,'all account users are deactivated with cancellation');
select throws_ok($$insert into public.billing_payments(
  id,account_id,submitted_by_user_id,payment_type,payment_method,amount_kz,
  status,proof_storage_path,customer_note
) values (
  'test-payment-after-cancel','acct-test-atomic-store','test-atomic-user',
  'ACQUISITION','BANK_TRANSFER',8900,'PENDING','test/proof.pdf',''
)$$,'P0001',null,'cancelled account cannot receive a new payment submission');

select ok(public.consume_auth_rate_limit(repeat('a',64),'REGISTER_IP',5,3600,3600), 'registration IP throttling scope is accepted');
select ok(public.consume_auth_rate_limit(repeat('b',64),'REGISTER_EMAIL',3,3600,3600), 'registration email throttling scope is accepted');
select * from finish();
rollback;
