-- Time chip: fichas extras para quem faz a entrada ainda no 1º nível do torneio.
alter table public.tournaments add column if not exists time_chip integer;
alter table public.financial_transactions add column if not exists time_chip integer not null default 0;
create or replace function public.record_purchase(
  p_tournament_id integer,
  p_player_id bigint,
  p_kind text,
  p_quantity integer,
  p_unit_amount integer,
  p_total_amount integer,
  p_payment_method text default '',
  p_note text default '',
  p_request_id bigint default null,
  p_resolved_by uuid default null
) returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_player public.players%rowtype;
  v_tx_id bigint;
  v_type text;
  v_max integer;
  v_bonus integer;
  v_time_chip integer;
  v_level integer;
  v_started bigint;
  v_remaining integer;
  v_tc integer := 0;
  v_ref bigint;
  v_qty integer := greatest(1, coalesce(p_quantity, 1));
  v_now bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
begin
  if p_kind not in ('entry', 'reentry', 'addon', 'bonus', 'payment') then
    raise exception 'Lançamento inválido.' using errcode = 'P0001';
  end if;

  select type, max_buyins, bonus_value, time_chip, current_level, timer_started_at, timer_paused_seconds
    into v_type, v_max, v_bonus, v_time_chip, v_level, v_started, v_remaining from public.tournaments where id = p_tournament_id and status = 'active';
  if not found then
    raise exception 'Este torneio não está mais ativo.' using errcode = 'P0001';
  end if;

  select * into v_player from public.players
   where id = p_player_id and tournament_id = p_tournament_id
   for update;
  if not found then
    raise exception 'Jogador não encontrado neste torneio.' using errcode = 'P0001';
  end if;

  if p_request_id is not null then
    update public.player_requests
       set status = 'approved', resolved_at = v_now, resolved_by = p_resolved_by
     where id = p_request_id and status = 'pending'
    returning requested_at into v_ref;
    if not found then
      raise exception 'Solicitação não encontrada ou já resolvida.' using errcode = 'P0001';
    end if;
  end if;

  -- Bônus buy-in: compra opcional, uma por jogador, depois da primeira entrada.
  if p_kind = 'bonus' then
    if coalesce(v_bonus, 0) <= 0 then
      raise exception 'Este torneio não tem bônus buy-in.' using errcode = 'P0001';
    end if;
    if v_player.entries < 1 then
      raise exception 'Lance a primeira entrada antes do bônus.' using errcode = 'P0001';
    end if;
    if v_player.bonus_buys >= 1 then
      raise exception 'Este jogador já comprou o bônus buy-in.' using errcode = 'P0001';
    end if;
    -- O bônus só vale junto com a entrada: depois de uma reentrada não pode mais.
    if v_player.reentries > 0 then
      raise exception 'O bônus buy-in só pode ser comprado junto com a entrada.' using errcode = 'P0001';
    end if;
  end if;

  if p_kind in ('reentry', 'addon') and v_player.entries < 1 then
    raise exception 'Lance a primeira entrada antes de reentradas ou add-ons.' using errcode = 'P0001';
  end if;
  if p_kind = 'addon' and v_player.addons >= 1 then
    raise exception 'Este jogador já lançou o add-on deste torneio.' using errcode = 'P0001';
  end if;
  -- Regras do tipo de torneio.
  if p_kind in ('entry', 'reentry') then
    if v_type = 'Freezeout' and (p_kind = 'reentry' or v_player.entries + v_qty > 1) then
      raise exception 'No Freezeout cada jogador tem uma única entrada (sem reentrada).' using errcode = 'P0001';
    end if;
    if v_type = 'Reentrada limitada' and v_max is not null and v_player.entries + v_player.reentries + v_qty > v_max then
      raise exception 'Limite de % entradas + reentradas por jogador neste torneio (restam %).', v_max, greatest(0, v_max - v_player.entries - v_player.reentries) using errcode = 'P0001';
    end if;
  end if;
  -- O add-on é a última compra: depois dele não há mais reentradas.
  if p_kind = 'reentry' and v_player.addons >= 1 then
    raise exception 'Depois do add-on não é possível fazer reentrada.' using errcode = 'P0001';
  end if;

  -- Vale a hora do pedido do jogador (não a da aprovação).
  v_ref := coalesce(v_ref, v_now);
  -- Time chip: entrada feita ainda no 1º nível (relógio não iniciado ou 1º nível ainda correndo), uma por jogador.
  if p_kind = 'entry' and coalesce(v_time_chip, 0) > 0 and v_player.entries = 0 and coalesce(v_level, 0) = 0
     and (v_started is null or v_ref - v_started < coalesce(v_remaining, 0)::bigint * 1000) then
    v_tc := v_time_chip;
  end if;

  insert into public.financial_transactions
    (tournament_id, player_id, kind, quantity, unit_amount, total_amount, payment_method, note, created_at, voided_at, time_chip)
  values
    (p_tournament_id, p_player_id, p_kind, case when p_kind = 'payment' then 1 else greatest(1, p_quantity) end,
     p_unit_amount, p_total_amount, coalesce(p_payment_method, ''), coalesce(p_note, ''), v_now, null, v_tc)
  returning id into v_tx_id;

  if p_kind = 'entry' then
    update public.players
       set entries = entries + greatest(1, p_quantity),
           status = case when status = 'registered' then 'active' else status end
     where id = p_player_id;
  elsif p_kind = 'reentry' then
    -- A reentrada devolve ao jogo quem tinha sido eliminado (vale quantas vezes for, até o fim do 1º intervalo).
    update public.players
       set reentries = reentries + greatest(1, p_quantity),
           status = 'active', eliminated_at = null, self_eliminated = false, farewell_message = ''
     where id = p_player_id;
  elsif p_kind = 'addon' then
    update public.players set addons = addons + greatest(1, p_quantity) where id = p_player_id;
  elsif p_kind = 'bonus' then
    update public.players set bonus_buys = bonus_buys + 1 where id = p_player_id;
  end if;

  return v_tx_id;
exception
  when unique_violation then
    raise exception 'Este jogador já lançou o add-on ou o bônus deste torneio.' using errcode = 'P0001';
end;
$$;


