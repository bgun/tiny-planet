import { describe, expect, it } from 'vitest';
import { TIME } from '../rules';
import { hexDistances, isWalkable, type World } from './mapgen';
import { isDark } from './sun';
import { act, put, runFor, setup } from './testkit';
import { tick } from './sim';
import { wolfWalkable } from './wolves';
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

  it('flee or die when troops come, and the building survives', () => {
    const { world, s, farm, start } = nightFarm();
    wolf(s, start);
    // The wolf is closing in on the farm; a horseman sets out from the capital (a few seconds away).
    let m = runFor(world, s, 6.7);
    expect(m.wolves[0].target).toBe(farm);
    const guard = put(m, 0, 'horseman', world.starts[0]);
    m = act(world, m, 0, { type: 'move', unitIds: [guard], to: farm });
    m = runFor(world, m, 10);
    const b = m.structures[farm];
    expect(b.kind === 'building' && b.burned).toBeFalsy();
    expect(m.wolves.every((w) => w.tile !== farm)).toBe(true);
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

  /** Night at capital 0's farm, no troops, wolves spawning off, and a straight run of open land from the farm. */
  const openNight = () => {
    const { world, s, farm } = nightFarm();
    delete s.structures[farm];
    return { world, s, from: farm };
  };

  it('run 21 tiles a minute', () => {
    const { world, s, from } = openNight();
    const path = walkFrom(world, from, 3)!;
    const w = wolf(s, path[0]);
    w.path = path.slice(1);
    w.fleeing = true;
    expect(runFor(world, s, 8.45).wolves[0].tile).toBe(path[2]);
    expect(runFor(world, s, 8.75).wolves[0].tile).toBe(path[3]);
  });

  it('run from troops that come within 2 tiles', () => {
    const { world, s, from } = openNight();
    const path = walkFrom(world, from, 2)!;
    wolf(s, path[2]);
    put(s, 0, 'warrior', path[0]);
    const after = runFor(world, s, 10);
    const d = hexDistances(world.tiles, path[0], 6).get(after.wolves[0].tile) ?? 99;
    expect(d).toBeGreaterThan(2);
  });

  it('die when a unit steps onto them', () => {
    const { world, s, from } = openNight();
    const path = walkFrom(world, from, 1)!;
    wolf(s, path[1]);
    const h = put(s, 0, 'horseman', path[0]);
    const m = runFor(world, act(world, s, 0, { type: 'move', unitIds: [h], to: path[1] }), 8);
    expect(m.wolves).toHaveLength(0);
    expect(m.log.some((l) => /caught a wolf/.test(l.text))).toBe(true);
  });

  it('die at dusk if troops are waiting where they vanished', () => {
    const { world, state } = setup();
    const s = structuredClone(state);
    s.wolvesSpawned = 99;
    s.units = [];
    const tile = world.tiles[world.starts[0]].neighbors.find((t) => isWalkable(world.tiles[t]))!;
    expect(isDark(world.tiles[tile], 0, s.sunPhase)).toBe(false);
    wolf(s, tile);
    put(s, 0, 'warrior', tile);
    const after = runFor(world, s, TIME.dayLength * 0.6);
    expect(after.wolves).toHaveLength(0);
  });

  it('can stand on mountains', () => {
    const { world, s } = openNight();
    const mountain = world.tiles.find((t) => t.terrain === 'mountain' && isDark(t, s.time, s.sunPhase))!;
    wolf(s, mountain.id);
    expect(runFor(world, s, 1).wolves[0]).toBeDefined();
    expect(wolfWalkable(mountain)).toBe(true);
  });

  it('stay put when cornered instead of stepping onto troops', () => {
    const { world, s, from } = openNight();
    const w = wolf(s, from);
    for (const n of world.tiles[from].neighbors) if (wolfWalkable(world.tiles[n])) put(s, 0, 'warrior', n);
    const after = runFor(world, s, 20);
    const still = after.wolves.find((x) => x.id === w.id);
    expect(still?.tile).toBe(from);
  });

  /** Capital 0 at night with nobody home. */
  const emptyTown = () => {
    const { world, state } = setup();
    const s = structuredClone(state);
    s.units = [];
    s.wolvesSpawned = 99;
    const cap = world.starts[0];
    let t = 0;
    while (!isDark(world.tiles[cap], t, s.sunPhase)) t += 0.5;
    s.time = t + 1;
    return { world, s, cap };
  };

  it('in a pack of 3 destroy an undefended settlement after 20 s', () => {
    const { world, s, cap } = emptyTown();
    for (let i = 0; i < 3; i++) wolf(s, cap);
    expect(runFor(world, s, 19.8).structures[cap]?.kind).toBe('settlement');
    const after = runFor(world, s, 20.2);
    expect(after.structures[cap]?.kind).toBe('road');
    expect(after.log.some((l) => /destroyed/.test(l.text))).toBe(true);
  });

  it('gather from nearby to attack a settlement as a pack', () => {
    const { world, s, cap } = emptyTown();
    const ring = [...hexDistances(world.tiles, cap, 3)].filter(([t, d]) => d === 3 && wolfWalkable(world.tiles[t]) && !s.structures[t]).slice(0, 3);
    for (const [t] of ring) wolf(s, t);
    expect(runFor(world, s, 70).structures[cap]?.kind).toBe('road');
  });

  it('need at least 3 to destroy a settlement', () => {
    const { world, s, cap } = emptyTown();
    wolf(s, cap);
    wolf(s, cap);
    expect(runFor(world, s, 40).structures[cap]?.kind).toBe('settlement');
  });

  it('are stopped by troops arriving at the settlement', () => {
    const { world, s, cap } = emptyTown();
    for (let i = 0; i < 3; i++) wolf(s, cap);
    const road = world.tiles[cap].neighbors.find((t) => wolfWalkable(world.tiles[t]))!;
    s.structures[road] = { kind: 'road' };
    const h = put(s, 0, 'horseman', road);
    let m = runFor(world, s, 5);
    m = act(world, m, 0, { type: 'move', unitIds: [h], to: cap });
    m = runFor(world, m, 20);
    expect(m.structures[cap]?.kind).toBe('settlement');
    expect(m.wolves.every((x) => x.tile !== cap)).toBe(true);
  });

  it('leave a road behind that troops can still walk over', () => {
    const { world, s, cap } = emptyTown();
    for (let i = 0; i < 3; i++) wolf(s, cap);
    const far = [...hexDistances(world.tiles, cap, 4)].find(([t, d]) => d === 4 && wolfWalkable(world.tiles[t]) && world.tiles[t].terrain !== 'mountain')![0];
    const w = put(s, 0, 'warrior', far);
    const m = act(world, s, 0, { type: 'move', unitIds: [w], to: cap });
    expect(() => runFor(world, m, 60)).not.toThrow();
  });

  it('stop tearing down a settlement when dawn hides them', () => {
    const { world, state } = setup();
    const s = structuredClone(state);
    s.units = [];
    s.wolvesSpawned = 99;
    const cap = world.starts[0];
    // Find the end of the capital's first night, then start 8 s before dawn.
    let t = 0;
    while (!isDark(world.tiles[cap], t, s.sunPhase)) t += 0.5;
    while (isDark(world.tiles[cap], t, s.sunPhase)) t += 0.5;
    s.time = t - 8;
    for (let i = 0; i < 3; i++) wolf(s, cap);
    const after = runFor(world, s, 30);
    expect(after.structures[cap]?.kind).toBe('settlement');
    expect(after.status).toBe('playing');
  });

  it('don’t finish burning a building once day hides them', () => {
    const { world, state } = setup();
    const s = structuredClone(state);
    s.units = [];
    s.wolvesSpawned = 99;
    const cap = world.starts[0];
    const farm = world.tiles[cap].neighbors.find((n) => isWalkable(world.tiles[n]))!;
    s.structures[farm] = { kind: 'building', owner: 0, building: 'farm' };
    let t = 0;
    while (!isDark(world.tiles[farm], t, s.sunPhase)) t += 0.5;
    while (isDark(world.tiles[farm], t, s.sunPhase)) t += 0.5;
    s.time = t - 4;
    wolf(s, farm);
    const after = runFor(world, s, 20);
    const b = after.structures[farm];
    expect(b.kind === 'building' && b.burned).toBeFalsy();
  });
});
