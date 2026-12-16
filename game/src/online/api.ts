// Online play over Supabase: a `games` row joined by code, plus an append-only `actions` log.
// Both clients replay the log through the deterministic engine. See supabase/migrations/*_online_play.sql.
import { createClient, type RealtimeChannel } from '@supabase/supabase-js';
import type { Action } from '../engine/actions';
import type { PlayerId } from '../engine/state';
import { BUILDINGS, ECONOMY, TECHS, TERRAIN, UNITS, VICTORY, WORLD } from '../rules';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

/** No sign-in: the tables are public by design. */
const supabase = url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;

export const onlineEnabled = !!supabase;

const db = () => {
  if (!supabase) throw new OnlineError('Online play is not configured (see game/.env.example).');
  return supabase;
};

export class OnlineError extends Error {}

/** 31 characters with no look-alikes (0/O, 1/I/L). Must match the CHECK in the migration. */
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const CODE_LENGTH = 5;

export const normalizeCode = (raw: string) =>
  raw
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .slice(0, CODE_LENGTH);

const randomCode = () =>
  Array.from(crypto.getRandomValues(new Uint32Array(CODE_LENGTH)), (n) => CODE_ALPHABET[n % CODE_ALPHABET.length]).join('');

/** A random id per device, kept in localStorage. It decides which seat you hold when (re)joining. */
export const deviceId = (() => {
  const k = 'tp.deviceId';
  let id = localStorage.getItem(k);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(k, id);
  }
  return id;
})();

/** Fingerprint of the rule tables: two clients with different rules would replay to different states. */
export const rulesVersion = (() => {
  const text = JSON.stringify({ TERRAIN, WORLD, BUILDINGS, UNITS, TECHS, ECONOMY, VICTORY });
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
})();

export interface OnlineGame {
  code: string;
  name: string;
  seed: number;
  maxTurns: number;
  hostId: string;
  guestId: string | null;
}

interface GameRow {
  code: string;
  name: string;
  seed: number;
  max_turns: number;
  rules_version: string;
  host_id: string;
  guest_id: string | null;
}

const fromRow = (r: GameRow): OnlineGame => ({
  code: r.code,
  name: r.name,
  seed: Number(r.seed),
  maxTurns: r.max_turns,
  hostId: r.host_id,
  guestId: r.guest_id,
});

const UNIQUE_VIOLATION = '23505';

/** Create a game and get its join code (retries on the rare code collision). */
export const createGame = async (name: string, maxTurns: number, seed: number): Promise<OnlineGame> => {
  for (let attempt = 0; attempt < 5; attempt++) {
    const row = {
      code: randomCode(),
      name: name.trim().slice(0, 40) || 'Tiny Planet',
      seed,
      max_turns: maxTurns,
      rules_version: rulesVersion,
      host_id: deviceId,
    };
    const { data, error } = await db().from('games').insert(row).select().single<GameRow>();
    if (!error) return fromRow(data);
    if (error.code !== UNIQUE_VIOLATION) throw new OnlineError(error.message);
  }
  throw new OnlineError('Could not create a game code, try again');
};

/** Join by code. Rejoining your own game (as host or guest) gives you your seat back. */
export const joinGame = async (rawCode: string): Promise<{ game: OnlineGame; me: PlayerId }> => {
  const code = normalizeCode(rawCode);
  const { data, error } = await db().from('games').select().eq('code', code).maybeSingle<GameRow>();
  if (error) throw new OnlineError(error.message);
  if (!data) throw new OnlineError(`No game with code ${code}`);
  if (data.rules_version !== rulesVersion) throw new OnlineError('That game uses different rules (update both apps)');
  if (data.host_id === deviceId) return { game: fromRow(data), me: 0 };
  if (data.guest_id === deviceId) return { game: fromRow(data), me: 1 };
  if (data.guest_id) throw new OnlineError('That game already has two players');

  // Claim the empty guest seat; the RLS policy only allows this while guest_id is null.
  const claim = await db().from('games').update({ guest_id: deviceId }).eq('code', code).is('guest_id', null).select().maybeSingle<GameRow>();
  if (claim.error) throw new OnlineError(claim.error.message);
  if (!claim.data) throw new OnlineError('Someone else just joined that game');
  return { game: fromRow(claim.data), me: 1 };
};

export interface LoggedAction {
  seq: number;
  player: PlayerId;
  action: Action;
}

export const fetchActions = async (code: string): Promise<LoggedAction[]> => {
  const { data, error } = await db().from('actions').select('seq, player, action').eq('game_code', code).order('seq');
  if (error) throw new OnlineError(error.message);
  return data as LoggedAction[];
};

/** Append an action. Fails if that seq is already taken (the log moved on without us). */
export const pushAction = async (code: string, entry: LoggedAction) => {
  const { error } = await db().from('actions').insert({ game_code: code, ...entry });
  if (error) throw new OnlineError(error.code === UNIQUE_VIOLATION ? 'Out of sync, reloading the game' : error.message);
};

/** Live updates for one game: new actions and the guest joining. Returns an unsubscribe function. */
export const subscribe = (
  code: string,
  handlers: { onAction: (a: LoggedAction) => void; onGame: (g: OnlineGame) => void; onStatus?: (ok: boolean) => void },
) => {
  const channel: RealtimeChannel = db()
    .channel(`game-${code}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'actions', filter: `game_code=eq.${code}` }, (p) => {
      const r = p.new as { seq: number; player: PlayerId; action: Action };
      handlers.onAction({ seq: r.seq, player: r.player, action: r.action });
    })
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'games', filter: `code=eq.${code}` }, (p) =>
      handlers.onGame(fromRow(p.new as GameRow)),
    )
    .subscribe((status) => handlers.onStatus?.(status === 'SUBSCRIBED'));
  return () => {
    void db().removeChannel(channel);
  };
};

/** The last online game this device was in, for a one-tap rejoin. */
export const lastOnlineCode = {
  get: () => localStorage.getItem('tp.lastOnline'),
  set: (code: string) => localStorage.setItem('tp.lastOnline', code),
};
