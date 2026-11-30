-- Diagnóstico das notificações: resultado do último envio e quando o aparelho confirmou o recebimento.
alter table public.push_subscriptions
  add column if not exists last_sent_at bigint,
  add column if not exists last_status integer,
  add column if not exists last_error text not null default '',
  add column if not exists last_received_at bigint;
