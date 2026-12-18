// Rules that carried over from the turn-based game: placement, outputs, upgrades, roads, bridges, settlement defense.
import { describe, expect, it } from 'vitest';
import { IllegalActionError } from './actions';
import {
  buildingOutput,
  checkBuilding,
  checkRoad,
  checkSettlement,
  checkUpgrade,
  fortificationAt,
  income,
  isLand,
} from './logic';
import { hexDistances } from './mapgen';
import { totalPop } from './population';
import { act, findTile, rich, runFor, setup } from './testkit';

describe('placement rules', () => {
  it('roads must touch the road network', () => {
    const { world, state } = setup();
    const capital = world.starts[0];
    const far = findTile(world, (id) => world.tiles[id].terrain === 'plains' && !world.tiles[capital].neighbors.includes(id) && id !== capital)!;
    expect(checkRoad(world, state, 0, far)?.reason).toMatch(/connect/);
    const near = world.tiles[capital].neighbors.find((nb) => isLand(world, nb));
    if (near !== undefined) expect(checkRoad(world, state, 0, near)).toBeNull();
  });

  it('farms: 3 food on plains, 2 on forest/desert; granary upgrade (Pottery) doubles it', () => {
    const { world } = setup();
    const of = (terrain: string) => world.tiles.find((t) => t.terrain === terrain)!.id;
    expect(buildingOutput(world, of('plains'), 'farm').food).toBe(3);
    expect(buildingOutput(world, of('forest'), 'farm').food).toBe(2);
    expect(buildingOutput(world, of('desert'), 'farm').food).toBe(2);
    expect(buildingOutput(world, of('plains'), 'granary').food).toBe(6);
    expect(buildingOutput(world, of('desert'), 'granary').food).toBe(4);
  });

  it('quarries give 1 ore (2 on mountains); upgrading to a mine needs Mining, doubles it, same worker', () => {
    const { world, state } = setup();
    const mountain = findTile(world, (id) => world.tiles[id].terrain === 'mountain' && world.tiles[id].neighbors.some((n) => world.tiles[n].terrain === 'plains'))!;
    const s = rich(structuredClone(state));
    const town = world.tiles[mountain].neighbors.find((n) => world.tiles[n].terrain === 'plains')!;
    s.structures[town] = { kind: 'settlement', owner: 0, capital: false, paid: {}, villagers: 3, growth: 0 };
    expect(checkRoad(world, s, 0, mountain)?.reason).toMatch(/Impassable/);
    expect(checkBuilding(world, s, 0, mountain, 'mine')?.reason).toMatch(/Upgrade a Quarry/);
    expect(buildingOutput(world, mountain, 'quarry').ore).toBe(2);
    expect(buildingOutput(world, town, 'quarry').ore).toBe(1);
    // Built once its villager has walked over and worked on it.
    const built = runFor(world, act(world, s, 0, { type: 'buildBuilding', tile: mountain, building: 'quarry' }), 60);
    expect(checkUpgrade(built, 0, mountain)).toMatchObject({ to: 'mine', check: { soft: true } });
    built.players[0].techs.push('mining');
    expect(checkUpgrade(built, 0, mountain)).toEqual({ to: 'mine', check: null });
    const up = act(world, built, 0, { type: 'upgradeBuilding', tile: mountain });
    expect(up.structures[mountain]).toMatchObject({ kind: 'building', building: 'mine' });
    expect(income(world, up, 0).ore - income(world, built, 0).ore).toBe(2);
    expect(totalPop(up, 0)).toBe(totalPop(built, 0));
  });

  it('settlements respect minimum distance', () => {
    const { world, state } = setup();
    const nb = world.tiles[world.starts[0]].neighbors.find((n) => isLand(world, n))!;
    expect(checkSettlement(world, rich(state), 0, nb)?.reason).toMatch(/Too close/);
  });

  it('rejects illegal actions with a reason', () => {
    const { world, state } = setup();
    expect(() => act(world, state, 0, { type: 'buildRoad', tile: world.starts[1] })).toThrow(IllegalActionError);
  });
});

describe('shared roads & road-like buildings', () => {
  it("roads belong to nobody: the opponent's road extends your network too", () => {
    const { world, state } = setup();
    const s = rich(state);
    const far = world.tiles.find((t) => isLand(world, t.id) && !s.structures[t.id] && hexDistances(world.tiles, world.starts[0], 4).get(t.id) === undefined)!;
    const next = far.neighbors.find((n) => isLand(world, n) && !s.structures[n])!;
    expect(checkRoad(world, s, 0, next)?.reason).toMatch(/connect/);
    s.structures[far.id] = { kind: 'road' };
    expect(checkRoad(world, s, 0, next)).toBeNull();
  });

  it('buildings can replace a road', () => {
    const { world, state } = setup();
    const s = rich(state);
    const a = world.tiles[world.starts[0]].neighbors.find((n) => isLand(world, n))!;
    s.structures[a] = { kind: 'road' };
    expect(checkBuilding(world, s, 0, a, 'farm')).toBeNull();
    expect(act(world, s, 0, { type: 'buildBuilding', tile: a, building: 'farm' }).structures[a]).toMatchObject({ kind: 'building', building: 'farm' });
  });
});

describe('world', () => {
  it('shallows are exactly the water next to land', () => {
    const { world } = setup();
    for (const t of world.tiles) {
      const nearLand = t.neighbors.some((nb) => isLand(world, nb) || world.tiles[nb].terrain === 'mountain');
      if (t.terrain === 'shallows') expect(nearLand).toBe(true);
      if (t.terrain === 'ocean') expect(nearLand).toBe(false);
    }
  });
});

describe('bridges', () => {
  it('go on shallows one tile at a time, need Engineering, connect like roads and can turn', () => {
    const { world, state } = setup();
    const s = rich(structuredClone(state));
    const coast = world.tiles.find(
      (t) => isLand(world, t.id) && !s.structures[t.id] && t.neighbors.some((n) => world.tiles[n].terrain === 'shallows'),
    )!;
    s.structures[coast.id] = { kind: 'road' };
    const first = coast.neighbors.find((n) => world.tiles[n].terrain === 'shallows')!;
    const deep = world.tiles.find((t) => t.terrain === 'ocean')!.id;
    expect(checkRoad(world, s, 0, first)).toMatchObject({ soft: true, reason: expect.stringMatching(/Engineering/) });
    s.players[0].techs.push('masonry', 'engineering');
    expect(checkRoad(world, s, 0, first)).toBeNull();
    expect(checkRoad(world, s, 0, deep)?.reason).toMatch(/Impassable/);
    const wood = s.players[0].resources.wood;
    let after = act(world, s, 0, { type: 'buildRoad', tile: first });
    expect(after.structures[first]).toEqual({ kind: 'bridge' });
    expect(after.players[0].resources.wood).toBe(wood - 3);
    const next = world.tiles[first].neighbors.filter((n) => world.tiles[n].terrain === 'shallows' && !after.structures[n]);
    for (const n of next) expect(checkRoad(world, after, 0, n)).toBeNull();
    if (next.length) {
      after = act(world, after, 0, { type: 'buildRoad', tile: next[0] });
      expect(after.structures[next[0]]?.kind).toBe('bridge');
    }
  });
});

describe('disbanding', () => {
  it('refunds half the cost and sends the worker home; capitals stay', () => {
    const { world, state } = setup();
    const s = rich(state);
    const cap = world.starts[0];
    const near = world.tiles[cap].neighbors.find((nb) => isLand(world, nb))!;
    const a = runFor(world, act(world, s, 0, { type: 'buildBuilding', tile: near, building: 'farm' }), 40);
    const villagers = (x: typeof a) => (x.structures[cap] as { villagers: number }).villagers;
    const wood = a.players[0].resources.wood;
    const b = act(world, a, 0, { type: 'disband', tile: near });
    expect(b.structures[near]).toBeUndefined();
    expect(b.players[0].resources.wood).toBe(wood + 2);
    expect(villagers(b)).toBe(villagers(a) + 1);
    expect(() => act(world, b, 0, { type: 'disband', tile: cap })).toThrow(/disband/);
  });
});

describe('settlement defense', () => {
  it('a settlement gives its own defenders +1 (walls add more: see walls.test)', () => {
    const { world, state } = setup();
    const cap = world.starts[0];
    expect(fortificationAt(state, cap, 0)).toEqual({ defense: 1, name: 'Capital' });
    expect(fortificationAt(state, cap, 1).defense).toBe(0);
  });
});
