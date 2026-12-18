import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { applyAction, IllegalActionError, type Action } from '../engine/actions';
import { attackChance, reachableTiles } from '../engine/logic';
import { generateWorld, type World } from '../engine/mapgen';
import { tick } from '../engine/sim';
import { isDark } from '../engine/sun';
import { createInitialState, type BattleReport, type GameState, type PlayerId } from '../engine/state';
import { TIME } from '../rules';
import { tickClock } from '../render/clock';
import type { TileMark } from '../render/Highlights';
import { INTRO_SECONDS, type FocusRequest } from '../render/Scene';

export interface Session {
  world: World;
  state: GameState;
}

export interface NewGameConfig {
  seed: number;
  maxDays: number | null;
  /** A tutorial game (see engine createInitialState and ui/tutorial). */
  tutorial?: boolean;
}

/** At most this many simulation steps per animation frame (catching up after a hiccup). */
const MAX_TICKS_PER_FRAME = 10;

export const useGame = () => {
  const [session, setSessionState] = useState<Session | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  /** Units selected to move together (one unit, or a whole stack). */
  const [movingUnits, setMovingUnits] = useState<number[] | null>(null);
  /** Battles already shown, by id. */
  const [seenBattle, setSeenBattle] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [focus, setFocus] = useState<FocusRequest | null>(null);
  /** The clock stops while the main menu is open, or when the player pauses. */
  const [paused, setPaused] = useState(true);
  const [userPaused, setUserPaused] = useState(false);
  /** The tutorial holds the clock while a card waits for you. */
  const [hold, setHold] = useState(false);
  /** Extra tile highlights (the tutorial's target). */
  const [extraMarks, setExtraMarks] = useState<TileMark[]>([]);
  const stopped = paused || userPaused || hold;
  const me: PlayerId = 0;

  const sessionRef = useRef<Session | null>(null);
  const setSession = useCallback((next: Session | null) => {
    sessionRef.current = next;
    setSessionState(next);
  }, []);

  const flash = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((t) => (t === msg ? null : t)), 2600);
  }, []);

  // The game clock: run fixed ticks to keep up with real time.
  useEffect(() => {
    tickClock.paused = stopped;
    if (stopped) return;
    let frame = 0;
    let last = performance.now();
    let carry = 0;
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      carry = Math.min(carry + (now - last) / 1000, TIME.tick * MAX_TICKS_PER_FRAME);
      last = now;
      const cur = sessionRef.current;
      if (!cur || cur.state.status !== 'playing' || carry < TIME.tick) return;
      let state = cur.state;
      while (carry >= TIME.tick) {
        state = tick(cur.world, state);
        carry -= TIME.tick;
      }
      tickClock.at = now - carry * 1000;
      setSession({ ...cur, state });
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [stopped, setSession]);

  const newGame = useCallback(
    ({ seed, maxDays, tutorial }: NewGameConfig) => {
      const world = generateWorld(seed);
      const state = createInitialState(world, {
        maxDays,
        tutorial,
        players: [
          { name: 'You', isAI: false },
          { name: 'AI', isAI: true },
        ],
      });
      setSession({ world, state });
      setUserPaused(false);
      setSeenBattle(0);
      setMovingUnits(null);
      // The opening shot zooms in on the capital; its panel opens once the shot lands (unless you've tapped something).
      setSelected(null);
      setFocus({ tile: world.starts[me], nonce: Date.now(), intro: true });
      window.setTimeout(() => {
        if (sessionRef.current?.world === world) setSelected((cur) => cur ?? world.starts[me]);
      }, INTRO_SECONDS * 1000);
    },
    [me, setSession],
  );

  const quit = useCallback(() => setSession(null), [setSession]);

  /** Do something as this device's player. Returns the new state, or null (with a toast) if it wasn't allowed. */
  const dispatch = useCallback(
    (action: Action): GameState | null => {
      const cur = sessionRef.current;
      if (!cur) return null;
      try {
        const state = applyAction(cur.world, cur.state, me, action);
        setSession({ ...cur, state });
        return state;
      } catch (e) {
        if (e instanceof IllegalActionError) flash(e.message);
        else throw e;
        return null;
      }
    },
    [me, flash, setSession],
  );

  /** The oldest battle not shown yet. */
  const battle: BattleReport | null = useMemo(
    () => session?.state.battles.find((b) => b.id > seenBattle) ?? null,
    [session, seenBattle],
  );
  const dismissBattle = useCallback(() => {
    if (battle) setSeenBattle(battle.id);
  }, [battle]);


  /**
   * Where the selected unit(s) can go (and how). Only recomputed when the selection, the map's tiles, or who stands
   * where changes — not on every tick (each tick makes a new state object).
   */
  const reachKey = session
    ? `${Object.keys(session.state.structures).length}|${session.state.units.map((u) => `${u.owner}${u.tile}`).join(',')}`
    : '';
  const reach = useMemo(() => {
    const cur = sessionRef.current;
    if (!cur || !movingUnits) return null;
    const units = cur.state.units.filter((u) => movingUnits.includes(u.id));
    return units.length ? { units, tiles: reachableTiles(cur.world, cur.state, units) } : null;
  }, [reachKey, movingUnits]);

  const reachMarks = useMemo((): TileMark[] => {
    const cur = sessionRef.current;
    if (!reach || !cur) return [];
    return [...reach.tiles].map(([tile, r]) => ({
      tile,
      color: r.kind === 'move' ? '#4ade80' : attackChance(cur.state, reach.units, tile) >= 0.5 ? '#f97316' : '#ef4444',
    }));
  }, [reach]);
  const marks = useMemo(() => (extraMarks.length ? [...reachMarks, ...extraMarks] : reachMarks), [reachMarks, extraMarks]);

  /** Send the selected unit(s) toward `tile`, or after the wolf on it. */
  const moveTo = useCallback(
    (tile: number) => {
      if (!reach?.tiles.has(tile)) return;
      const cur = sessionRef.current;
      const wolf = cur?.state.wolves.find(
        (w) => w.tile === tile && isDark(cur.world.tiles[tile], cur.state.time, cur.state.sunPhase),
      );
      if (wolf) dispatch({ type: 'hunt', unitIds: reach.units.map((u) => u.id), wolfId: wolf.id });
      else dispatch({ type: 'move', unitIds: reach.units.map((u) => u.id), to: tile });
      setMovingUnits(null);
      setSelected(tile);
    },
    [reach, dispatch],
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

  const nameOf = useCallback((p: PlayerId) => sessionRef.current?.state.players[p].name ?? '', []);

  /** Dev/testing only: replace the game state wholesale. */
  const devSetState = useCallback(
    (state: GameState) => {
      const cur = sessionRef.current;
      if (cur) setSession({ ...cur, state });
    },
    [setSession],
  );

  /** Dev/testing only: run the clock forward `seconds` at once. */
  const runFor = useCallback(
    (seconds: number) => {
      const cur = sessionRef.current;
      if (!cur) return;
      let state = cur.state;
      for (let t = 0; t < seconds && state.status === 'playing'; t += TIME.tick) state = tick(cur.world, state);
      setSession({ ...cur, state });
    },
    [setSession],
  );

  return {
    devSetState,
    runFor,
    session,
    me,
    nameOf,
    selected,
    setSelected,
    movingUnits,
    setMovingUnits,
    battle,
    dismissBattle,
    marks,
    toast,
    focus,
    focusTile,
    paused,
    setPaused,
    userPaused,
    setUserPaused,
    setHold,
    setExtraMarks,
    newGame,
    quit,
    dispatch,
    onTileTap,
  };
};

export type GameApi = ReturnType<typeof useGame>;
