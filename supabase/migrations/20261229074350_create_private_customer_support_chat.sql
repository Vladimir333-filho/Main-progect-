-- Canonical SQL recovered from applied Supabase migration 20261229074350 (create_private_customer_support_chat).
create table if not exists public.support_conversations (
  id text primary key,
  account_id text not null references public.customer_accounts(id) on delete restrict,
  created_by_user_id text not null,
  subject text not null,
  status text not null default 'OPEN' check (status in ('OPEN','CLOSED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);

create table if not exists public.support_messages (
  id text primary key,
  conversation_id text not null references public.support_conversations(id) on delete restrict,
  sender_user_id text not null,
  sender_role text not null check (sender_role in ('CUSTOMER','ADMIN')),
  body text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now()
);

create index if not exists support_conversations_account_updated_idx
  on public.support_conversations(account_id, last_message_at desc);
create index if not exists support_messages_conversation_created_idx
  on public.support_messages(conversation_id, created_at asc);

alter table public.support_conversations enable row level security;
alter table public.support_messages enable row level security;
revoke all on public.support_conversations from public, anon, authenticated;
revoke all on public.support_messages from public, anon, authenticated;
grant all on public.support_conversations to service_role;
grant all on public.support_messages to service_role;

comment on table public.support_conversations is 'Conversas privadas de suporte entre cada conta cliente e a administração global.';
comment on table public.support_messages is 'Mensagens privadas de suporte; leitura e escrita mediadas pelo servidor autenticado.';
