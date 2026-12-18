import { describe, expect, it } from 'vitest';
import { TIME } from '../rules';
import { hexDistances, isWalkable, type World } from './mapgen';
import { isDark } from './sun';
import { act, put, runFor, setup } from './testkit';
import { tick } from './sim';
import type { GameState, Wolf } from './state';

const wolf = (s: GameState, tile: number): Wolf => {
  const w: Wolf = { id: s.nextWolfId++, tile, path: [], progress: 0, target: null, fleeing: false };
  s.wolves.push(w);
  return w;
};

/** Walkable tiles exactly `d` walking steps from `from` (through walkable land), with the path. */
const walkFrom = (world: World, from: number, d: number): number[] | null => {
  const prev = new Map<number, number>([[from, -1]]);
  const depth = new Map<number, number>([[from, 0]]);
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    const t = queue[i];
    if (depth.get(t) === d) {
      const path: number[] = [];
      for (let x = t; x !== -1; x = prev.get(x)!) path.unshift(x);
      return path;
    }
    for (const nb of world.tiles[t].neighbors) {
      if (prev.has(nb) || !isWalkable(world.tiles[nb])) continue;
      prev.set(nb, t);
      depth.set(nb, depth.get(t)! + 1);
      queue.push(nb);
    }
  }
  return null;
};

/** Night at the capitals, no troops, no spawning surprises: a farm next to capital 0 and a wolf 3 steps away. */
const nightFarm = () => {
  const { world, state } = setup();
  const s = structuredClone(state);
  s.units = [];
  s.wolvesSpawned = 99;
  const cap = world.starts[0];
  const farm = world.tiles[cap].neighbors.find((t) => isWalkable(world.tiles[t]) && walkFrom(world, t, 3))!;
  // Start just after dusk at the farm.
  let t = 0;
  while (!isDark(world.tiles[farm], t, s.sunPhase)) t += 0.5;
  s.time = t + 1;
  s.structures[farm] = { kind: 'building', owner: 0, building: 'farm' };
  const path = walkFrom(world, farm, 3)!;
  expect(isDark(world.tiles[farm], s.time, s.sunPhase)).toBe(true);
  return { world, s, farm, start: path[3] };
};

describe('wolves', () => {
  it('appear one per day as night falls on the capitals', () => {
    const { world, state } = setup();
    expect(runFor(world, state, 89).wolves).toHaveLength(0);
    expect(runFor(world, state, 90.2).wolves).toHaveLength(1);
    expect(runFor(world, state, 2 * TIME.dayLength + 90.2).wolves).toHaveLength(3);
  });

  it('spawn in the dark, away from settlements', () => {
    const { world, state } = setup();
    const s = runFor(world, state, 90.2);
    const w = s.wolves[0];
    expect(isDark(world.tiles[w.tile], s.time, s.sunPhase)).toBe(true);
    for (const t of world.starts) expect(hexDistances(world.tiles, t, 3).has(w.tile)).toBe(false);
  });

  it('freeze in daylight', () => {
    const { world, state } = setup();
    const s = structuredClone(state);
    s.wolvesSpawned = 99;
    const lit = world.tiles[world.starts[0]].neighbors.find((t) => isWalkable(world.tiles[t]))!;
    const w = wolf(s, lit);
    const after = runFor(world, s, 30);
    expect(after.wolves.find((x) => x.id === w.id)).toMatchObject({ tile: lit, progress: 0 });
  });

  it('hunt down and burn an unguarded building', () => {
    const { world, s, farm, start } = nightFarm();
    wolf(s, start);
    const after = runFor(world, s, 75);
    const b = after.structures[farm];
    expect(b.kind === 'building' && b.burned).toBe(true);
  });

  it('leave guarded buildings alone', () => {
    const { world, s, farm, start } = nightFarm();
    put(s, 0, 'warrior', farm);
    const w = wolf(s, start);
    const after = runFor(world, s, 75);
    const b = after.structures[farm];
    expect(b.kind === 'building' && b.burned).toBeFalsy();
    expect(after.wolves.find((x) => x.id === w.id)!.target).not.toBe(farm);
  });

  it('are driven off by troops arriving, and the building survives', () => {
    const { world, s, farm, start } = nightFarm();
    wolf(s, start);
    // The wolf is one step from the farm; a horseman sets out from the capital (10 s away).
    let m = runFor(world, s, 45);
    expect(m.wolves[0].target).toBe(farm);
    const guard = put(m, 0, 'horseman', world.starts[0]);
    m = act(world, m, 0, { type: 'move', unitIds: [guard], to: farm });
    m = runFor(world, m, 30);
    const b = m.structures[farm];
    expect(b.kind === 'building' && b.burned).toBeFalsy();
    expect(m.wolves[0].tile).not.toBe(farm);
  });

  it('never end a tick on a tile with troops', () => {
    const { world, state } = setup(11);
    let s = structuredClone(state);
    s.time = 85;
    s.wolvesSpawned = 0;
    // Troops shuttle between the capital and its neighbors (roads).
    const cap = world.starts[0];
    const ring = world.tiles[cap].neighbors.filter((t) => isWalkable(world.tiles[t]));
    for (const t of ring) s.structures[t] = { kind: 'road' };
    const ids = ring.map((t) => put(s, 0, 'warrior', t));
    for (let i = 0; i < 2 * TIME.dayLength * 10; i++) {
      if (i % 300 === 0) {
        ids.forEach((id, k) => {
          const u = s.units.find((x) => x.id === id);
          if (u && !u.path.length) s = act(world, s, 0, { type: 'move', unitIds: [id], to: ring[(k + i / 300 + 1) % ring.length] });
        });
      }
      s = tick(world, s);
      const troopTiles = new Set(s.units.map((u) => u.tile));
      for (const w of s.wolves) expect(troopTiles.has(w.tile)).toBe(false);
    }
  });
});
