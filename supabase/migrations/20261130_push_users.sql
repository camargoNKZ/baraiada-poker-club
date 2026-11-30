-- Notificações por pessoa: o aparelho inscrito fica ligado ao usuário logado (avisos de solicitação e pagamento).
alter table public.push_subscriptions add column if not exists user_id uuid;
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);
