import { describe, expect, it } from 'vitest';
import { act, landPath, rich, runFor, setup } from './testkit';
import { hexDistances, isWalkable } from './mapgen';
import { checkVillager, foodCap, foodUpkeep, housing, popCap, totalPop } from './population';
import { income, settlementCost } from './logic';
import { ECONOMY, TIME } from '../rules';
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
  s.structures[far] = { kind: 'settlement', owner: 0, capital: false, paid: {}, villagers: 2 } as Structure;
  settlementAt(s, a).villagers = 2;
  return { world, s, a, b: far, path };
};

describe('population lives in settlements', () => {
  it('starts with 4 villagers, no settlement income, and its 5 people fed by the capital alone', () => {
    const { world, state } = setup();
    expect(settlementAt(state, world.starts[0]).villagers).toBe(4);
    expect(income(world, state, 0)).toEqual({ food: 0, wood: 0, ore: 0 });
    expect(foodUpkeep(state, 0)).toBe(0);
    // Only housing limits people now; food income says how many you can feed without eating into stores.
    expect(popCap(world, state, 0)).toBe(10);
    const s = structuredClone(state);
    const plains = world.tiles.find((t) => t.terrain === 'plains' && !s.structures[t.id])!;
    s.structures[plains.id] = { kind: 'building', owner: 0, building: 'farm' };
    // A plains farm (3 food a beat) feeds one more person at 2 food each.
    expect(foodCap(world, s, 0)).toBe(6);
  });

  it('feeds everyone beyond the capital’s own 5 from the stores: ECONOMY.foodPerPop (2) each per beat', () => {
    const { world, state } = setup();
    const s = structuredClone(state);
    s.wolves = [];
    settlementAt(s, world.starts[0]).villagers += 3;
    s.players[0].resources.food = 20;
    expect(ECONOMY.foodPerPop).toBe(2);
    expect(foodUpkeep(s, 0)).toBe(6);
    const one = runFor(world, s, TIME.beat + 0.05);
    expect(one.players[0].resources.food).toBe(14);
    expect(totalPop(one, 0)).toBe(totalPop(s, 0));
    expect(runFor(world, s, 2 * TIME.beat + 0.05).players[0].resources.food).toBe(8);
  });

  it('loses a person each beat the stores can’t feed everyone, and the food runs out', () => {
    const { world, state } = setup();
    const s = structuredClone(state);
    s.wolves = [];
    settlementAt(s, world.starts[0]).villagers += 3;
    s.players[0].resources.food = 2;
    const one = runFor(world, s, TIME.beat + 0.05);
    expect(one.players[0].resources.food).toBe(0);
    expect(totalPop(one, 0)).toBe(totalPop(s, 0) - 1);
  });

  it('never grows villagers by itself', () => {
    const { world, state } = setup();
    const cap = world.starts[0];
    const s = structuredClone(state);
    const plains = world.tiles.find((t) => t.terrain === 'plains' && !s.structures[t.id])!;
    s.structures[plains.id] = { kind: 'building', owner: 0, building: 'farm' };
    s.wolves = [];
    const v0 = settlementAt(s, cap).villagers;
    expect(settlementAt(runFor(world, s, 120), cap).villagers).toBe(v0);
  });

  it('sells a new villager for 8 food while food and housing allow', () => {
    const { world, state: start } = setup();
    const cap = world.starts[0];
    // A plains farm (+3 food): food for 5 + 3 = 8; warrior + farmer + 4 villagers = 6, so room for two more.
    const state = structuredClone(start);
    const plains = world.tiles.find((t) => t.terrain === 'plains' && !state.structures[t.id])!;
    state.structures[plains.id] = { kind: 'building', owner: 0, building: 'farm' };
    state.players[0].resources.food = 20;
    expect(ECONOMY.villagerCost).toEqual({ food: 8 });
    const v0 = settlementAt(state, cap).villagers;
    const one = act(world, state, 0, { type: 'newVillager', tile: cap });
    expect(settlementAt(one, cap).villagers).toBe(v0 + 1);
    expect(one.players[0].resources.food).toBe(12);
    // Short of food to pay with.
    const broke = structuredClone(one);
    broke.players[0].resources.food = 7;
    expect(checkVillager(world, broke, 0, cap)?.soft).toBe(true);
    // Beyond what food income feeds: allowed, the stores pay.
    const fed = structuredClone(one);
    settlementAt(fed, cap).villagers += foodCap(world, fed, 0) - totalPop(fed, 0);
    fed.players[0].resources.food = 20;
    expect(checkVillager(world, fed, 0, cap)).toBeNull();
    // At the housing limit: no more, however much food is banked.
    const full = structuredClone(one);
    settlementAt(full, cap).villagers += popCap(world, full, 0) - totalPop(full, 0);
    full.players[0].resources.food = 99;
    expect(checkVillager(world, full, 0, cap)?.soft).toBe(true);
    expect(() => act(world, full, 0, { type: 'newVillager', tile: cap })).toThrow();
    // Only at your own settlements.
    expect(checkVillager(world, one, 0, world.starts[1])?.soft).toBe(false);
  });

  it('caps people at housing: the capital houses 10 however much food there is', () => {
    const { world, state } = setup();
    const s = structuredClone(state);
    const plains = world.tiles.filter((t) => t.terrain === 'plains' && !s.structures[t.id]).slice(0, 8);
    for (const t of plains) s.structures[t.id] = { kind: 'building', owner: 0, building: 'farm' };
    expect(housing(s, 0)).toBe(10);
    expect(popCap(world, s, 0)).toBe(10);
    settlementAt(s, world.starts[0]).villagers = 20;
    expect(settlementAt(runFor(world, s, TIME.beat), world.starts[0]).villagers).toBe(20 - 1);
  });

  it('other settlements house 6 more but feed nobody', () => {
    const { world, s } = twoTowns();
    expect(housing(s, 0)).toBe(16);
    const noFarms = structuredClone(s);
    for (const [t, st] of Object.entries(noFarms.structures)) if (st.kind === 'building') delete noFarms.structures[Number(t)];
    expect(foodCap(world, noFarms, 0)).toBe(ECONOMY.capitalFeeds);
  });

  it('trains a unit from that settlement’s villagers', () => {
    const { world, state } = setup();
    const cap = world.starts[0];
    const s = act(world, rich(state), 0, { type: 'train', tile: cap, unit: 'warrior' });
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

  it('refunds half a disbanded unit’s cost, but the soldier leaves (no cheap villagers)', () => {
    const { world, s, b, path } = twoTowns(6);
    const unit = s.units.find((u) => u.owner === 0)!;
    unit.tile = path[path.length - 2];
    const food = s.players[0].resources.food;
    const next = act(world, s, 0, { type: 'disbandUnit', unitId: unit.id });
    expect(settlementAt(next, b).villagers).toBe(2);
    expect(totalPop(next, 0)).toBe(totalPop(s, 0) - 1);
    expect(next.players[0].resources.food).toBe(food + 5);
  });

  it('shrinks by one per beat when food runs short, never below zero', () => {
    const { world, state } = setup();
    const cap = world.starts[0];
    const s = structuredClone(state);
    settlementAt(s, cap).villagers = 12;
    const before = totalPop(s, 0);
    const after = runFor(world, s, 5 * TIME.beat + 0.05);
    expect(totalPop(after, 0)).toBe(before - 5);
    expect(settlementAt(after, cap).villagers).toBeGreaterThanOrEqual(0);
  });
});

describe('settlements are rare', () => {
  it('cost 10 of everything for the 2nd, 2.5× more for each one after', () => {
    const { s } = twoTowns();
    const { state } = setup();
    expect(settlementCost(state, 0)).toEqual({ food: 10, wood: 10, ore: 10 });
    expect(settlementCost(s, 0)).toEqual({ food: 25, wood: 25, ore: 25 });
    const three = structuredClone(s);
    const spare = Object.keys(three.structures).find((t) => three.structures[Number(t)].kind === 'road')!;
    three.structures[Number(spare)] = { kind: 'settlement', owner: 0, capital: false, paid: {}, villagers: 0 } as Structure;
    expect(settlementCost(three, 0)).toEqual({ food: 63, wood: 63, ore: 63 });
  });
});
