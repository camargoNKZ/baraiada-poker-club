-- Agendador das notificações: a cada 10 segundos, só enquanto houver torneio com o relógio rodando,
-- chama o servidor, que confere se o nível mudou e avisa os celulares.
create extension if not exists pg_net;
create extension if not exists pg_cron;
select cron.schedule('baraiada-push-tick', '10 seconds', $cmd$
  select net.http_post(
    url := 'https://baraiada-poker-club.vercel.app/api/push/tick',
    headers := jsonb_build_object('content-type', 'application/json', 'x-cron-secret', (select value from public.app_secrets where name = 'cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 8000
  )
  where exists (select 1 from public.tournaments where status = 'active' and timer_started_at is not null);
$cmd$);
