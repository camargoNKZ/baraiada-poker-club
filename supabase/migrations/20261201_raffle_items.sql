-- Sorteio com vários itens: cada sorteio registra o item e o ganhador (quem já ganhou não concorre de novo).
alter table public.tournaments add column if not exists raffle_results jsonb not null default '[]'::jsonb;
alter table public.tournaments add column if not exists raffle_item text not null default '';
