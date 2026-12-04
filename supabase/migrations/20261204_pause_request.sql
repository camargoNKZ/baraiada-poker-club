-- Pedido de pausa do dealer (motivo, quem pediu, quando). Só um admin pausa o relógio.
alter table public.tournaments add column if not exists pause_request jsonb;
