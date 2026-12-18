// Wolves roam the dark, run from troops, and burn unguarded buildings. In daylight they freeze and vanish.
// Any unit that catches one (steps onto it, or is waiting where it reappears at dusk) kills it.
import { TIME, WOLVES } from '../rules';
import { startBurn } from './burning';
import { hexDistances, type Tile, type World } from './mapgen';
import { log, say } from './actions';
import { rngStep } from './rng';
import { isDark } from './sun';
import type { GameState, PlayerId, Wolf } from './state';

/** Wolves go over open land and mountains (troops can't follow onto bare mountains). */
export const wolfWalkable = (tile: Pick<Tile, 'terrain'>) =>
  tile.terrain === 'plains' || tile.terrain === 'desert' || tile.terrain === 'forest' || tile.terrain === 'mountain';

/** Wolves go where their ground allows, but never onto a wall (anyone's). */
export const wolfCanEnter = (world: World, state: GameState, tile: number) => wolfWalkable(world.tiles[tile]) && !state.walls[tile];

/** A unit caught a wolf. */
export const killWolf = (state: GameState, wolfId: number, by: PlayerId) => {
  const wolf = state.wolves.find((w) => w.id === wolfId);
  if (!wolf) return;
  state.wolves = state.wolves.filter((w) => w.id !== wolfId);
  const s = state.structures[wolf.tile];
  if (s?.kind === 'building' && s.burning?.by === 'wolf' && !state.wolves.some((w) => w.tile === wolf.tile)) delete s.burning;
  const name = state.players[by].name;
  log(state, `${name === 'You' ? 'Your' : `${name}'s`} troops caught a wolf`, by);
  say(state, wolf.tile, 'Got the wolf!');
};

const rand = (state: GameState) => {
  const [v, next] = rngStep(state.rng);
  state.rng = next;
  return v;
};

/** Tiles wolves won't enter: troops, and (with a fear radius) the tiles around them. */
const fearedTiles = (world: World, state: GameState) => {
  const out = new Set<number>();
  for (const u of state.units) {
    if (WOLVES.fearRadius <= 0) out.add(u.tile);
    else for (const t of hexDistances(world.tiles, u.tile, WOLVES.fearRadius).keys()) out.add(t);
  }
  return out;
};

const huntable = (state: GameState, tile: number, feared: Set<number>) => {
  const s = state.structures[tile];
  return s?.kind === 'building' && !s.burned && !feared.has(tile);
};

/** Walk the land from `from` (avoiding feared tiles) up to `radius` steps: distance and back-links. */
const explore = (world: World, state: GameState, from: number, radius: number, feared: Set<number>) => {
  const prev = new Map<number, number>([[from, -1]]);
  const dist = new Map<number, number>([[from, 0]]);
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    const t = queue[i];
    if (dist.get(t)! >= radius) continue;
    for (const nb of world.tiles[t].neighbors) {
      if (prev.has(nb) || feared.has(nb) || !wolfCanEnter(world, state, nb)) continue;
      prev.set(nb, t);
      dist.set(nb, dist.get(t)! + 1);
      queue.push(nb);
    }
  }
  const pathTo = (to: number) => {
    const path: number[] = [];
    for (let x = to; x !== from; x = prev.get(x)!) path.unshift(x);
    return path;
  };
  return { dist, pathTo };
};

/**
 * Pick a new wolf's den: dark open land clear of troops, not too close to any settlement but within reach of the
 * settlements of one player (alternating each night, so both sides get visitors).
 */
const spawn = (world: World, state: GameState) => {
  const towns = Object.entries(state.structures).filter(([, s]) => s.kind === 'settlement');
  const near = new Set<number>();
  for (const [t] of towns) for (const n of hexDistances(world.tiles, Number(t), WOLVES.spawnMinDistance - 1).keys()) near.add(n);
  const victim = state.wolvesSpawned % 2;
  const reach = new Set<number>();
  for (const [t, s] of towns) {
    if (s.kind === 'settlement' && s.owner === victim) {
      for (const n of hexDistances(world.tiles, Number(t), WOLVES.spawnMaxDistance).keys()) reach.add(n);
    }
  }
  const troops = new Set(state.units.map((u) => u.tile));
  const dark = (id: number) => isDark(world.tiles[id], state.time, state.sunPhase);
  const fits = (id: number, anywhere: boolean) =>
    wolfCanEnter(world, state, id) && world.tiles[id].terrain !== 'mountain' && !near.has(id) && !troops.has(id) && dark(id) && (anywhere || reach.has(id));
  let options = world.tiles.filter((t) => fits(t.id, false));
  if (!options.length) options = world.tiles.filter((t) => fits(t.id, true));
  if (!options.length) return false;
  const tile = options[Math.floor(rand(state) * options.length)].id;
  state.wolves.push({ id: state.nextWolfId++, tile, path: [], progress: 0, target: null, fleeing: false });
  return true;
};

/**
 * Troops within WOLVES.fleeRadius: the neighbor that's farthest from every unit (mountains preferred on ties), or
 * null to stay put (cornered, or nowhere better).
 */
const fleeStep = (world: World, state: GameState, wolf: Wolf, feared: Set<number>): number | null | undefined => {
  const near = new Map<number, number>(hexDistances(world.tiles, wolf.tile, WOLVES.fleeRadius + 1));
  const threats = state.units.filter((u) => (near.get(u.tile) ?? Infinity) <= WOLVES.fleeRadius);
  if (!threats.length) return undefined;
  const distTo = (t: number) => {
    let best = Infinity;
    for (const u of threats) best = Math.min(best, hexDistances(world.tiles, t, WOLVES.fleeRadius + 2).get(u.tile) ?? WOLVES.fleeRadius + 3);
    return best;
  };
  const here = distTo(wolf.tile);
  let best: number | null = null;
  let bestScore = here;
  for (const n of world.tiles[wolf.tile].neighbors) {
    if (!wolfCanEnter(world, state, n) || feared.has(n)) continue;
    const score = distTo(n) + (world.tiles[n].terrain === 'mountain' ? 0.5 : 0);
    if (score > bestScore) [best, bestScore] = [n, score];
  }
  return best;
};

/** Wolves in a pack this big go for settlements. */
const PACK = 3;

/** An undefended settlement with a pack of visible wolves within hunting range of it, nearest first. */
const packTarget = (world: World, state: GameState, wolf: Wolf, feared: Set<number>) => {
  const near = hexDistances(world.tiles, wolf.tile, WOLVES.huntRadius);
  const dark = state.wolves.filter((w) => isDark(world.tiles[w.tile], state.time, state.sunPhase));
  let best: number | null = null;
  let bestDist = Infinity;
  for (const [key, s] of Object.entries(state.structures)) {
    const t = Number(key);
    if (s.kind !== 'settlement' || feared.has(t) || !near.has(t)) continue;
    const around = hexDistances(world.tiles, t, WOLVES.huntRadius);
    if (dark.filter((w) => around.has(w.tile)).length < PACK) continue;
    if (near.get(t)! < bestDist) [best, bestDist] = [t, near.get(t)!];
  }
  return best;
};

/** At a tile: hold a settlement with the pack, keep burning, hunt the nearest unguarded building, or wander. */
const decide = (world: World, state: GameState, wolf: Wolf, feared: Set<number>) => {
  if (wolf.fleeing && wolf.path.length) return;
  wolf.fleeing = false;
  // Packs come first: gather on (and stay on) an undefended settlement.
  const town = packTarget(world, state, wolf, feared);
  if (town !== null) {
    wolf.target = town;
    if (town === wolf.tile) {
      wolf.path = [];
      return;
    }
    const { dist, pathTo } = explore(world, state, wolf.tile, WOLVES.huntRadius, feared);
    if (dist.has(town)) {
      wolf.path = pathTo(town).slice(0, 1);
      return;
    }
  }
  if (huntable(state, wolf.tile, feared)) {
    wolf.target = wolf.tile;
    wolf.path = [];
    startBurn(state, wolf.tile, 'wolf');
    return;
  }
  const { dist, pathTo } = explore(world, state, wolf.tile, WOLVES.huntRadius, feared);
  // Building tiles may not be open land (e.g. a quarry on a mountain): allow stepping onto the target itself.
  let best: number | null = null;
  let bestDist = Infinity;
  for (const [key] of Object.entries(state.structures)) {
    const t = Number(key);
    if (!huntable(state, t, feared)) continue;
    const via = world.tiles[t].neighbors.filter((n) => dist.has(n)).map((n) => dist.get(n)! + 1);
    const d = dist.has(t) ? dist.get(t)! : via.length ? Math.min(...via) : Infinity;
    if (d < bestDist) [best, bestDist] = [t, d];
  }
  if (best !== null && bestDist <= WOLVES.huntRadius) {
    wolf.target = best;
    if (dist.has(best)) wolf.path = pathTo(best);
    else {
      const via = world.tiles[best].neighbors.filter((n) => dist.has(n)).sort((a, b) => dist.get(a)! - dist.get(b)!)[0];
      wolf.path = [...pathTo(via), best];
    }
    return;
  }
  wolf.target = null;
  const steps = world.tiles[wolf.tile].neighbors.filter((n) => wolfCanEnter(world, state, n) && !feared.has(n));
  wolf.path = steps.length ? [steps[Math.floor(rand(state) * steps.length)]] : [];
};

export const advanceWolves = (world: World, state: GameState) => {
  // One new wolf each day, as night falls on the capitals (half a day in). In a tutorial the first one waits for dusk
  // at player 0's capital instead, so there's a wolf to show while it's dark there.
  const tutorialFirst = state.firstWolfAtDusk && state.wolvesSpawned === 0;
  const due = tutorialFirst
    ? isDark(world.tiles[world.starts[0]], state.time, state.sunPhase)
    : Math.floor((state.time + TIME.dayLength / 2) / TIME.dayLength + 1e-9) > state.wolvesSpawned;
  if (due) {
    if (spawn(world, state)) state.wolvesSpawned++;
  }
  const feared = fearedTiles(world, state);
  for (const wolf of [...state.wolves]) {
    const dark = isDark(world.tiles[wolf.tile], state.time, state.sunPhase);
    const waiting = state.units.find((u) => u.tile === wolf.tile);
    if (waiting) {
      // Troops are standing where it is: if it's visible (night), they catch it. By day it's hidden from them.
      if (dark) killWolf(state, wolf.id, waiting.owner);
      continue;
    }
    if (!dark) continue;
    if (!wolf.path.length || (!wolf.fleeing && wolf.progress === 0)) {
      const flee = fleeStep(world, state, wolf, feared);
      if (flee !== undefined) {
        wolf.path = flee === null ? [] : [flee];
        wolf.fleeing = flee !== null;
        wolf.target = null;
        if (flee === null) continue;
      } else if (!wolf.path.length) {
        decide(world, state, wolf, feared);
        if (!wolf.path.length) continue;
      }
    }
    wolf.progress += (TIME.tick * WOLVES.speed) / 60;
    if (wolf.progress < 1 - 1e-6) continue;
    const next = wolf.path[0];
    wolf.progress = 0;
    if (feared.has(next)) {
      // Troops got there first: think again.
      wolf.path = [];
      continue;
    }
    wolf.tile = next;
    wolf.path.shift();
    if (!wolf.fleeing) wolf.path = [];
    else if (!wolf.path.length) wolf.fleeing = false;
  }
};
