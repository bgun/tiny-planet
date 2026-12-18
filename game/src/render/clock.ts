// Smooth rendering between simulation ticks: the scene draws at up to VISUALS.fps, the game ticks at 10 Hz.
import { TIME } from '../rules';

/** When the latest tick ran (performance.now() ms); set by the game loop. 0 = paused / no ticks yet. */
export const tickClock = { at: 0, paused: true };

/** Seconds since the latest tick, 0–TIME.tick. */
export const sinceTick = () =>
  tickClock.paused || !tickClock.at ? 0 : Math.min(TIME.tick, Math.max(0, (performance.now() - tickClock.at) / 1000));

/** Game time to draw at: the state's time plus how far we are into the next tick. */
export const renderTime = (stateTime: number) => stateTime + sinceTick();
