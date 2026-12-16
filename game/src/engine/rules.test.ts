import { describe, expect, it } from 'vitest';
import { applyAction, startGame, IllegalActionError } from './actions';
import { runAiTurn } from './ai';
import {
  buildingOutput,
  checkBuilding,
  checkMove,
  checkRoad,
  battleWinChance,
  checkFortifyHex,
  checkFortifySettlement,
  checkSettlement,
  checkUpgrade,
  fortificationAt,
  employedPop,
  freePop,
  income,
  isLand,
  reachableTiles,
  victoryPoints,
} from './logic';
import { generateWorld, hexDistances, type World } from './mapgen';
import { createInitialState, ownerOf, type GameState } from './state';

const setup = (seed = 7, isAI = false) => {
  const world = generateWorld(seed);
  const state = startGame(
    world,
    createInitialState(world, { maxTurns: 30, players: [{ name: 'A', isAI }, { name: 'B', isAI }] }),
  );
  return { world, state };
};

const rich = (s: GameState): GameState => {
  const next = structuredClone(s);
  for (const p of next.players) for (const r of Object.keys(p.resources) as (keyof typeof p.resources)[]) p.resources[r] = 999;
  return next;
};

const findTile = (world: World, pred: (id: number) => boolean) => world.tiles.find((t) => pred(t.id))?.id;

describe('placement rules', () => {
  it('roads must touch your network', () => {
    const { world, state } = setup();
    const capital = world.starts[0];
    const far = findTile(world, (id) => world.tiles[id].terrain === 'plains' && !world.tiles[capital].neighbors.includes(id) && id !== capital)!;
    expect(checkRoad(world, state, 0, far)?.reason).toMatch(/connect/);
    const near = world.tiles[capital].neighbors.find((nb) => isLand(world, nb));
    if (near !== undefined) expect(checkRoad(world, state, 0, near)).toBeNull();
  });

  it('buildings must be next to your settlement; roads can extend from buildings', () => {
    const { world, state } = setup();
    const s = rich(state);
    const capital = world.starts[0];
    const near = world.tiles[capital].neighbors.find((nb) => isLand(world, nb))!;
    expect(checkBuilding(world, s, 0, near, 'farm')).toBeNull();
    const after = applyAction(world, s, { type: 'buildBuilding', tile: near, building: 'farm' });
    const beyond = world.tiles[near].neighbors.find((nb) => isLand(world, nb) && !after.structures[nb] && !world.tiles[capital].neighbors.includes(nb) && nb !== capital)!;
    expect(checkBuilding(world, after, 0, beyond, 'farm')?.reason).toMatch(/next to your settlement/);
    expect(checkRoad(world, after, 0, beyond)).toBeNull();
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

  it('quarries give 1 ore (2 on mountains); upgrading to a mine needs Mining and doubles it', () => {
    const { world, state } = setup();
    const mountain = findTile(world, (id) => world.tiles[id].terrain === 'mountain' && world.tiles[id].neighbors.some((n) => world.tiles[n].terrain === 'plains'))!;
    const s = rich(structuredClone(state));
    s.players[0].population = 10;
    const town = world.tiles[mountain].neighbors.find((n) => world.tiles[n].terrain === 'plains')!;
    s.structures[town] = { kind: 'settlement', owner: 0, capital: false, paid: {}, level: 1 };
    expect(checkRoad(world, s, 0, mountain)?.reason).toMatch(/Impassable/);
    expect(checkBuilding(world, s, 0, mountain, 'mine')?.reason).toMatch(/Upgrade a Quarry/);
    expect(buildingOutput(world, mountain, 'quarry').ore).toBe(2);
    expect(buildingOutput(world, town, 'quarry').ore).toBe(1);
    const built = applyAction(world, s, { type: 'buildBuilding', tile: mountain, building: 'quarry' });
    expect(checkUpgrade(built, 0, mountain)).toMatchObject({ to: 'mine', check: { soft: true } });
    built.players[0].techs.push('mining');
    expect(checkUpgrade(built, 0, mountain)).toEqual({ to: 'mine', check: null });
    const freeBefore = freePop(built, 0);
    const up = applyAction(world, built, { type: 'upgradeBuilding', tile: mountain });
    expect(up.structures[mountain]).toMatchObject({ kind: 'building', building: 'mine' });
    expect(buildingOutput(world, mountain, 'mine').ore).toBe(4);
    expect(income(world, up, 0).ore - income(world, built, 0).ore).toBe(2);
    expect(freePop(up, 0)).toBe(freeBefore); // same people
  });

  it('settlements respect minimum distance', () => {
    const { world, state } = setup();
    const s = rich(state);
    const nb = world.tiles[world.starts[0]].neighbors.find((n) => isLand(world, n))!;
    expect(checkSettlement(world, s, 0, nb)?.reason).toMatch(/Too close/);
  });

  it('rejects illegal actions with a reason', () => {
    const { world, state } = setup();
    expect(() => applyAction(world, state, { type: 'buildRoad', tile: world.starts[1] })).toThrow(IllegalActionError);
  });
});

describe('shared roads & road-like buildings', () => {
  it("roads belong to nobody: the opponent's road extends your network too", () => {
    const { world, state } = setup();
    const s = rich(state);
    const far = world.tiles.find((t) => isLand(world, t.id) && !s.structures[t.id] && hexDistances(world.tiles, world.starts[0], 4).get(t.id) === undefined)!;
    const next = far.neighbors.find((n) => isLand(world, n) && !s.structures[n])!;
    expect(checkRoad(world, s, 0, next)?.reason).toMatch(/connect/);
    s.structures[far.id] = { kind: 'road' }; // e.g. built by player 1
    expect(checkRoad(world, s, 0, next)).toBeNull();
  });

  it('buildings can go on a road next to your settlement, and count as road for movement', () => {
    const { world, state } = setup();
    const s = rich(state);
    s.players[0].population = 10;
    const capital = world.starts[0];
    const [a, b] = world.tiles[capital].neighbors.filter((n) => isLand(world, n));
    s.structures[a] = { kind: 'road' };
    expect(checkBuilding(world, s, 0, a, 'farm')).toBeNull();
    const built = applyAction(world, s, { type: 'buildBuilding', tile: a, building: 'farm' });
    expect(built.structures[a]).toMatchObject({ kind: 'building', building: 'farm' });
    // A unit on the farm moves at full speed onto an adjacent road.
    const roadNext = world.tiles[a].neighbors.find((n) => isLand(world, n) && !built.structures[n] && n !== b)!;
    built.structures[roadNext] = { kind: 'road' };
    const unit = built.units.find((u) => u.owner === 0)!;
    unit.tile = a;
    unit.movesLeft = 2;
    const moved = applyAction(world, built, { type: 'move', unitIds: [unit.id], to: roadNext });
    expect(moved.units.find((u) => u.id === unit.id)!.movesLeft).toBe(1);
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
    // A coastal land tile with a shallows neighbor that has another shallows neighbor (room to turn).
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
    let after = applyAction(world, s, { type: 'buildRoad', tile: first });
    expect(after.structures[first]).toEqual({ kind: 'bridge' });
    expect(after.players[0].resources.wood).toBe(wood - 3);

    // Any shallows neighbor of the bridge can be next, in any direction.
    const next = world.tiles[first].neighbors.filter((n) => world.tiles[n].terrain === 'shallows' && !after.structures[n]);
    for (const n of next) expect(checkRoad(world, after, 0, n)).toBeNull();
    if (next.length) {
      after = applyAction(world, after, { type: 'buildRoad', tile: next[0] });
      expect(after.structures[next[0]]?.kind).toBe('bridge');
    }
  });
});

describe('population', () => {
  it('settlements tie up 3, buildings 1, units their popCost; disbanding frees it and refunds half', () => {
    const { world, state } = setup();
    const s = rich(state);
    expect(employedPop(s, 0)).toBe(1); // starting warrior; the capital is free
    s.players[0].population = 2;
    const near = world.tiles[world.starts[0]].neighbors.filter((nb) => isLand(world, nb));
    const a = applyAction(world, s, { type: 'buildBuilding', tile: near[0], building: 'farm' });
    expect(freePop(a, 0)).toBe(0);
    expect(checkBuilding(world, a, 0, near[1], 'farm')?.reason).toMatch(/population/);
    const wood = a.players[0].resources.wood;
    const b = applyAction(world, a, { type: 'disband', tile: near[0] });
    expect(b.structures[near[0]]).toBeUndefined();
    expect(b.players[0].resources.wood).toBe(wood + 2); // farm costs 4 wood
    expect(freePop(b, 0)).toBe(1);
    expect(() => applyAction(world, b, { type: 'disband', tile: world.starts[0] })).toThrow(/disband/);
  });
});

describe('movement', () => {
  it('full speed road-to-road; off-road moves are 1 tile and end movement', () => {
    const { world, state } = setup();
    const s = structuredClone(state);
    const capital = world.starts[0];
    // Lay a 3-tile road heading out of the capital.
    const road: number[] = [];
    let cur = capital;
    for (let i = 0; i < 3; i++) {
      const next = world.tiles[cur].neighbors.find((nb) => isLand(world, nb) && !s.structures[nb] && !road.includes(nb));
      if (next === undefined) break;
      s.structures[next] = { kind: 'road' };
      road.push(next);
      cur = next;
    }
    expect(road.length).toBe(3);
    const unit = s.units.find((u) => u.owner === 0)!;
    unit.movesLeft = 2;
    // From the capital (off-road): only the first road tile, ending the move.
    let reach = reachableTiles(world, s, [unit]);
    expect(reach.has(road[0])).toBe(true);
    expect(reach.has(road[1])).toBe(false);
    // From a road: two road tiles.
    unit.tile = road[0];
    reach = reachableTiles(world, s, [unit]);
    expect(reach.get(road[2])?.path.at(-1)).toBe(road[2]);
    // ...but not back into the capital after having moved.
    const moved = applyAction(world, s, { type: 'move', unitIds: [unit.id], to: road[1] });
    const u2 = moved.units.find((u) => u.id === unit.id)!;
    expect(u2.movesLeft).toBe(1);
    expect(reachableTiles(world, moved, [u2]).has(road[0])).toBe(true);
    const back = applyAction(world, moved, { type: 'move', unitIds: [unit.id], to: road[0] });
    expect(checkMove(world, back, 0, [back.units.find((u) => u.id === unit.id)!], capital)).toMatchObject({ reason: expect.any(String) });
  });
});

describe('turns', () => {
  it('collects income and ends after maxTurns', () => {
    const { world, state } = setup();
    let s = { ...state, maxTurns: 2 };
    const before = s.players[1].resources.food;
    s = applyAction(world, s, { type: 'endTurn' });
    expect(s.current).toBe(1);
    expect(s.players[1].resources.food).toBeGreaterThan(before);
    s = applyAction(world, s, { type: 'endTurn' });
    s = applyAction(world, s, { type: 'endTurn' });
    s = applyAction(world, s, { type: 'endTurn' });
    expect(s.status).toBe('ended');
    expect(victoryPoints(s, 0).settlements).toBe(2);
    expect(s.reports[0]?.sources.find((x) => x.label === 'Settlement')?.count).toBe(1);
  });
});

describe('combat & fortifications', () => {
  /** Put units straight onto tiles (bypassing training) for battle setups. */
  const place = (s: GameState, owner: 0 | 1, type: 'warrior' | 'swordsman' | 'archer', tile: number, n = 1) => {
    for (let i = 0; i < n; i++) s.units.push({ id: s.nextUnitId++, owner, type, tile, movesLeft: 2 });
  };
  /** Two adjacent road tiles away from both capitals. */
  const arena = () => {
    const { world, state } = setup();
    const s = structuredClone(state);
    s.units = [];
    const a = world.tiles.find((t) => isLand(world, t.id) && !s.structures[t.id] && t.neighbors.some((n) => isLand(world, n) && !s.structures[n]))!;
    const b = a.neighbors.find((n) => isLand(world, n) && !s.structures[n])!;
    s.structures[a.id] = { kind: 'road' };
    s.structures[b] = { kind: 'road' };
    return { world, s, from: a.id, to: b };
  };

  it('battle odds: per round A/(A+D), losers lose their weakest unit, ends when a side is wiped out', () => {
    expect(battleWinChance([2], [2], 0)).toBeCloseTo(0.5);
    expect(battleWinChance([2], [], 4)).toBeCloseTo(1 / 3); // a lone warrior vs an empty Citadel
    expect(battleWinChance([2, 2, 2], [], 4)).toBeGreaterThan(0.6);
    // Fortification is added once to the defending stack, not per unit:
    expect(battleWinChance([2], [2], 3)).toBeCloseTo(2 / 7); // one round: 2 vs 2+3
    expect(battleWinChance([2], [2, 2], 3)).toBeCloseTo((2 / 9) * (2 / 7)); // 2 vs 2+2+3, then 2 vs 2+3
    expect(battleWinChance([4, 4, 4], [2], 0)).toBeGreaterThan(battleWinChance([4], [2], 0));
  });

  it('a stack attacks together in one move; both sides can take losses; a report is recorded', () => {
    const { world, s, from, to } = arena();
    place(s, 0, 'swordsman', from, 3);
    place(s, 1, 'warrior', to, 2);
    s.current = 0;
    const ids = s.units.filter((u) => u.owner === 0).map((u) => u.id);
    const after = applyAction(world, s, { type: 'move', unitIds: ids, to });
    const report = after.battles.at(-1)!;
    expect(report.attacker.before).toHaveLength(3);
    expect(report.defender.before).toHaveLength(2);
    const aliveA = after.units.filter((u) => u.owner === 0).length;
    const aliveD = after.units.filter((u) => u.owner === 1).length;
    expect(aliveA).toBe(3 - report.attacker.lost.length);
    expect(aliveD).toBe(2 - report.defender.lost.length);
    expect(aliveA === 0 || aliveD === 0).toBe(true); // fought to the end, in one move
    if (report.winner === 'attacker') expect(after.units.filter((u) => u.owner === 0).every((u) => u.tile === to && u.movesLeft === 0)).toBe(true);
  });

  it('stacks move at the slowest member\'s pace', () => {
    const { world, s, from } = arena();
    s.units.push({ id: 90, owner: 0, type: 'warrior', tile: from, movesLeft: 2 });
    s.units.push({ id: 91, owner: 0, type: 'warrior', tile: from, movesLeft: 1 });
    const reach = reachableTiles(world, s, s.units.filter((u) => u.id >= 90));
    for (const r of reach.values()) expect(r.path.length).toBeLessThanOrEqual(1);
  });

  it('settlements fortify step by step (tech-gated) and count as defense; Citadel is worth VP', () => {
    const { world, state } = setup();
    const s = rich(state);
    const cap = world.starts[0];
    expect(fortificationAt(s, cap, 0)).toEqual({ defense: 1, name: 'Settlement' });
    let t = applyAction(world, s, { type: 'fortifySettlement', tile: cap });
    expect(fortificationAt(t, cap, 0)).toEqual({ defense: 2, name: 'Stronghold' });
    expect(checkFortifySettlement(t, 0, cap)).toMatchObject({ to: 3, check: { soft: true } }); // needs Masonry
    t.players[0].techs.push('masonry', 'engineering');
    t = applyAction(world, t, { type: 'fortifySettlement', tile: cap });
    const vpBefore = victoryPoints(t, 0).total;
    t = applyAction(world, t, { type: 'fortifySettlement', tile: cap });
    expect(fortificationAt(t, cap, 0).name).toBe('Citadel');
    expect(victoryPoints(t, 0).total).toBe(vpBefore + 1);
    expect(checkFortifySettlement(t, 0, cap)).toBeNull(); // maxed out
  });

  it('hexes next to a Stronghold can be fortified and help their defender', () => {
    const { world, state } = setup();
    const s = rich(state);
    const cap = world.starts[0];
    const hex = world.tiles[cap].neighbors.find((n) => isLand(world, n) && !s.structures[n])!;
    expect(checkFortifyHex(world, s, 0, hex)).toMatchObject({ soft: true }); // capital is only level 1
    const t = applyAction(world, applyAction(world, s, { type: 'fortifySettlement', tile: cap }), { type: 'fortifyHex', tile: hex });
    expect(t.forts[hex]).toBe(0);
    expect(fortificationAt(t, hex, 0)).toEqual({ defense: 1, name: 'Fortified hex' });
    expect(fortificationAt(t, hex, 1).defense).toBe(0); // only helps its owner
  });
});

describe('AI', () => {
  it.each([3, 11, 2024])('seed %i: AI vs AI plays a full game without errors and someone expands', (seed) => {
    const { world, state } = setup(seed, true);
    let s = { ...state, maxTurns: 40 };
    let guard = 0;
    while (s.status === 'playing' && guard++ < 200) s = runAiTurn(world, s);
    expect(s.status).toBe('ended');
    // At least one side expands. (A poor start can still stall: see the design doc's balance notes.)
    const owned = ([0, 1] as const).map((p) => Object.values(s.structures).filter((st) => ownerOf(st) === p).length);
    expect(Math.max(...owned)).toBeGreaterThan(10);
    const summary = [0, 1].map((p) => {
      const st = Object.values(s.structures).filter((x) => ownerOf(x) === p);
      return `P${p}: vp=${victoryPoints(s, p as 0 | 1).total} settlements=${st.filter((x) => x.kind === 'settlement').length} buildings=${st.filter((x) => x.kind === 'building').length} roads(all)=${Object.values(s.structures).filter((x) => x.kind === 'road' || x.kind === 'bridge').length} units=${s.units.filter((u) => u.owner === p).length} techs=${s.players[p].techs.length}`;
    });
    console.log(`seed ${seed}:`, summary.join(' | '), '| log tail:', s.log.slice(-3).map((l) => l.text).join('; '));
  });
});
