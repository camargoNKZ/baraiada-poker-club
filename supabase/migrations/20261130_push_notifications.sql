-- Notificações (Web Push) da troca de nível para quem abriu o painel no celular.
create table if not exists public.push_subscriptions (
  endpoint text primary key,
  p256dh text not null,
  auth text not null,
  user_agent text not null default '',
  painel_seen_at bigint not null,   -- última vez que o aparelho esteve com o painel aberto
  created_at bigint not null
);
create index if not exists push_subscriptions_seen_idx on public.push_subscriptions (painel_seen_at);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;

-- Último nível já avisado, para não mandar a mesma notificação duas vezes.
alter table public.tournaments add column if not exists push_notified_index integer;

-- Segredos do servidor (chaves das notificações e do agendador). Só o servidor (service role) lê.
create table if not exists public.app_secrets (
  name text primary key,
  value text not null,
  created_at bigint not null
);
alter table public.app_secrets enable row level security;
revoke all on public.app_secrets from anon, authenticated;
insert into public.app_secrets (name, value, created_at)
values ('cron_secret', encode(extensions.gen_random_bytes(24), 'hex'), (extract(epoch from now()) * 1000)::bigint)
on conflict (name) do nothing;
