-- Incremento na premiação (ex.: fundo do torneio anual pago mensalmente). Somado ao prêmio depois do rake.
alter table public.tournaments add column if not exists prize_bonus integer not null default 0;
alter table public.tournaments add column if not exists prize_bonus_note text not null default '';
