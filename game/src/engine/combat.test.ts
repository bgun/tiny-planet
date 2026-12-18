import { describe, expect, it } from 'vitest';
import { duelWinChance } from './combat';
import { checkTrain, income, victoryPoints } from './logic';
import { totalPop } from './population';
import { act, put, roadOut, runFor, unit } from './testkit';
import type { GameState } from './state';

const town = (s: GameState, tile: number) => {
  const st = s.structures[tile];
  if (st?.kind !== 'settlement') throw new Error('not a settlement');
  return st;
};
const building = (s: GameState, tile: number) => {
  const st = s.structures[tile];
  if (st?.kind !== 'building') throw new Error('not a building');
  return st;
};

describe('duels', () => {
  it('gives the right odds', () => {
    expect(duelWinChance([1], [1], 0)).toBeCloseTo(0.5);
    expect(duelWinChance([1], [1, 1], 0)).toBeCloseTo(0.25);
    expect(duelWinChance([3], [1], 0)).toBeCloseTo(0.75);
    expect(duelWinChance([1, 1], [3], 0)).toBeCloseTo(0.4375);
  });
});

describe('captures and burning', () => {
  it('captures an undefended settlement, the attacker becoming one of its villagers', () => {
    const { world, s, path } = roadOut();
    const cap = path[0];
    const v = town(s, cap).villagers;
    const w = put(s, 1, 'warrior', path[1]);
    const m = runFor(world, act(world, s, 1, { type: 'move', unitIds: [w], to: cap }), 20.05);
    expect(town(m, cap).owner).toBe(1);
    expect(town(m, cap).capital).toBe(false);
    expect(town(m, cap).villagers).toBe(v + 1);
    expect(unit(m, w)).toBeUndefined();
  });

  it('burns an undefended building after 10 s, killing its worker', () => {
    const { world, s, path } = roadOut();
    s.structures[path[3]] = { kind: 'building', owner: 0, building: 'farm' };
    const pop = totalPop(s, 0);
    const w = put(s, 1, 'warrior', path[2]);
    const m = act(world, s, 1, { type: 'move', unitIds: [w], to: path[3] });
    expect(building(runFor(world, m, 19.9), path[3]).burned).toBeFalsy();
    const burned = runFor(world, m, 20.05);
    expect(building(burned, path[3]).burned).toBe(true);
    // The farm's worker is gone (villagers may have grown meanwhile, so count them out).
    const villagers = (x: GameState) => town(x, path[0]).villagers;
    expect(totalPop(burned, 0) - villagers(burned)).toBe(pop - villagers(s) - 1);
  });

  it('stops burning when the attacker leaves', () => {
    const { world, s, path } = roadOut();
    s.structures[path[3]] = { kind: 'building', owner: 0, building: 'farm' };
    const w = put(s, 1, 'warrior', path[2]);
    let m = runFor(world, act(world, s, 1, { type: 'move', unitIds: [w], to: path[3] }), 15);
    m = runFor(world, act(world, m, 1, { type: 'move', unitIds: [w], to: path[4] }), 20);
    expect(building(m, path[3]).burned).toBeFalsy();
    expect(building(m, path[3]).burning).toBeUndefined();
  });

  it('saves the building when its owner’s troops win there', () => {
    const { world, s, path } = roadOut();
    s.structures[path[3]] = { kind: 'building', owner: 0, building: 'farm' };
    const w = put(s, 1, 'warrior', path[2]);
    const guards = [put(s, 0, 'horseman', path[5]), put(s, 0, 'horseman', path[5]), put(s, 0, 'horseman', path[5])];
    let m = act(world, s, 1, { type: 'move', unitIds: [w], to: path[3] });
    m = act(world, m, 0, { type: 'move', unitIds: guards, to: path[3] });
    m = runFor(world, m, 25);
    expect(m.battles).toHaveLength(1);
    expect(unit(m, w)).toBeUndefined();
    expect(building(m, path[3]).burned).toBeFalsy();
  });

  it('restores a burned building with a villager', () => {
    const { world, s, path } = roadOut();
    s.structures[path[1]] = { kind: 'building', owner: 0, building: 'farm', burned: true, burnedAt: 0 };
    const food = income(world, s, 0).food;
    const v = town(s, path[0]).villagers;
    const ordered = act(world, s, 0, { type: 'restore', tile: path[1] });
    expect(town(ordered, path[0]).villagers).toBe(v - 1);
    // The villager walks over and rebuilds it (about 25 s).
    const r = runFor(world, ordered, 30);
    expect(building(r, path[1]).burned).toBeFalsy();
    expect(income(world, r, 0).food).toBeGreaterThan(food);
  });

  it('takes away a burned building’s VP and unlocks', () => {
    const { world, s, path } = roadOut();
    s.players[0].techs.push('horsebackRiding');
    s.structures[path[1]] = { kind: 'building', owner: 0, building: 'stables', burned: true };
    s.structures[path[2]] = { kind: 'building', owner: 0, building: 'monument', burned: true };
    expect(checkTrain(s, 0, path[0], 'horseman')?.reason).toBe('Needs a Stables');
    expect(victoryPoints(s, 0).buildings).toBe(0);
    void world;
  });

  it('keeps going after a player loses their last settlement', () => {
    const { world, s, path } = roadOut();
    const keep = put(s, 0, 'warrior', path[6]);
    const w = put(s, 1, 'warrior', path[1]);
    const m = runFor(world, act(world, s, 1, { type: 'move', unitIds: [w], to: path[0] }), 140);
    expect(town(m, path[0]).owner).toBe(1);
    expect(unit(m, keep)).toBeDefined();
  });
});
