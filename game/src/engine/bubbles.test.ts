import { describe, expect, it } from 'vitest';
import { WOLVES } from '../rules';
import type { GameState } from './state';
import { killWolf } from './wolves';
import { act, findTile, put, rich, runFor, setup } from './testkit';

describe('speech bubbles', () => {
  it('troops that catch a wolf say so over their tile', () => {
    const { state } = setup();
    const s: GameState = structuredClone(state);
    s.wolves = [{ id: 1, tile: 42, path: [], progress: 0, target: null, fleeing: false }];
    killWolf(s, 1, 0);
    expect(s.bubbles.at(-1)).toMatchObject({ tile: 42, text: 'Got the wolf!', time: s.time });
  });

  it('a building that burns down says so', () => {
    const { world, state } = setup();
    const tile = findTile(world, (id) => world.tiles[id].terrain === 'plains' && !state.structures[id])!;
    const s: GameState = structuredClone(state);
    s.wolves = [];
    s.structures[tile] = { kind: 'building', owner: 0, building: 'farm' };
    put(s, 1, 'warrior', tile);
    const after = runFor(world, s, WOLVES.burnTime + 0.5);
    expect(after.bubbles.some((b) => b.tile === tile && b.text === 'Burned down!')).toBe(true);
  });

  it('a new unit says it is ready at its settlement', () => {
    const { world, state } = setup();
    const cap = world.starts[0];
    const s = act(world, rich(state), 0, { type: 'train', tile: cap, unit: 'warrior' });
    expect(s.bubbles.at(-1)).toMatchObject({ tile: cap, text: 'Ready!' });
  });

  it('keeps only the latest bubbles', () => {
    const { state } = setup();
    const s: GameState = structuredClone(state);
    for (let i = 0; i < 40; i++) {
      s.wolves = [{ id: i, tile: i, path: [], progress: 0, target: null, fleeing: false }];
      killWolf(s, i, 0);
    }
    expect(s.bubbles.length).toBeLessThanOrEqual(20);
    expect(s.bubbles.at(-1)?.tile).toBe(39);
  });
});
