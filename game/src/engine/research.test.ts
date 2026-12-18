import { describe, expect, it } from 'vitest';
import { IllegalActionError } from './actions';
import { researchRate } from './research';
import { act, runFor, setup } from './testkit';
import { isWalkable } from './mapgen';
import type { GameState } from './state';

const knows = (s: GameState, t: string) => s.players[0].techs.includes(t as never);

describe('research over time', () => {
  it('learns pottery after 60 s, not before', () => {
    const { world, state } = setup();
    const s = act(world, state, 0, { type: 'research', tech: 'pottery' });
    expect(knows(runFor(world, s, 59.9), 'pottery')).toBe(false);
    const done = runFor(world, s, 60.05);
    expect(knows(done, 'pottery')).toBe(true);
    expect(done.players[0].researching).toBeNull();
  });

  it('keeps progress when switching techs', () => {
    const { world, state } = setup();
    let s = act(world, state, 0, { type: 'research', tech: 'mining' });
    s = runFor(world, s, 30);
    s = act(world, s, 0, { type: 'research', tech: 'pottery' });
    s = runFor(world, s, 60.05);
    expect(knows(s, 'pottery')).toBe(true);
    s = act(world, s, 0, { type: 'research', tech: 'mining' });
    expect(knows(runFor(world, s, 29.8), 'mining')).toBe(false);
    expect(knows(runFor(world, s, 30.1), 'mining')).toBe(true);
  });

  it('goes 25% faster with a library, but not a burned one', () => {
    const { world, state } = setup();
    const s = structuredClone(state);
    const spot = world.tiles[world.starts[0]].neighbors.find((t) => isWalkable(world.tiles[t]))!;
    s.structures[spot] = { kind: 'building', owner: 0, building: 'library' };
    expect(researchRate(s, 0)).toBe(1.25);
    const r = act(world, s, 0, { type: 'research', tech: 'pottery' });
    expect(knows(runFor(world, r, 48.1), 'pottery')).toBe(true);
    const burned = structuredClone(s);
    burned.structures[spot] = { kind: 'building', owner: 0, building: 'library', burned: true };
    expect(researchRate(burned, 0)).toBe(1);
  });

  it('still needs prerequisites', () => {
    const { world, state } = setup();
    expect(() => act(world, state, 0, { type: 'research', tech: 'engineering' })).toThrow(IllegalActionError);
  });
});
