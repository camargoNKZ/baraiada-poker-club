-- Prêmio em fichas para o jogador que mais investiu (anunciado no intervalo, depois que todos pagaram).
alter table public.tournaments add column if not exists top_spender_chips integer;
alter table public.tournaments add column if not exists top_spender_player_ids bigint[] not null default '{}';
alter table public.tournaments add column if not exists top_spender_delivered_at bigint;
