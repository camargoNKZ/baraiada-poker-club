-- Depois do sorteio de mesas, quem se inscreve vai sozinho para a mesa com menos jogadores em jogo
-- (empate: sorteada) e entra na última posição dela.
create or replace function public.assign_seat_after_draw()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_table text;
begin
  if coalesce(new.table_no, '') <> '' then return new; end if;
  if not exists (select 1 from tournaments where id = new.tournament_id and seat_draw_at is not null) then return new; end if;
  select p.table_no into v_table
    from players p
   where p.tournament_id = new.tournament_id and coalesce(p.table_no, '') <> ''
   group by p.table_no
   order by count(*) filter (where p.status <> 'eliminated'), random()
   limit 1;
  if v_table is null then return new; end if;
  new.table_no := v_table;
  new.draw_order := coalesce((select max(draw_order) from players where tournament_id = new.tournament_id), 0) + 1;
  return new;
end;
$$;

revoke all on function public.assign_seat_after_draw() from public, anon, authenticated;

drop trigger if exists players_assign_seat on public.players;
create trigger players_assign_seat before insert on public.players
  for each row execute function public.assign_seat_after_draw();
