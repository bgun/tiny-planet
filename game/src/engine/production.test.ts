import { describe, expect, it } from 'vitest';
import type { GameState } from './state';
import { findTile, put, runFor, setup } from './testkit';

/** Player 0 with one farm on a plains tile (wolves cleared so nothing burns). */
const withFarm = () => {
  const { world, state } = setup();
  const tile = findTile(world, (id) => world.tiles[id].terrain === 'plains' && !state.structures[id])!;
  const s: GameState = structuredClone(state);
  s.structures[tile] = { kind: 'building', owner: 0, building: 'farm' };
  s.wolves = [];
  return { world, s, tile };
};

describe('production', () => {
  it('makes one item at a time: a plains farm (3 food a minute) makes 1 food every 20 s', () => {
    const { world, s } = withFarm();
    const food = s.players[0].resources.food;
    expect(runFor(world, s, 19.9).players[0].resources.food).toBe(food);
    expect(runFor(world, s, 20.1).players[0].resources.food).toBe(food + 1);
    expect(runFor(world, s, 40.1).players[0].resources.food).toBe(food + 2);
  });

  it('totals the same as a minute of income, with no lump harvest', () => {
    const { world, s } = withFarm();
    const food = s.players[0].resources.food;
    expect(runFor(world, s, 60.1).players[0].resources.food).toBe(food + 3);
  });

  it('shows progress toward the next item and when the last one was made', () => {
    const { world, s, tile } = withFarm();
    const half = runFor(world, s, 10).structures[tile];
    expect(half.kind === 'building' && half.making).toBeCloseTo(0.5, 2);
    const made = runFor(world, s, 20.1).structures[tile];
    expect(made.kind === 'building' && made.madeAt).toBeCloseTo(20, 1);
  });

  it('pauses on building sites and burning buildings', () => {
    const { world, s, tile } = withFarm();
    const food = s.players[0].resources.food;
    const site: GameState = structuredClone(s);
    site.structures[tile] = { kind: 'building', owner: 0, building: 'farm', site: { left: 999, arrived: false } };
    expect(runFor(world, site, 30).players[0].resources.food).toBe(food);
    const burning: GameState = structuredClone(s);
    burning.structures[tile] = { kind: 'building', owner: 0, building: 'farm', burning: { by: 1, since: 0 } };
    put(burning, 1, 'warrior', tile);
    const b = runFor(world, burning, 5).structures[tile];
    expect(b.kind === 'building' && b.making).toBeFalsy();
  });
});
