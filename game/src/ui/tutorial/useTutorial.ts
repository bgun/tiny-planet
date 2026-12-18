// Runs the tutorial against the live game: works out which card is current, holds the clock while an info or action
// card waits for you, highlights the card's tile and flies the camera to it.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameState } from '../../engine/state';
import { isDark } from '../../engine/sun';
import type { GameApi } from '../useGame';
import { currentStep, TUTORIAL_STEPS } from './steps';

/** The highlighted tile alternates between these, every PULSE_MS. */
const PULSE = ['#facc15', '#fef9c3'];
const PULSE_MS = 500;

export const useTutorial = (game: GameApi, active: boolean, onEnd: () => void) => {
  const { session, setHold, setExtraMarks, focusTile } = game;
  const [index, setIndex] = useState(0);
  /** The game as it was when the current card appeared. */
  const start = useRef<GameState | null>(null);
  /** Game time it got dark at the player's capital (null while it's light). */
  const darkSince = useRef<number | null>(null);
  const [pulse, setPulse] = useState(0);

  /** The card whose tile the camera last flew to. */
  const lastFocused = useRef(-1);

  // Reset as soon as the tutorial stops (finished, skipped, or the menu opened), so the next one starts clean at the
  // first card. (Resetting when it starts would be too late: that render still has the old card.)
  useEffect(() => {
    if (active) return;
    setIndex(0);
    start.current = null;
    darkSince.current = null;
    lastFocused.current = -1;
  }, [active]);

  // Move on as soon as the current card is done (and past any later ones already done).
  useEffect(() => {
    if (!active || !session) return;
    const { world, state } = session;
    start.current ??= state;
    const dark = isDark(world.tiles[world.starts[game.me]], state.time, state.sunPhase);
    if (!dark) darkSince.current = null;
    else darkSince.current ??= state.time;
    const next = currentStep(TUTORIAL_STEPS, index, { world, state, start: start.current, darkSince: darkSince.current });
    if (next !== index) {
      start.current = state;
      setIndex(next);
    }
  }, [active, session, index, game.me]);

  const step = active ? TUTORIAL_STEPS[index] : null;
  const target = step && session ? (step.target?.(session.world, session.state) ?? null) : null;

  // The clock waits on info and action cards, and runs while you watch.
  useEffect(() => {
    setHold(!!step && step.kind !== 'watch');
  }, [step, setHold]);
  useEffect(() => () => setHold(false), [setHold]);

  // Fly to each new card's tile (the first card's is the opening shot's).
  useEffect(() => {
    if (!active || index === lastFocused.current) return;
    lastFocused.current = index;
    if (index > 0 && target !== null) focusTile(target);
  }, [active, index, target, focusTile]);

  // A pulsing highlight on the card's tile.
  useEffect(() => {
    if (target === null) return;
    const id = window.setInterval(() => setPulse((p) => (p + 1) % PULSE.length), PULSE_MS);
    return () => window.clearInterval(id);
  }, [target]);
  useEffect(() => {
    setExtraMarks(target !== null ? [{ tile: target, color: PULSE[pulse] }] : []);
  }, [target, pulse, setExtraMarks]);
  useEffect(() => () => setExtraMarks([]), [setExtraMarks]);

  const next = useCallback(() => {
    if (!step || step.kind !== 'info' || step.final) return;
    start.current = session?.state ?? null;
    setIndex((i) => Math.min(i + 1, TUTORIAL_STEPS.length - 1));
  }, [step, session]);

  return { step, index, total: TUTORIAL_STEPS.length, next, skip: onEnd };
};
