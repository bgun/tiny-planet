import { describe, expect, it } from 'vitest';
import { TIME } from '../rules';
import { runFor, setup } from './testkit';
import type { GameState } from './state';

const towns = (s: GameState, p: 0 | 1) => Object.values(s.structures).filter((x) => x.kind === 'settlement' && x.owner === p).length;
const kills = (s: GameState) => s.log.filter((l) => /caught a wolf/.test(l.text)).length;

describe('real-time AI', () => {
  let wolvesKilled = 0;
  for (const seed of [3, 11, 2024]) {
    it(`plays a 12-day AI-vs-AI game without getting stuck (seed ${seed})`, () => {
      const { world, state } = setup(seed, true, 12);
      // Count wolf kills as we go (the log only keeps the latest lines).
      let s = state;
      let seen = 0;
      while (s.status === 'playing') {
        s = runFor(world, s, 30);
        const k = kills(s);
        wolvesKilled += Math.max(0, k - seen);
        seen = k;
      }
      expect(s.status).toBe('ended');
      expect(Math.max(towns(s, 0), towns(s, 1))).toBeGreaterThanOrEqual(2);
    }, 30_000);
  }
  it('hunts some wolves across those games', () => {
    expect(wolvesKilled).toBeGreaterThan(0);
  });

  it("runs a whole 12-day game headless in under 25 s with a small state", () => {
    const { world, state } = setup(5, true, 12);
    const t0 = performance.now();
    const end = runFor(world, state, 12 * TIME.dayLength + 1);
    expect(performance.now() - t0).toBeLessThan(25_000);
    expect(JSON.stringify(end).length).toBeLessThan(250_000);
  }, 40_000);
});
