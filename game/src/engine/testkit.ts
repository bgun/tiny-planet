// Test-only helpers shared by the engine test files.
import { applyAction, type Action } from './actions';
import { generateWorld, hexDistances, isWalkable, type World } from './mapgen';
import { tick } from './sim';
import { createInitialState, type GameState, type PlayerId, type Unit } from './state';

export const setup = (seed = 7, isAI = false, maxDays: number | null = 10) => {
  const world = generateWorld(seed);
  const state = createInitialState(world, { maxDays, players: [{ name: 'A', isAI }, { name: 'B', isAI }] });
  return { world, state };
};

export const rich = (s: GameState): GameState => {
  const next = structuredClone(s);
  for (const p of next.players) for (const r of Object.keys(p.resources) as (keyof typeof p.resources)[]) p.resources[r] = 999;
  return next;
};

export const findTile = (world: World, pred: (id: number) => boolean) => world.tiles.find((t) => pred(t.id))?.id;

/** Run the clock forward `seconds` (in ticks). */
export const runFor = (world: World, state: GameState, seconds: number): GameState => {
  let s = state;
  const end = s.time + seconds - 1e-9;
  while (s.time < end && s.status === 'playing') s = tick(world, s);
  return s;
};

export const act = (world: World, state: GameState, p: PlayerId, action: Action) => applyAction(world, state, p, action);

/** Shortest walkable path from a to b (inclusive), for laying test roads. */
export const landPath = (world: World, a: number, b: number): number[] => {
  const prev = new Map<number, number>([[a, -1]]);
  const queue = [a];
  for (let i = 0; i < queue.length; i++) {
    const t = queue[i];
    if (t === b) break;
    for (const nb of world.tiles[t].neighbors) {
      if (prev.has(nb) || !isWalkable(world.tiles[nb])) continue;
      prev.set(nb, t);
      queue.push(nb);
    }
  }
  const path: number[] = [];
  for (let t = b; t !== -1; t = prev.get(t)!) path.unshift(t);
  return path;
};


/** A road heading out of capital 0: path[0] is the capital, path[1..6] are roads. Units removed. */
export const roadOut = () => {
  const { world, state } = setup();
  const cap = world.starts[0];
  const far = [...hexDistances(world.tiles, cap, 6).entries()].find(
    ([t, d]) => d === 6 && isWalkable(world.tiles[t]) && landPath(world, cap, t).length === 7,
  )![0];
  const path = landPath(world, cap, far);
  const s: GameState = structuredClone(state);
  for (const t of path.slice(1)) s.structures[t] = { kind: 'road' };
  s.units = [];
  return { world, s, path };
};

export const put = (s: GameState, owner: PlayerId, type: Unit['type'], tile: number): number => {
  const id = s.nextUnitId++;
  s.units.push({ id, owner, type, tile, path: [], progress: 0, stepTime: 0, speed: 0 });
  return id;
};
export const unit = (s: GameState, id: number) => s.units.find((u) => u.id === id);

