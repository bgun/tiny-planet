import { describe, expect, it } from 'vitest';
import { TIME } from '../rules';
import { runFor, setup } from './testkit';
import type { GameState } from './state';

const towns = (s: GameState, p: 0 | 1) => Object.values(s.structures).filter((x) => x.kind === 'settlement' && x.owner === p).length;

describe('real-time AI', () => {
  for (const seed of [3, 11, 2024]) {
    it(`expands over a 10-day AI-vs-AI game (seed ${seed})`, () => {
      const { world, state } = setup(seed, true);
      const end = runFor(world, state, 10 * TIME.dayLength + 1);
      expect(end.status).toBe('ended');
      expect(Math.max(towns(end, 0), towns(end, 1))).toBeGreaterThanOrEqual(2);
    }, 20_000);
  }

  it('runs a whole game headless in under 12 s with a small state', () => {
    const { world, state } = setup(5, true);
    const t0 = performance.now();
    const end = runFor(world, state, 10 * TIME.dayLength + 1);
    expect(performance.now() - t0).toBeLessThan(12_000);
    expect(end.wolves.length).toBeGreaterThanOrEqual(9);
    expect(JSON.stringify(end).length).toBeLessThan(200_000);
  }, 20_000);
});
