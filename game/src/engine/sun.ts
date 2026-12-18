// The sun circles the equator once per day. Night is local: whichever half of the planet faces away.
import { TIME } from '../rules';
import type { Tile, World } from './mapgen';

const DEG = Math.PI / 180;
const DARK_DOT = Math.cos(TIME.nightAngle * DEG);
/** At time 0 the later-rising capital is this far past dawn. */
const START_PAST_DAWN = 15 * DEG;

export const sunAngle = (time: number, phase: number) => phase + (2 * Math.PI * time) / TIME.dayLength;

/** Unit vector toward the sun. */
export const sunDirection = (time: number, phase: number): [number, number, number] => {
  const a = sunAngle(time, phase);
  return [Math.cos(a), 0, Math.sin(a)];
};

/** How directly the sun shines on a tile: 1 overhead, 0 at the horizon, negative at night. */
export const sunHeight = (tile: Pick<Tile, 'center'>, time: number, phase: number) => {
  const [x, , z] = sunDirection(time, phase);
  return tile.center[0] * x + tile.center[2] * z;
};

export const isDark = (tile: Pick<Tile, 'center'>, time: number, phase: number) => sunHeight(tile, time, phase) < DARK_DOT;

const longitude = (tile: Pick<Tile, 'center'>) => Math.atan2(tile.center[2], tile.center[0]);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Sun angle at time 0 such that both capitals are in morning light (the later one just past dawn). */
export const sunPhaseFor = (world: Pick<World, 'tiles' | 'starts'>) => {
  const [a, b] = world.starts.map((t) => longitude(world.tiles[t]));
  // The sun's angle grows over time, so the capital at the larger (wrapped) longitude sees dawn last.
  const later = wrap(b - a) > 0 ? b : a;
  return later - Math.PI / 2 + START_PAST_DAWN;
};
