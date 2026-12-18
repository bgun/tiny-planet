import { describe, expect, it } from 'vitest';
import { income } from './logic';
import type { World } from './mapgen';
import { tick } from './sim';
import { isDark, sunPhaseFor } from './sun';
import { act, findTile, runFor, setup } from './testkit';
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
