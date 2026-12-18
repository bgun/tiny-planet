// Wolves roam the dark, avoid troops, and burn unguarded buildings. In daylight they freeze and vanish.
import { TIME, WOLVES } from '../rules';
import { startBurn } from './burning';
import { hexDistances, isWalkable, type World } from './mapgen';
import { rngStep } from './rng';
import { isDark } from './sun';
import type { GameState, Wolf } from './state';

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
const explore = (world: World, from: number, radius: number, feared: Set<number>) => {
  const prev = new Map<number, number>([[from, -1]]);
  const dist = new Map<number, number>([[from, 0]]);
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    const t = queue[i];
    if (dist.get(t)! >= radius) continue;
    for (const nb of world.tiles[t].neighbors) {
      if (prev.has(nb) || feared.has(nb) || !isWalkable(world.tiles[nb])) continue;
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
    isWalkable(world.tiles[id]) && !near.has(id) && !troops.has(id) && dark(id) && (anywhere || reach.has(id));
  let options = world.tiles.filter((t) => fits(t.id, false));
  if (!options.length) options = world.tiles.filter((t) => fits(t.id, true));
  if (!options.length) return false;
  const tile = options[Math.floor(rand(state) * options.length)].id;
  state.wolves.push({ id: state.nextWolfId++, tile, path: [], progress: 0, target: null, fleeing: false });
  return true;
};

/** Troops came onto the wolf's tile: it dashes to a free neighbor and runs for the dark. Gone if cornered. */
const driveOff = (world: World, state: GameState, wolf: Wolf, feared: Set<number>) => {
  const s = state.structures[wolf.tile];
  if (s?.kind === 'building' && s.burning?.by === 'wolf') delete s.burning;
  const exits = world.tiles[wolf.tile].neighbors.filter((n) => isWalkable(world.tiles[n]) && !feared.has(n));
  if (!exits.length) {
    state.wolves = state.wolves.filter((w) => w.id !== wolf.id);
    return;
  }
  wolf.tile = exits[Math.floor(rand(state) * exits.length)];
  const { dist, pathTo } = explore(world, wolf.tile, 4, feared);
  const away = [...dist.keys()].filter((t) => dist.get(t)! >= 2 && isDark(world.tiles[t], state.time, state.sunPhase));
  wolf.path = away.length ? pathTo(away[Math.floor(rand(state) * away.length)]) : [];
  wolf.progress = 0;
  wolf.target = null;
  wolf.fleeing = wolf.path.length > 0;
};

/** At a tile: keep burning, hunt the nearest unguarded building, or wander. */
const decide = (world: World, state: GameState, wolf: Wolf, feared: Set<number>) => {
  if (wolf.fleeing && wolf.path.length) return;
  wolf.fleeing = false;
  if (huntable(state, wolf.tile, feared)) {
    wolf.target = wolf.tile;
    wolf.path = [];
    startBurn(state, wolf.tile, 'wolf');
    return;
  }
  const { dist, pathTo } = explore(world, wolf.tile, WOLVES.huntRadius, feared);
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
  const steps = world.tiles[wolf.tile].neighbors.filter((n) => isWalkable(world.tiles[n]) && !feared.has(n));
  wolf.path = steps.length ? [steps[Math.floor(rand(state) * steps.length)]] : [];
};

export const advanceWolves = (world: World, state: GameState) => {
  // One new wolf each day, as night falls on the capitals (half a day in).
  if (Math.floor((state.time + TIME.dayLength / 2) / TIME.dayLength + 1e-9) > state.wolvesSpawned) {
    if (spawn(world, state)) state.wolvesSpawned++;
  }
  const feared = fearedTiles(world, state);
  for (const wolf of [...state.wolves]) {
    if (feared.has(wolf.tile)) {
      driveOff(world, state, wolf, feared);
      continue;
    }
    if (!isDark(world.tiles[wolf.tile], state.time, state.sunPhase)) continue;
    if (!wolf.path.length) {
      decide(world, state, wolf, feared);
      if (!wolf.path.length) continue;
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
  }
};
