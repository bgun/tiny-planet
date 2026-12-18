import { describe, expect, it } from 'vitest';
import { TIME, UNITS } from '../rules';
import { advanceHunts, findPath } from './movement';
import { isDark } from './sun';
import { hexDistances, isWalkable } from './mapgen';
import { act, put, roadOut, runFor, setup, unit } from './testkit';

/** Seconds for one warrior road step, and a hair over / under it for checks that land between ticks. */
const STEP = 60 / UNITS.warrior.speed;
const after = (t: number) => t + 0.15;
const before = (t: number) => t - 0.15;

describe('real-time movement', () => {
  it('walks a warrior UNITS.warrior.speed road tiles a minute', () => {
    const { world, s, path } = roadOut();
    const w = put(s, 0, 'warrior', path[1]);
    const moving = act(world, s, 0, { type: 'move', unitIds: [w], to: path[4] });
    const almost = runFor(world, moving, before(3 * STEP));
    expect(unit(almost, w)!.tile).toBe(path[3]);
    expect(unit(almost, w)!.progress).toBeGreaterThan(0.7);
    expect(unit(runFor(world, moving, after(3 * STEP)), w)!.tile).toBe(path[4]);
  });

  it('moves a stack at its slowest member’s pace', () => {
    const { world, s, path } = roadOut();
    const w = put(s, 0, 'warrior', path[1]);
    const h = put(s, 0, 'horseman', path[1]);
    const moving = act(world, s, 0, { type: 'move', unitIds: [w, h], to: path[4] });
    expect(unit(runFor(world, moving, after(2 * STEP)), h)!.tile).toBe(path[3]);
    const done = runFor(world, moving, after(3 * STEP));
    expect(unit(done, h)!.tile).toBe(path[4]);
    expect(unit(done, w)!.tile).toBe(path[4]);
  });

  it('takes TIME.offRoadFactor times as long stepping into a settlement', () => {
    const { world, s, path } = roadOut();
    const w = put(s, 0, 'warrior', path[1]);
    const moving = act(world, s, 0, { type: 'move', unitIds: [w], to: path[0] });
    expect(unit(runFor(world, moving, before(TIME.offRoadFactor * STEP)), w)!.tile).toBe(path[1]);
    expect(unit(runFor(world, moving, after(TIME.offRoadFactor * STEP)), w)!.tile).toBe(path[0]);
  });

  it('replaces the order mid-step, finishing the current step first', () => {
    const { world, s, path } = roadOut();
    const w = put(s, 0, 'warrior', path[1]);
    let m = act(world, s, 0, { type: 'move', unitIds: [w], to: path[4] });
    m = runFor(world, m, STEP / 2);
    m = act(world, m, 0, { type: 'move', unitIds: [w], to: path[1] });
    expect(unit(m, w)!.path).toEqual([path[2], path[1]]);
    expect(unit(runFor(world, m, after(1.5 * STEP)), w)!.tile).toBe(path[1]);
  });

  it('fights once when rival stacks reach the same empty tile on the same tick', () => {
    const { world, s, path } = roadOut();
    const a = put(s, 0, 'warrior', path[2]);
    const b = put(s, 1, 'warrior', path[4]);
    let m = act(world, s, 0, { type: 'move', unitIds: [a], to: path[3] });
    m = act(world, m, 1, { type: 'move', unitIds: [b], to: path[3] });
    m = runFor(world, m, after(STEP));
    expect(m.battles).toHaveLength(1);
    const owners = new Map<number, Set<number>>();
    for (const u of m.units) owners.set(u.tile, (owners.get(u.tile) ?? new Set()).add(u.owner));
    expect([...owners.values()].every((o) => o.size === 1)).toBe(true);
  });

  it('keeps a stack together when one member was already mid-step', () => {
    const { world, s, path } = roadOut();
    const a = put(s, 0, 'warrior', path[1]);
    let m = act(world, s, 0, { type: 'move', unitIds: [a], to: path[4] });
    m = runFor(world, m, STEP * 0.3);
    const b = put(m, 0, 'warrior', path[1]);
    m = act(world, m, 0, { type: 'move', unitIds: [a, b], to: path[4] });
    const soon = runFor(world, m, STEP * 0.1);
    expect(unit(soon, b)!.tile).toBe(path[1]);
    expect(Number.isFinite(unit(soon, b)!.progress)).toBe(true);
    const done = runFor(world, m, 40);
    expect(unit(done, a)!.tile).toBe(path[4]);
    expect(unit(done, b)!.tile).toBe(path[4]);
  });

  it('walks open land TIME.openLandFactor times slower, never onto bare mountains', () => {
    const { world, s, path } = roadOut();
    const end = path[6];
    const isOpen = (t: number) => ['plains', 'desert', 'forest'].includes(world.tiles[t].terrain) && !s.structures[t];
    const a = world.tiles[end].neighbors.find((t) => isOpen(t) && world.tiles[t].neighbors.some((n) => n !== end && isOpen(n)))!;
    const b = world.tiles[a].neighbors.find((n) => n !== end && isOpen(n))!;
    const w = put(s, 0, 'warrior', end);
    const m = act(world, s, 0, { type: 'move', unitIds: [w], to: b });
    // Open land is TIME.openLandFactor times a road step.
    const open = TIME.openLandFactor * STEP;
    expect(unit(runFor(world, m, before(2 * open)), w)!.tile).toBe(a);
    expect(unit(runFor(world, m, after(2 * open)), w)!.tile).toBe(b);
    const h = put(s, 0, 'horseman', end);
    const hm = act(world, s, 0, { type: 'move', unitIds: [h], to: a });
    expect(unit(runFor(world, hm, after((TIME.openLandFactor * 60) / UNITS.horseman.speed)), h)!.tile).toBe(a);
    const mountain = world.tiles.find((t) => t.terrain === 'mountain' && !s.structures[t.id])!.id;
    expect(() => act(world, s, 0, { type: 'move', unitIds: [w], to: mountain })).toThrow(/No road there|can't go/);
  });

  it('prefers a longer road over a shorter way across open land', () => {
    const { world, state } = setup();
    const s = structuredClone(state);
    const land = (t: number) => isWalkable(world.tiles[t]) && !s.structures[t];
    // A at the middle of open land; B two steps away through M; a road from A round to B that avoids M.
    const a = world.tiles.find((t) => land(t.id) && [...hexDistances(world.tiles, t.id, 3).keys()].every(land))!.id;
    const b = [...hexDistances(world.tiles, a, 2).entries()].find(([, d]) => d === 2)![0];
    const m = world.tiles[a].neighbors.find((n) => world.tiles[n].neighbors.includes(b))!;
    const direct = findPath(world, s, a, b)!;
    expect(direct).toHaveLength(2);
    // The shortest way round M, along tiles near A.
    const prev = new Map<number, number>([[a, -1]]);
    const queue = [a];
    for (let i = 0; i < queue.length && !prev.has(b); i++) {
      for (const n of world.tiles[queue[i]].neighbors) {
        if (prev.has(n) || n === m || !land(n)) continue;
        prev.set(n, queue[i]);
        queue.push(n);
      }
    }
    const round: number[] = [];
    for (let x = b; x !== a; x = prev.get(x)!) round.unshift(x);
    expect(round.length).toBeGreaterThan(2);
    for (const t of [a, ...round]) s.structures[t] = { kind: 'road' };
    expect(findPath(world, s, a, b)).toEqual(round);
    // Ordered straight onto M (open land), it still goes there.
    expect(findPath(world, s, a, m)).toEqual([m]);
  });

  it('turns at once when re-ordered just after reaching a tile (leftover step time is not a step underway)', () => {
    const { world, s, path } = roadOut();
    const w = put(s, 0, 'warrior', path[1]);
    let m = act(world, s, 0, { type: 'move', unitIds: [w], to: path[5] });
    while (unit(m, w)!.tile !== path[2]) m = runFor(world, m, TIME.tick);
    expect(unit(m, w)!.path[0]).toBe(path[3]);
    m = act(world, m, 0, { type: 'move', unitIds: [w], to: path[1] });
    expect(unit(m, w)!.path).toEqual([path[1]]);
  });

  it('re-aims a hunter at the wolf’s new tile between steps, even with leftover step time', () => {
    const { world, s, path } = roadOut();
    const w = put(s, 0, 'warrior', path[2]);
    // Night at the wolf's tile.
    const den = path[5];
    while (!isDark(world.tiles[den], s.time, s.sunPhase)) s.time += 1;
    s.wolves = [{ id: 1, tile: den, path: [], progress: 0, target: null, fleeing: false }];
    const u = s.units.find((x) => x.id === w)!;
    Object.assign(u, { hunting: 1, path: [path[3], path[4]], progress: 0.05, stepTime: 60 / UNITS.warrior.speed, speed: UNITS.warrior.speed });
    advanceHunts(world, s);
    expect(u.path.at(-1)).toBe(den);
  });
});
