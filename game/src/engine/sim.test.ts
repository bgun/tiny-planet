import { describe, expect, it } from 'vitest';
import { income } from './logic';
import type { World } from './mapgen';
import { tick } from './sim';
import { isDark, sunPhaseFor } from './sun';
import { act, findTile, put, roadOut, runFor, setup } from './testkit';
import { TIME } from '../rules';

describe('clock', () => {
  it('advances time by one tick', () => {
    const { world, state } = setup();
    expect(tick(world, state).time).toBeCloseTo(0.1);
  });

  it('pays a production beat every 60 s', () => {
    const { world, state } = setup();
    const before = state.players[0].resources.food;
    const almost = runFor(world, state, 59.9);
    expect(almost.players[0].resources.food).toBe(before);
    const after = runFor(world, almost, 0.2);
    expect(after.players[0].resources.food).toBe(before + income(world, state, 0).food);
    expect(after.beats).toBe(1);
  });

  it('ends after maxDays', () => {
    const { world, state } = setup(7, false, 1);
    expect(runFor(world, state, TIME.dayLength + 0.2).status).toBe('ended');
  });

  it('lets either player act at any time', () => {
    const { world, state } = setup();
    const cap = world.starts[1];
    const tile = findTile(world, (id) => world.tiles[cap].neighbors.includes(id) && world.tiles[id].terrain !== 'mountain' && ['plains', 'desert', 'forest'].includes(world.tiles[id].terrain))!;
    const s = act(world, runFor(world, state, 5), 1, { type: 'buildRoad', tile });
    expect(s.structures[tile]?.kind).toBe('road');
  });
});

describe('sun', () => {
  const at = (lonDeg: number) => {
    const a = (lonDeg * Math.PI) / 180;
    return { id: 0, center: [Math.cos(a), 0, Math.sin(a)] } as unknown as World['tiles'][number];
  };
  const fake = { tiles: [at(0), at(40)], starts: [0, 1] } as unknown as World;

  it('starts with both capitals in morning light', () => {
    const phase = sunPhaseFor(fake);
    expect(isDark(fake.tiles[0], 0, phase)).toBe(false);
    expect(isDark(fake.tiles[1], 0, phase)).toBe(false);
  });

  it('puts the far side in the dark', () => {
    const phase = sunPhaseFor(fake);
    expect(isDark(at(200), 0, phase)).toBe(true);
  });

  it('brings night to the capitals half a day later', () => {
    const phase = sunPhaseFor(fake);
    expect(isDark(fake.tiles[0], TIME.dayLength / 2, phase)).toBe(true);
    expect(isDark(fake.tiles[1], TIME.dayLength / 2, phase)).toBe(true);
  });
});

describe('how games end', () => {
  it('ends when a player loses their last settlement, the captor winning', () => {
    const { world, s, path } = roadOut();
    const w = put(s, 1, 'warrior', path[1]);
    const m = runFor(world, act(world, s, 1, { type: 'move', unitIds: [w], to: path[0] }), 25);
    expect(m.status).toBe('ended');
    expect(m.result).toEqual({ winner: 1, reason: 'conquest' });
  });

  it('is a draw (the wolves won) if both lose their last settlement together', () => {
    const { world, state } = setup();
    const s = structuredClone(state);
    for (const t of world.starts) s.structures[t] = { kind: 'road' };
    const ended = tick(world, s);
    expect(ended.result).toEqual({ winner: null, reason: 'wolves' });
    expect(tick(world, ended)).toBe(ended);
  });

  it('at the time limit, gives it to whoever has more settlements', () => {
    const { world, state } = setup(7, false, 1);
    const s = structuredClone(state);
    const spot = world.tiles.find((t) => t.terrain === 'plains' && !s.structures[t.id])!.id;
    s.structures[spot] = { kind: 'settlement', owner: 1, capital: false, paid: {}, level: 1, villagers: 0, growth: 0 };
    const end = runFor(world, s, TIME.dayLength + 0.2);
    expect(end.result).toEqual({ winner: 1, reason: 'time' });
  });

  it('runs on with no time limit', () => {
    const { world, state } = setup(7, false, null);
    const s = structuredClone(state);
    s.time = 20 * TIME.dayLength;
    expect(tick(world, s).status).toBe('playing');
  });
});
