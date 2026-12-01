-- Pedido de entrada com o bônus buy-in marcado (checkbox): aprovados juntos pelo Financeiro.
alter table public.player_requests add column if not exists with_bonus boolean not null default false;
