import { describe, expect, it } from 'vitest';
import { act, put, roadOut, runFor, unit } from './testkit';

describe('real-time movement', () => {
  it('walks a warrior 6 road tiles a minute', () => {
    const { world, s, path } = roadOut();
    const w = put(s, 0, 'warrior', path[1]);
    const moving = act(world, s, 0, { type: 'move', unitIds: [w], to: path[4] });
    const at29 = runFor(world, moving, 29);
    expect(unit(at29, w)!.tile).toBe(path[3]);
    expect(unit(at29, w)!.progress).toBeGreaterThan(0.8);
    expect(unit(runFor(world, moving, 30.05), w)!.tile).toBe(path[4]);
  });

  it('moves a stack at its slowest member’s pace', () => {
    const { world, s, path } = roadOut();
    const w = put(s, 0, 'warrior', path[1]);
    const h = put(s, 0, 'horseman', path[1]);
    const moving = act(world, s, 0, { type: 'move', unitIds: [w, h], to: path[4] });
    expect(unit(runFor(world, moving, 20.05), h)!.tile).toBe(path[3]);
    const done = runFor(world, moving, 30.05);
    expect(unit(done, h)!.tile).toBe(path[4]);
    expect(unit(done, w)!.tile).toBe(path[4]);
  });

  it('takes twice as long stepping into a settlement', () => {
    const { world, s, path } = roadOut();
    const w = put(s, 0, 'warrior', path[1]);
    const moving = act(world, s, 0, { type: 'move', unitIds: [w], to: path[0] });
    expect(unit(runFor(world, moving, 19.9), w)!.tile).toBe(path[1]);
    expect(unit(runFor(world, moving, 20.05), w)!.tile).toBe(path[0]);
  });

  it('replaces the order mid-step, finishing the current step first', () => {
    const { world, s, path } = roadOut();
    const w = put(s, 0, 'warrior', path[1]);
    let m = act(world, s, 0, { type: 'move', unitIds: [w], to: path[4] });
    m = runFor(world, m, 5);
    m = act(world, m, 0, { type: 'move', unitIds: [w], to: path[1] });
    expect(unit(m, w)!.path).toEqual([path[2], path[1]]);
    expect(unit(runFor(world, m, 15.05), w)!.tile).toBe(path[1]);
  });

  it('fights once when rival stacks reach the same empty tile on the same tick', () => {
    const { world, s, path } = roadOut();
    const a = put(s, 0, 'warrior', path[2]);
    const b = put(s, 1, 'warrior', path[4]);
    let m = act(world, s, 0, { type: 'move', unitIds: [a], to: path[3] });
    m = act(world, m, 1, { type: 'move', unitIds: [b], to: path[3] });
    m = runFor(world, m, 10.05);
    expect(m.battles).toHaveLength(1);
    const owners = new Map<number, Set<number>>();
    for (const u of m.units) owners.set(u.tile, (owners.get(u.tile) ?? new Set()).add(u.owner));
    expect([...owners.values()].every((o) => o.size === 1)).toBe(true);
  });

  it('keeps a stack together when one member was already mid-step', () => {
    const { world, s, path } = roadOut();
    const a = put(s, 0, 'warrior', path[1]);
    let m = act(world, s, 0, { type: 'move', unitIds: [a], to: path[4] });
    m = runFor(world, m, 3);
    const b = put(m, 0, 'warrior', path[1]);
    m = act(world, m, 0, { type: 'move', unitIds: [a, b], to: path[4] });
    const soon = runFor(world, m, 1);
    expect(unit(soon, b)!.tile).toBe(path[1]);
    expect(Number.isFinite(unit(soon, b)!.progress)).toBe(true);
    const done = runFor(world, m, 40);
    expect(unit(done, a)!.tile).toBe(path[4]);
    expect(unit(done, b)!.tile).toBe(path[4]);
  });

  it('walks open land at two-thirds speed, never onto bare mountains', () => {
    const { world, s, path } = roadOut();
    const end = path[6];
    const isOpen = (t: number) => ['plains', 'desert', 'forest'].includes(world.tiles[t].terrain) && !s.structures[t];
    const a = world.tiles[end].neighbors.find((t) => isOpen(t) && world.tiles[t].neighbors.some((n) => n !== end && isOpen(n)))!;
    const b = world.tiles[a].neighbors.find((n) => n !== end && isOpen(n))!;
    const w = put(s, 0, 'warrior', end);
    const m = act(world, s, 0, { type: 'move', unitIds: [w], to: b });
    // 6 tiles/min = 10 s per road step; open land is ×1.5 = 15 s per step.
    expect(unit(runFor(world, m, 29.9), w)!.tile).toBe(a);
    expect(unit(runFor(world, m, 30.05), w)!.tile).toBe(b);
    const h = put(s, 0, 'horseman', end);
    const hm = act(world, s, 0, { type: 'move', unitIds: [h], to: a });
    expect(unit(runFor(world, hm, 7.6), h)!.tile).toBe(a);
    const mountain = world.tiles.find((t) => t.terrain === 'mountain' && !s.structures[t.id])!.id;
    expect(() => act(world, s, 0, { type: 'move', unitIds: [w], to: mountain })).toThrow(/No road there|can't go/);
  });
});
