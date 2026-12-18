// Balance sweep: AI-vs-AI games at several wolf speeds. Skipped unless SIM=1:
//   SIM=1 npx vitest run src/engine/simulate.test.ts
import { describe, expect, it } from 'vitest';
import { TECHS, TIME, WOLVES } from '../rules';
import { victoryPoints } from './logic';
import { tick } from './sim';
import { setup } from './testkit';
import type { GameState, PlayerId } from './state';

/** [wolf speed, hunt radius] */
const CONFIGS: [number, number][] = [
  [3, 6],
  [3, 10],
  [4, 6],
  [4, 10],
];
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
const DAYS = 12;
const CHECKPOINTS = [4, 6, 8, 10, 12];

interface Run {
  burns: number[];
  firstBurnDay: number | null;
  burnedShareDay10: number;
  towns: Record<number, number>;
  vp: Record<number, number>;
  techsDay10: number;
}

const buildings = (s: GameState, p: PlayerId) => Object.values(s.structures).filter((x) => x.kind === 'building' && x.owner === p);

const play = (seed: number): Run[] => {
  const { world, state } = setup(seed, true, DAYS);
  let s = state;
  const runs: Run[] = [0, 1].map(() => ({ burns: [], firstBurnDay: null, burnedShareDay10: 0, towns: {}, vp: {}, techsDay10: 0 }));
  const burnedBefore = [0, 0];
  while (s.status === 'playing') {
    s = tick(world, s);
    const day = s.time / TIME.dayLength;
    for (const p of [0, 1] as PlayerId[]) {
      const burned = buildings(s, p).filter((b) => b.kind === 'building' && b.burnedAt !== undefined && b.burnedAt > s.time - TIME.tick - 1e-6).length;
      if (burned > 0) {
        runs[p].burns.push(day);
        runs[p].firstBurnDay ??= day;
      }
      burnedBefore[p] += burned;
      const whole = Math.round(day * 10) / 10;
      if (CHECKPOINTS.includes(whole) && Math.abs(day - whole) < TIME.tick / TIME.dayLength / 2) {
        runs[p].towns[whole] = Object.values(s.structures).filter((x) => x.kind === 'settlement' && x.owner === p).length;
        runs[p].vp[whole] = victoryPoints(s, p).total;
        if (whole === 10) {
          const all = buildings(s, p);
          runs[p].burnedShareDay10 = all.length ? all.filter((b) => b.kind === 'building' && b.burned).length / all.length : 0;
          runs[p].techsDay10 = s.players[p].techs.length;
        }
      }
    }
  }
  return runs;
};

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const f = (x: number, d = 1) => (Number.isNaN(x) ? '–' : x.toFixed(d));

describe.skipIf(!process.env.SIM)('balance sweep', () => {
  it('wolf speed and game length', () => {
    const lines: string[] = [];
    const original = { ...WOLVES };
    for (const [speed, radius] of CONFIGS) {
      WOLVES.speed = speed;
      WOLVES.huntRadius = radius;
      const runs = SEEDS.flatMap(play);
      const first = runs.map((r) => r.firstBurnDay).filter((d): d is number => d !== null);
      lines.push(
        `speed ${speed} radius ${radius}: burns/player ${f(avg(runs.map((r) => r.burns.length)))}, first burn day ${f(avg(first))} ` +
          `(${first.length}/${runs.length} players burned), burned at day 10 ${f(avg(runs.map((r) => r.burnedShareDay10)) * 100, 0)}%, ` +
          `techs by day 10 ${f(avg(runs.map((r) => r.techsDay10)))}/${Object.keys(TECHS).length}`,
      );
      lines.push(
        '   towns/VP by day ' + CHECKPOINTS.map((d) => `${d}: ${f(avg(runs.map((r) => r.towns[d] ?? NaN)))}/${f(avg(runs.map((r) => r.vp[d] ?? NaN)))}`).join('  '),
      );
    }
    Object.assign(WOLVES, original);
    console.log('\n' + lines.join('\n'));
    expect(lines.length).toBe(CONFIGS.length * 2);
  }, 900_000);
});
