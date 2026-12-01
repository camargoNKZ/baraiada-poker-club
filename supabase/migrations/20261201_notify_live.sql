-- Aviso em tempo real enviado pelo próprio banco (não depende do formato da chave de API no servidor).
create or replace function public.notify_live() returns void
language sql security definer set search_path = public as $$
  select realtime.send(jsonb_build_object('at', (extract(epoch from clock_timestamp()) * 1000)::bigint), 'changed', 'baraiada-tournament', false);
$$;
revoke all on function public.notify_live() from public, anon, authenticated;
grant execute on function public.notify_live() to service_role;
