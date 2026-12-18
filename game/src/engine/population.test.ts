import { describe, expect, it } from 'vitest';
import { act, landPath, rich, runFor, setup } from './testkit';
import { hexDistances, isWalkable } from './mapgen';
import { popCap, totalPop } from './population';
import { ECONOMY } from '../rules';
import type { GameState, Structure } from './state';

const settlementAt = (s: GameState, tile: number) => {
  const st = s.structures[tile];
  if (st?.kind !== 'settlement') throw new Error(`no settlement at ${tile}`);
  return st;
};

/** A second settlement of player 0 `dist` road-tiles from the capital, joined by road. */
const twoTowns = (dist = 6) => {
  const { world, state } = setup();
  const a = world.starts[0];
  const far = [...hexDistances(world.tiles, a, dist).entries()].find(
    ([t, d]) => d === dist && isWalkable(world.tiles[t]) && landPath(world, a, t).length === dist + 1,
  )![0];
  const path = landPath(world, a, far);
  const s = rich(state);
  for (const t of path.slice(1, -1)) s.structures[t] = { kind: 'road' };
  s.structures[far] = { kind: 'settlement', owner: 0, capital: false, paid: {}, level: 1, villagers: 2, growth: 0 } as Structure;
  settlementAt(s, a).villagers = 2;
  return { world, s, a, b: far, path };
};

describe('population lives in settlements', () => {
  it('grows one villager every ECONOMY.growthSeconds (30 s) while under the food cap, then pauses at the cap', () => {
    const { world, state } = setup();
    const cap = world.starts[0];
    const v0 = settlementAt(state, cap).villagers;
    expect(ECONOMY.growthSeconds).toBe(30);
    expect(totalPop(state, 0)).toBeLessThan(popCap(world, state, 0));
    expect(settlementAt(runFor(world, state, 29.9), cap).villagers).toBe(v0);
    const s1 = runFor(world, state, 30.05);
    expect(settlementAt(s1, cap).villagers).toBe(v0 + 1);
    expect(totalPop(s1, 0)).toBe(popCap(world, s1, 0));
    const s2 = runFor(world, s1, 120);
    expect(settlementAt(s2, cap).villagers).toBe(v0 + 1);
  });

  it('grows up to 3× faster with lots of spare food', () => {
    const { world, state } = setup();
    const cap = world.starts[0];
    const s = structuredClone(state);
    // Plenty of farms: far more food than people.
    const plains = world.tiles.filter((t) => t.terrain === 'plains' && !s.structures[t.id]).slice(0, 8);
    for (const t of plains) s.structures[t.id] = { kind: 'building', owner: 0, building: 'farm' };
    expect(popCap(world, s, 0) - totalPop(s, 0)).toBeGreaterThan(10);
    const v0 = settlementAt(s, cap).villagers;
    expect(settlementAt(runFor(world, s, 9.5), cap).villagers).toBe(v0);
    expect(settlementAt(runFor(world, s, 10.5), cap).villagers).toBe(v0 + 1);
  });

  it('trains a unit from that settlement’s villagers', () => {
    const { world, state } = setup();
    const cap = world.starts[0];
    const s = act(world, state, 0, { type: 'train', tile: cap, unit: 'warrior' });
    expect(settlementAt(s, cap).villagers).toBe(settlementAt(state, cap).villagers - 1);
    expect(s.units.filter((u) => u.tile === cap && u.owner === 0)).toHaveLength(2);
  });

  it('takes a new building’s villager from the nearest settlement by road', () => {
    const { world, s, a, b, path } = twoTowns(6);
    const spot = world.tiles[b].neighbors.find((t) => isWalkable(world.tiles[t]) && !s.structures[t] && !path.includes(t))!;
    const next = act(world, s, 0, { type: 'buildBuilding', tile: spot, building: 'farm' });
    expect(settlementAt(next, b).villagers).toBe(1);
    expect(settlementAt(next, a).villagers).toBe(2);
  });

  it('moves 3 villagers to found a settlement', () => {
    const { world, s, a, path } = twoTowns(6);
    delete s.structures[path[path.length - 1]];
    settlementAt(s, a).villagers = 5;
    const site = path[path.length - 1];
    const next = act(world, s, 0, { type: 'foundSettlement', tile: site });
    expect(settlementAt(next, a).villagers).toBe(2);
    expect(settlementAt(next, site).villagers).toBe(3);
  });

  it('returns a disbanded unit’s villager to the nearest settlement', () => {
    const { world, s, b, path } = twoTowns(6);
    const unit = s.units.find((u) => u.owner === 0)!;
    unit.tile = path[path.length - 2];
    const next = act(world, s, 0, { type: 'disbandUnit', unitId: unit.id });
    expect(settlementAt(next, b).villagers).toBe(3);
  });

  it('shrinks by one per beat when food runs short, never below zero', () => {
    const { world, state } = setup();
    const cap = world.starts[0];
    const s = structuredClone(state);
    settlementAt(s, cap).villagers = 7;
    const before = totalPop(s, 0);
    const after = runFor(world, s, 5 * 60 + 0.05);
    expect(totalPop(after, 0)).toBe(before - 5);
    expect(settlementAt(after, cap).villagers).toBeGreaterThanOrEqual(0);
  });
});
