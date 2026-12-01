-- Modelos de torneio: configuração completa salva para reaproveitar em "Começar novo torneio".
create table if not exists public.tournament_models (
  id bigint generated always as identity primary key,
  name text not null,
  config jsonb not null,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);
alter table public.tournament_models enable row level security;
revoke all on public.tournament_models from anon, authenticated;
