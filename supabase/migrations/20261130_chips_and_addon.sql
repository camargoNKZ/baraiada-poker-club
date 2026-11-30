-- Fichas disponíveis no clube (configuração geral) e fichas do stack/add-on de cada torneio.
create table if not exists public.club_settings (
  key text primary key,
  value jsonb not null,
  updated_at bigint not null,
  updated_by text not null default ''
);
alter table public.club_settings enable row level security;
revoke all on public.club_settings from anon, authenticated;
insert into public.club_settings (key, value, updated_at)
values ('chips', '[100, 500, 1000, 5000, 25000, 100000]'::jsonb, (extract(epoch from now()) * 1000)::bigint)
on conflict (key) do nothing;

alter table public.tournaments add column if not exists starting_stack integer;
alter table public.tournaments add column if not exists addon_chips integer;
