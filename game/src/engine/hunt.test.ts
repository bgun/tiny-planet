import { describe, expect, it } from 'vitest';
import { TIME } from '../rules';
import { hexDistances, type World } from './mapgen';
import { isDark } from './sun';
import { act, put, runFor, setup, unit } from './testkit';
import type { GameState, Wolf } from './state';
import { wolfWalkable } from './wolves';

const wolf = (s: GameState, tile: number): Wolf => {
  const w: Wolf = { id: s.nextWolfId++, tile, path: [], progress: 0, target: null, fleeing: false };
  s.wolves.push(w);
  return w;
};

const open = (world: World, s: GameState, t: number) =>
  ['plains', 'desert', 'forest'].includes(world.tiles[t].terrain) && !s.structures[t];

/** A dark night on a big patch of open land: hunters `gap` tiles from a wolf, no other troops or wolves. */
const hunt = (seed = 7, gap = 3) => {
  const { world, state } = setup(seed);
  const s = structuredClone(state);
  s.units = [];
  s.wolvesSpawned = 99;
  const home = world.starts[0];
  // Just after dusk at the capital, so the whole night is ahead.
  let t0 = 0;
  while (!isDark(world.tiles[home], t0, s.sunPhase)) t0 += 1;
  s.time = t0 + 2;
  // Open tiles in the dark, with `gap` open steps between hunter and wolf.
  for (const [t, d] of hexDistances(world.tiles, home, 8)) {
    if (d < 3 || !open(world, s, t) || !isDark(world.tiles[t], s.time, s.sunPhase)) continue;
    const far = [...hexDistances(world.tiles, t, gap)].find(([x, dx]) => dx === gap && open(world, s, x) && isDark(world.tiles[x], s.time, s.sunPhase));
    if (far) return { world, s, from: t, at: far[0] };
  }
  throw new Error('no hunting ground');
};

describe('hunting wolves', () => {
  it('horsemen run a wolf down on open land', () => {
    const { world, s, from, at } = hunt();
    const w = wolf(s, at);
    const h = [put(s, 0, 'horseman', from), put(s, 0, 'horseman', from)];
    const m = runFor(world, act(world, s, 0, { type: 'hunt', unitIds: h, wolfId: w.id }), 60);
    expect(m.wolves.find((x) => x.id === w.id)).toBeUndefined();
    expect(m.units.every((u) => u.hunting === undefined)).toBe(true);
  });

  it('a warrior can’t catch one', () => {
    const { world, s, from, at } = hunt();
    const w = wolf(s, at);
    const war = put(s, 0, 'warrior', from);
    const m = runFor(world, act(world, s, 0, { type: 'hunt', unitIds: [war], wolfId: w.id }), 30);
    expect(m.wolves.find((x) => x.id === w.id)).toBeDefined();
  });

  it('hunters stop when the wolf reaches a mountain', () => {
    const { world, s, from, at } = hunt();
    const mountain = world.tiles[at].neighbors.find((n) => world.tiles[n].terrain === 'mountain');
    const w = wolf(s, at);
    const h = put(s, 0, 'horseman', from);
    let m = act(world, s, 0, { type: 'hunt', unitIds: [h], wolfId: w.id });
    // Put the wolf straight onto a mountain (or any bare mountain, if none is next to it).
    const peak = mountain ?? world.tiles.find((t) => t.terrain === 'mountain' && wolfWalkable(t))!.id;
    m.wolves[0].tile = peak;
    m.wolves[0].path = [];
    m = runFor(world, m, 15);
    expect(unit(m, h)!.hunting).toBeUndefined();
    expect(unit(m, h)!.path).toHaveLength(0);
  });

  it('hunters stop when day comes', () => {
    const { world, s, from, at } = hunt();
    const w = wolf(s, at);
    const war = put(s, 0, 'warrior', from);
    const m = runFor(world, act(world, s, 0, { type: 'hunt', unitIds: [war], wolfId: w.id }), TIME.dayLength / 2);
    expect(unit(m, war)!.hunting).toBeUndefined();
  });

  it('can’t hunt a wolf you can’t see', () => {
    const { world, state } = setup();
    const s = structuredClone(state);
    const lit = world.tiles.find((t) => open(world, s, t.id) && !isDark(t, 0, s.sunPhase))!.id;
    const w = wolf(s, lit);
    const war = s.units.find((u) => u.owner === 0)!.id;
    expect(() => act(world, s, 0, { type: 'hunt', unitIds: [war], wolfId: w.id })).toThrow(/see that wolf/);
  });

  it('hunters stop cleanly if someone else gets the wolf first', () => {
    const { world, s, from, at } = hunt();
    const w = wolf(s, at);
    const war = put(s, 0, 'warrior', from);
    let m = act(world, s, 0, { type: 'hunt', unitIds: [war], wolfId: w.id });
    m = runFor(world, m, 1);
    m.wolves = [];
    m = runFor(world, m, 5);
    expect(unit(m, war)!.hunting).toBeUndefined();
  });
});
