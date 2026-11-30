-- Votação anônima para "salvar" o próximo colocado: o admin propõe um valor e os jogadores restantes votam.
create table if not exists public.bubble_proposals (
  id bigint generated always as identity primary key,
  tournament_id integer not null references public.tournaments(id) on delete cascade,
  place integer not null,
  amount integer not null,
  status text not null default 'open' check (status in ('open', 'approved', 'rejected', 'cancelled')),
  voter_ids bigint[] not null,          -- jogadores com direito a voto (os que estavam em jogo)
  created_at bigint not null,
  created_by uuid,
  resolved_at bigint
);
create unique index if not exists bubble_proposals_one_open on public.bubble_proposals (tournament_id) where status = 'open';
create table if not exists public.bubble_votes (
  proposal_id bigint not null references public.bubble_proposals(id) on delete cascade,
  player_id bigint not null,
  accept boolean not null,
  created_at bigint not null,
  primary key (proposal_id, player_id)
);
alter table public.bubble_proposals enable row level security;
alter table public.bubble_votes enable row level security;
revoke all on public.bubble_proposals, public.bubble_votes from anon, authenticated;
