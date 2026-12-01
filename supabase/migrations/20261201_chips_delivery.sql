-- Entrega de fichas: o Financeiro marca quando entregou as fichas de cada compra.
alter table public.financial_transactions add column if not exists chips_delivered_at bigint;
alter table public.financial_transactions add column if not exists chips_delivered_by uuid;
