import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { applyAction, IllegalActionError, startGame, type Action } from '../engine/actions';
import { runAiTurn } from '../engine/ai';
import { attackChance, reachableTiles } from '../engine/logic';
import { generateWorld, type World } from '../engine/mapgen';
import { createInitialState, type BattleReport, type GameState, type PlayerId, type TurnReport } from '../engine/state';
import {
  createGame,
  fetchActions,
  joinGame,
  lastOnlineCode,
  OnlineError,
  pushAction,
  subscribe,
  type LoggedAction,
  type OnlineGame,
} from '../online/api';
import type { TileMark } from '../render/Highlights';
import type { FocusRequest } from '../render/Scene';

export interface Session {
  world: World;
  state: GameState;
}

export interface NewGameConfig {
  seed: number;
  maxTurns: number;
}

export interface OnlineInfo {
  code: string;
  name: string;
  /** False until a second player has joined (the host waits in the lobby). */
  opponentJoined: boolean;
  /** Realtime connection is up. */
  connected: boolean;
}

const AI_DELAY_MS = 450;

const onlineStart = (game: OnlineGame): Session => {
  const world = generateWorld(game.seed);
  const state = startGame(
    world,
    createInitialState(world, {
      maxTurns: game.maxTurns,
      players: [
        { name: 'Host', isAI: false },
        { name: 'Guest', isAI: false },
      ],
    }),
  );
  return { world, state };
};

/** Replay a logged action list onto a starting state. */
const replay = (start: Session, log: LoggedAction[]): GameState =>
  log.reduce((state, entry) => applyAction(start.world, state, entry.action), start.state);

export const useGame = () => {
  const [session, setSessionState] = useState<Session | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  /** Units selected to move together (one unit, or a whole stack). */
  const [movingUnits, setMovingUnits] = useState<number[] | null>(null);
  /** Battles already shown, by id. */
  const [seenBattle, setSeenBattle] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [focus, setFocus] = useState<FocusRequest | null>(null);
  /** Turn reports already dismissed, keyed "turn:player". */
  const [seenReports, setSeenReports] = useState<ReadonlySet<string>>(new Set());
  /** Which player this device controls (always 0 vs the AI). */
  const [me, setMe] = useState<PlayerId>(0);
  const [online, setOnline] = useState<OnlineInfo | null>(null);

  // Refs so local commits and incoming realtime actions always build on the latest state.
  const sessionRef = useRef<Session | null>(null);
  const startRef = useRef<Session | null>(null);
  const seqRef = useRef(0);
  const pushChain = useRef<Promise<void>>(Promise.resolve());
  const unsubscribeRef = useRef<(() => void) | null>(null);

  const setSession = useCallback((next: Session | null) => {
    sessionRef.current = next;
    setSessionState(next);
  }, []);

  const flash = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((t) => (t === msg ? null : t)), 2600);
  }, []);

  const resetView = useCallback((home: number) => {
    setSeenReports(new Set());
    // Don't replay battles from before (re)joining. Called right after the session is set.
    setSeenBattle((sessionRef.current?.state.nextBattleId ?? 1) - 1);
    setSelected(home);
    setMovingUnits(null);
    setFocus({ tile: home, nonce: Date.now() });
  }, []);

  const leaveOnline = useCallback(() => {
    unsubscribeRef.current?.();
    unsubscribeRef.current = null;
    setOnline(null);
  }, []);

  useEffect(() => () => unsubscribeRef.current?.(), []);

  const newGame = useCallback(
    ({ seed, maxTurns }: NewGameConfig) => {
      leaveOnline();
      const world = generateWorld(seed);
      const state = startGame(
        world,
        createInitialState(world, {
          maxTurns,
          players: [
            { name: 'You', isAI: false },
            { name: 'AI', isAI: true },
          ],
        }),
      );
      setMe(0);
      setSession({ world, state });
      resetView(world.starts[0]);
    },
    [leaveOnline, resetView, setSession],
  );

  // --- Online ---------------------------------------------------------------------

  /** Rebuild the whole game from the server's log (on load, or after getting out of sync). */
  const resync = useCallback(
    async (code: string) => {
      const start = startRef.current;
      if (!start) return;
      const log = await fetchActions(code);
      seqRef.current = log.length;
      setSession({ world: start.world, state: replay(start, log) });
    },
    [setSession],
  );

  const enterOnline = useCallback(
    async (game: OnlineGame, seat: PlayerId) => {
      leaveOnline();
      const start = onlineStart(game);
      startRef.current = start;
      setMe(seat);
      lastOnlineCode.set(game.code);
      setOnline({ code: game.code, name: game.name, opponentJoined: !!game.guestId, connected: false });
      await resync(game.code);
      resetView(start.world.starts[seat]);

      unsubscribeRef.current = subscribe(game.code, {
        onAction: (entry) => {
          if (entry.seq <= seqRef.current) return; // our own action echoing back, or a duplicate
          const cur = sessionRef.current;
          if (entry.seq !== seqRef.current + 1 || !cur) {
            void resync(game.code); // missed something: rebuild from the log
            return;
          }
          try {
            const state = applyAction(cur.world, cur.state, entry.action);
            seqRef.current = entry.seq;
            setSession({ ...cur, state });
          } catch {
            void resync(game.code);
          }
        },
        onGame: (g) => setOnline((o) => (o ? { ...o, opponentJoined: !!g.guestId } : o)),
        onStatus: (connected) => {
          setOnline((o) => (o ? { ...o, connected } : o));
          if (connected) void resync(game.code); // catch up on anything sent while we were away
        },
      });
    },
    [leaveOnline, resetView, resync, setSession],
  );

  const runOnline = useCallback(
    async (task: () => Promise<{ game: OnlineGame; me: PlayerId }>) => {
      try {
        const { game, me: seat } = await task();
        await enterOnline(game, seat);
        return true;
      } catch (e) {
        flash(e instanceof OnlineError ? e.message : 'Could not reach the server');
        return false;
      }
    },
    [enterOnline, flash],
  );

  const hostOnline = useCallback(
    (name: string, maxTurns: number, seed: number) => runOnline(async () => ({ game: await createGame(name, maxTurns, seed), me: 0 })),
    [runOnline],
  );

  const joinOnline = useCallback((code: string) => runOnline(() => joinGame(code)), [runOnline]);

  const quit = useCallback(() => {
    leaveOnline();
    setSession(null);
  }, [leaveOnline, setSession]);

  // --- Actions ----------------------------------------------------------------------

  /**
   * Apply actions locally (stopping early if `until` says so), then, online, append them to the shared log in order.
   * Returns the new state, or null (with a toast) if nothing applied.
   */
  const commit = useCallback(
    (actions: Action[], until?: (s: GameState) => boolean): GameState | null => {
      const cur = sessionRef.current;
      if (!cur) return null;
      if (online && cur.state.current !== me) {
        flash("It's not your turn");
        return null;
      }
      let state = cur.state;
      const applied: Action[] = [];
      try {
        for (const action of actions) {
          state = applyAction(cur.world, state, action);
          applied.push(action);
          if (until?.(state)) break;
        }
      } catch (e) {
        if (e instanceof IllegalActionError) flash(e.message);
        else throw e;
      }
      if (!applied.length) return null;
      setSession({ ...cur, state });

      if (online) {
        const code = online.code;
        for (const action of applied) {
          const entry: LoggedAction = { seq: ++seqRef.current, player: me, action };
          pushChain.current = pushChain.current
            .then(() => pushAction(code, entry))
            .catch((e: unknown) => {
              flash(e instanceof OnlineError ? e.message : 'Connection problem, resyncing');
              return resync(code);
            });
        }
      }
      return state;
    },
    [online, me, flash, setSession, resync],
  );

  const dispatch = useCallback((action: Action) => commit([action]), [commit]);

  /** The current player's start-of-turn report, until dismissed. */
  const report: TurnReport | null = useMemo(() => {
    if (!session || session.state.status !== 'playing') return null;
    const r = session.state.reports[session.state.current];
    return r && r.turn === session.state.turn && !seenReports.has(`${r.turn}:${r.player}`) ? r : null;
  }, [session, seenReports]);

  const dismissReport = useCallback(() => {
    if (report) setSeenReports((cur) => new Set(cur).add(`${report.turn}:${report.player}`));
  }, [report]);

  /** The oldest battle not shown yet (yours and your opponent's), so a turn with several fights shows each. */
  const battle: BattleReport | null = useMemo(
    () => session?.state.battles.find((b) => b.id > seenBattle) ?? null,
    [session, seenBattle],
  );

  const dismissBattle = useCallback(() => {
    if (battle) setSeenBattle(battle.id);
  }, [battle]);

  // Let the AI take its turn once its report card is dismissed, after a short beat.
  const aiTurn = !online && !!session && session.state.status === 'playing' && session.state.players[session.state.current].isAI;
  useEffect(() => {
    if (!aiTurn || !session || report || battle) return;
    const t = window.setTimeout(() => {
      const cur = sessionRef.current;
      if (cur) setSession({ ...cur, state: runAiTurn(cur.world, cur.state) });
    }, AI_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [aiTurn, session, report, battle, setSession]);

  const myTurn = !!session && session.state.status === 'playing' && session.state.current === me && (!online || online.opponentJoined);

  /** Where the selected unit(s) can go this turn (and how). */
  const reach = useMemo(() => {
    if (!session || !movingUnits) return null;
    const units = session.state.units.filter((u) => movingUnits.includes(u.id));
    return units.length ? { units, tiles: reachableTiles(session.world, session.state, units) } : null;
  }, [session, movingUnits]);

  const marks = useMemo((): TileMark[] => {
    if (reach && session) {
      return [...reach.tiles].map(([tile, r]) => ({
        tile,
        color: r.kind === 'move' ? '#4ade80' : attackChance(session.state, reach.units, tile) >= 0.5 ? '#f97316' : '#ef4444',
      }));
    }
    return [];
  }, [reach, session]);

  /** Walk the selected unit(s) along the path to `tile`, one engine move per step (a battle ends it). */
  const moveTo = useCallback(
    (tile: number) => {
      if (!reach) return;
      const target = reach.tiles.get(tile);
      if (!target) return;
      const ids = reach.units.map((u) => u.id);
      const battlesBefore = sessionRef.current?.state.nextBattleId ?? 0;
      const state = commit(
        target.path.map((to): Action => ({ type: 'move', unitIds: ids, to })),
        (s) => s.nextBattleId !== battlesBefore,
      );
      const left = state?.units.filter((u) => ids.includes(u.id)) ?? [];
      if (!left.length || left.every((u) => u.movesLeft <= 0)) setMovingUnits(null);
      else setMovingUnits(left.map((u) => u.id));
      setSelected(left[0]?.tile ?? tile);
    },
    [reach, commit],
  );

  const onTileTap = useCallback(
    (tile: number) => {
      if (!session) return;
      if (movingUnits) {
        if (reach?.tiles.has(tile)) return moveTo(tile);
        setMovingUnits(null);
      }
      setSelected((cur) => (cur === tile ? null : tile));
    },
    [session, movingUnits, reach, moveTo],
  );


  const focusTile = useCallback((tile: number) => setFocus({ tile, nonce: Date.now() }), []);

  /** "You" for this device's player, otherwise the player's name. */
  const nameOf = useCallback(
    (p: PlayerId) => (p === me && online ? 'You' : (sessionRef.current?.state.players[p].name ?? '')),
    [me, online],
  );

  /** Dev/testing only: replace the game state wholesale. */
  const devSetState = useCallback(
    (state: GameState) => {
      const cur = sessionRef.current;
      if (cur) setSession({ ...cur, state });
    },
    [setSession],
  );

  return {
    devSetState,
    session,
    me,
    myTurn,
    online,
    nameOf,
    selected,
    setSelected,
    movingUnits,
    setMovingUnits,
    battle,
    dismissBattle,
    marks,
    report,
    dismissReport,
    toast,
    focus,
    focusTile,
    aiTurn,
    newGame,
    hostOnline,
    joinOnline,
    quit,
    dispatch,
    onTileTap,
  };
};

export type GameApi = ReturnType<typeof useGame>;
