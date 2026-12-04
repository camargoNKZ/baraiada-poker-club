-- Sorteio de mesas (exclusivo do admin master): quando foi feito; o painel mostra a lista enquanto estiver preenchido.
alter table public.tournaments add column if not exists seat_draw_at bigint;
