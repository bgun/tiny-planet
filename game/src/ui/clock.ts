// Turning game time into what the HUD shows.
import { TIME } from '../rules';

/** 1-based day number. */
export const dayOf = (time: number) => Math.floor(time / TIME.dayLength) + 1;

/** 0–1 through the current day. */
export const dayFraction = (time: number) => (time % TIME.dayLength) / TIME.dayLength;

/** Seconds until the next production beat. */
export const nextBeatIn = (time: number) => TIME.beat - (time % TIME.beat);

/** "0:42" */
export const mmss = (seconds: number) => {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
