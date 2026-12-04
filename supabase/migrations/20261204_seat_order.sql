-- Ordem em que o jogador saiu no sorteio de mesas; dentro de cada mesa ela vira a posição (1, 2, 3...).
alter table public.players add column if not exists draw_order integer;
