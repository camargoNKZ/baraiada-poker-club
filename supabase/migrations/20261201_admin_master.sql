-- Administrador master (organização do torneio): autoaprovação e ações ocultas na tela Histórico.
alter table public.admin_profiles add column if not exists is_master boolean not null default false;
