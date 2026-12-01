-- O agendador também roda perto do horário marcado do torneio (para o lembrete de 1 hora antes).
select cron.unschedule('baraiada-push-tick');
select cron.schedule('baraiada-push-tick', '10 seconds', $cmd$
  select net.http_post(
    url := 'https://baraiada-poker-club.vercel.app/api/push/tick',
    headers := jsonb_build_object('content-type', 'application/json', 'x-cron-secret', (select value from public.app_secrets where name = 'cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 8000
  )
  where exists (
    select 1 from public.tournaments
     where status = 'active'
       and (timer_started_at is not null
            or (starts_at is not null and not start_reminded
                and (extract(epoch from now()) * 1000)::bigint between starts_at - 3600000 and starts_at + 3600000))
  );
$cmd$);
