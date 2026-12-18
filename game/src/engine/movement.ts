// Units walk tile to tile in real time. A move order gives every unit in the stack the same path and pace.
import { TIME } from '../rules';
import { arrive } from './combat';
import { isTraversable, stepFactor, unitDef } from './logic';
import { isDark } from './sun';
import type { World } from './mapgen';
import type { GameState, PlayerId, Unit } from './state';

/** Shortest path along traversable tiles from `from` to `to` (excluding `from`, ending at `to`); null if none. */
export const findPath = (world: World, state: GameState, from: number, to: number): number[] | null => {
  if (from === to) return [];
  const prev = new Map<number, number>([[from, -1]]);
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    const t = queue[i];
    for (const nb of world.tiles[t].neighbors) {
      if (prev.has(nb) || !isTraversable(world, state, nb)) continue;
      prev.set(nb, t);
      if (nb === to) {
        const path: number[] = [];
        for (let x = to; x !== from; x = prev.get(x)!) path.unshift(x);
        return path;
      }
      queue.push(nb);
    }
  }
  return null;
};

/** Seconds one step takes at `speed` tiles per minute. */
export const stepSeconds = (state: GameState, from: number, to: number, speed: number) => (60 / speed) * stepFactor(state, from, to);

/** A stack's pace: its slowest member's speed. */
export const stackSpeed = (units: Unit[]) => Math.min(...units.map((u) => unitDef(u.type).speed));

/**
 * Send units (sharing a tile) along `path`. A unit already mid-step finishes that step first, then follows the
 * new route from there.
 */
export const orderMove = (world: World, state: GameState, units: Unit[], to: number): boolean => {
  const speed = stackSpeed(units);
  // Work out every route first, so a stack either all goes or doesn't move at all.
  const routes = units.map((u) => {
    // A unit already mid-step finishes that step, then follows the new route from there.
    const midStep = u.path.length > 0 && u.progress > 0;
    const from = midStep ? u.path[0] : u.tile;
    const rest = findPath(world, state, from, to);
    return { u, midStep, path: rest && (midStep ? [from, ...rest] : rest) };
  });
  if (routes.some((r) => !r.path)) return false;
  for (const { u, midStep, path } of routes) {
    u.path = path!;
    u.speed = speed;
    if (!midStep) {
      u.progress = 0;
      u.stepTime = u.path.length ? stepSeconds(state, u.tile, u.path[0], speed) : 0;
    }
  }
  return true;
};

/** Move every walking unit; units reaching a tile on the same tick arrive together, one group per owner and tile. */
export const advanceUnits = (world: World, state: GameState) => {
  const arrivals = new Map<string, { owner: PlayerId; tile: number; ids: number[] }>();
  for (const u of state.units) {
    if (!u.path.length) continue;
    u.progress += TIME.tick / u.stepTime;
    if (u.progress < 1 - 1e-6) continue;
    const key = `${u.owner}:${u.path[0]}`;
    const group = arrivals.get(key) ?? { owner: u.owner, tile: u.path[0], ids: [] };
    group.ids.push(u.id);
    arrivals.set(key, group);
  }
  for (const { tile, ids } of arrivals.values()) {
    const units = state.units.filter((u) => ids.includes(u.id));
    if (!units.length) continue;
    // The road may have vanished under them: stop where they are.
    if (!isTraversable(world, state, tile)) {
      for (const u of units) Object.assign(u, { path: [], progress: 0 });
      continue;
    }
    arrive(world, state, units, tile);
    for (const u of state.units) {
      if (!ids.includes(u.id) || u.tile !== tile) continue;
      u.path.shift();
      u.progress = 0;
      u.stepTime = u.path.length ? stepSeconds(state, tile, u.path[0], u.speed) : 0;
    }
  }
};

/**
 * Hunters re-route toward their wolf whenever they're between steps. They give up (and stand where they are) when
 * the wolf is gone, hidden by daylight, or somewhere they can't go (a mountain).
 */
export const advanceHunts = (world: World, state: GameState) => {
  const groups = new Map<string, Unit[]>();
  for (const u of state.units) {
    if (u.hunting === undefined) continue;
    const key = `${u.owner}:${u.tile}:${u.hunting}`;
    groups.set(key, [...(groups.get(key) ?? []), u]);
  }
  for (const units of groups.values()) {
    const wolf = state.wolves.find((w) => w.id === units[0].hunting);
    const lost =
      !wolf ||
      !isDark(world.tiles[wolf.tile], state.time, state.sunPhase) ||
      !isTraversable(world, state, wolf.tile) ||
      !findPath(world, state, units[0].tile, wolf.tile);
    if (lost) {
      for (const u of units) {
        delete u.hunting;
        // Finish the step underway, then stop.
        u.path = u.progress > 0 ? u.path.slice(0, 1) : [];
      }
      continue;
    }
    // Between steps: head for wherever the wolf is now.
    if (units.every((u) => u.progress === 0) && units[0].path.at(-1) !== wolf.tile) orderMove(world, state, units, wolf.tile);
  }
};
