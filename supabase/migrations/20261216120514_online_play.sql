-- Online play: a game row (joined by a 5-character code) plus an append-only log of actions.
-- Both clients replay the log through the same deterministic engine, so no game state is stored here.
--
-- Security: deliberately open (no sign-in). Anyone with the app's publishable key can read every game and
-- append actions. RLS is enabled with explicit permissive policies so that's a visible choice, not an accident.

create table public.games (
  -- 5 chars, no look-alikes (0/O, 1/I/L).
  code text primary key check (code ~ '^[2-9A-HJKMNP-Z]{5}$'),
  name text not null check (char_length(name) between 1 and 40),
  seed bigint not null,
  max_turns int not null check (max_turns between 1 and 500),
  -- Both clients must run identical rules or their replays drift apart.
  rules_version text not null,
  -- Random per-device ids (kept in localStorage); they decide who holds which seat.
  host_id text not null,
  guest_id text,
  created_at timestamptz not null default now()
);

create table public.actions (
  game_code text not null references public.games (code) on delete cascade,
  -- 1, 2, 3, ... per game. The primary key makes a double-submit (or a race) fail instead of forking the log.
  seq int not null check (seq > 0),
  player smallint not null check (player in (0, 1)),
  action jsonb not null,
  created_at timestamptz not null default now(),
  primary key (game_code, seq)
);

-- New tables aren't exposed to the Data API automatically: grant exactly what the client uses.
grant select, insert on public.games to anon, authenticated;
grant update (guest_id) on public.games to anon, authenticated;
grant select, insert on public.actions to anon, authenticated;

alter table public.games enable row level security;
alter table public.actions enable row level security;

create policy "games are public" on public.games for select to anon, authenticated using (true);
create policy "anyone can host" on public.games for insert to anon, authenticated with check (guest_id is null);
-- Joining = claiming the empty guest seat, once.
create policy "claim the guest seat" on public.games for update to anon, authenticated
  using (guest_id is null)
  with check (guest_id is not null);

create policy "actions are public" on public.actions for select to anon, authenticated using (true);
create policy "anyone can append" on public.actions for insert to anon, authenticated with check (true);

-- Live updates: new actions, and the guest joining.
alter publication supabase_realtime add table public.games, public.actions;
