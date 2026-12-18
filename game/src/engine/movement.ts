// Units walk tile to tile in real time. A move order gives every unit in the stack the same path and pace.
import { TIME } from '../rules';
import { arrive, fight } from './combat';
import { log, say } from './actions';
import { enemyWall, isTraversable, stepFactor, unitDef } from './logic';
import { quickestRoutes, routeTo } from './route';
import { WALLS } from '../rules';
import { isDark } from './sun';
import type { World } from './mapgen';
import type { GameState, PlayerId, Unit } from './state';

/**
 * Quickest path along traversable tiles from `from` to `to` (excluding `from`, ending at `to`); null if none. Roads
 * are quicker than open land, so a longer road can win over a shorter way across country.
 * For player `owner`, other players' walls are only ever the destination (to break in), never a way through.
 */
export const findPath = (world: World, state: GameState, from: number, to: number, owner?: PlayerId): number[] | null => {
  if (from === to) return [];
  const prev = quickestRoutes(world, state, from, {
    enter: (nb) => isTraversable(world, state, nb) && (owner === undefined || nb === to || !enemyWall(state, owner, nb)),
    goal: to,
  });
  return routeTo(prev, to);
};

/**
 * Is this unit between steps? Leftover time from its last step carries into the next one (under a tick's worth), so a
 * unit that has only that much progress hasn't really set off yet: a new order or a hunt can still turn it.
 */
export const betweenSteps = (u: Unit) => u.progress * u.stepTime < TIME.tick - 1e-9;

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
    const midStep = u.path.length > 0 && !betweenSteps(u);
    const from = midStep ? u.path[0] : u.tile;
    const rest = findPath(world, state, from, to, u.owner);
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

/**
 * Units held up by an enemy wall on `tile`: troops standing on it are fought first (they get the wall's bonus); with
 * nobody left on it, every besieger wears it down by a tick a tick. When it falls it's gone and they walk on in.
 */
const besiege = (state: GameState, units: Unit[], tile: number) => {
  const wall = state.walls[tile];
  // Attackers of each player (normally just one side) work separately; the first stack decides who fights.
  const attackers = units.filter((u) => u.owner === units[0].owner);
  if (state.units.some((u) => u.tile === tile && u.owner === wall.owner)) {
    fight(state, attackers, tile);
    return;
  }
  wall.damage += TIME.tick * attackers.length;
  if (wall.damage + 1e-6 < WALLS[wall.material].breakSeconds) return;
  delete state.walls[tile];
  say(state, tile, 'Breached!');
  log(state, `${state.players[attackers[0].owner].name} broke through ${state.players[wall.owner].name === 'You' ? 'your' : `${state.players[wall.owner].name}'s`} ${WALLS[wall.material].name.toLowerCase()}`, attackers[0].owner);
};

/** Move every walking unit; units reaching a tile on the same tick arrive together, one group per owner and tile. */
export const advanceUnits = (world: World, state: GameState) => {
  const arrivals = new Map<string, { owner: PlayerId; tile: number; ids: number[] }>();
  const sieges = new Map<number, Unit[]>();
  for (const u of state.units) {
    if (!u.path.length) continue;
    // An enemy wall ahead: wait beside it and break it down (see besiege).
    if (enemyWall(state, u.owner, u.path[0])) {
      sieges.set(u.path[0], [...(sieges.get(u.path[0]) ?? []), u]);
      continue;
    }
    u.progress += TIME.tick / u.stepTime;
    if (u.progress < 1 - 1e-6) continue;
    const key = `${u.owner}:${u.path[0]}`;
    const group = arrivals.get(key) ?? { owner: u.owner, tile: u.path[0], ids: [] };
    group.ids.push(u.id);
    arrivals.set(key, group);
  }
  for (const [tile, units] of sieges) besiege(state, units, tile);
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
      // Time left over from this tick carries into the next step, so short road steps don't round up to whole ticks.
      const spare = Math.max(0, u.progress - 1) * u.stepTime;
      u.path.shift();
      u.stepTime = u.path.length ? stepSeconds(state, tile, u.path[0], u.speed) : 0;
      u.progress = u.path.length ? spare / u.stepTime : 0;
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
      !findPath(world, state, units[0].tile, wolf.tile, units[0].owner);
    if (lost) {
      // The wolf got away (onto a mountain, out of reach, or into daylight).
      if (wolf) say(state, units[0].tile, 'Lost it…');
      for (const u of units) {
        delete u.hunting;
        // Finish the step underway, then stop.
        u.path = betweenSteps(u) ? [] : u.path.slice(0, 1);
      }
      continue;
    }
    // Between steps: head for wherever the wolf is now.
    if (units.every(betweenSteps) && units[0].path.at(-1) !== wolf.tile) orderMove(world, state, units, wolf.tile);
  }
};
