// Balance sweep: AI-vs-AI games under a few wolf speeds and villager costs. Skipped unless SIM=1:
//   SIM=1 npx vitest run src/engine/simulate.test.ts
import { describe, expect, it } from 'vitest';
import { ECONOMY, TIME, WOLVES } from '../rules';
import { tick } from './sim';
import { totalPop } from './population';
import { setup } from './testkit';
import type { GameState, PlayerId } from './state';

/** [wolf speed, food per villager, food each person eats per beat] */
const CONFIGS: [number, number, number][] = [
  [21, 8, 1],
  [21, 8, 2],
  [21, 8, 3],
];
const SEEDS = [1, 2, 3, 4];
const MAX_DAYS = 15;
const CHECKPOINTS = [5, 10, 15];

interface Run {
  wolvesKilled: number;
  burned: number;
  ravaged: number;
  ending: string;
  endDay: number;
  towns: Record<number, number[]>;
  /** Per checkpoint: [people, banked food] per player. */
  stock: Record<number, string>;
}

const towns = (s: GameState, p: PlayerId) => Object.values(s.structures).filter((x) => x.kind === 'settlement' && x.owner === p).length;

const play = (seed: number): Run => {
  const { world, state } = setup(seed, true, MAX_DAYS);
  let s = state;
  const run: Run = { wolvesKilled: 0, burned: 0, ravaged: 0, ending: '', endDay: 0, towns: {}, stock: {} };
  let lastLogTime = -1;
  while (s.status === 'playing') {
    s = tick(world, s);
    for (const l of s.log) {
      if (l.time <= lastLogTime) continue;
      if (/caught a wolf/.test(l.text)) run.wolvesKilled++;
      if (/^Wolves burned/.test(l.text)) run.burned++;
      if (/^Wolves destroyed/.test(l.text)) run.ravaged++;
    }
    lastLogTime = s.time;
    const day = Math.round((s.time / TIME.dayLength) * 1000) / 1000;
    if (CHECKPOINTS.includes(day)) {
      run.towns[day] = [towns(s, 0), towns(s, 1)];
      run.stock[day] = s.players.map((pl) => `${totalPop(s, pl.id)}p/${Math.floor(pl.resources.food)}f`).join(' ');
    }
  }
  run.ending = s.result ? `${s.result.winner === null ? 'draw' : `P${s.result.winner}`} by ${s.result.reason}` : '?';
  run.endDay = Math.round((s.time / TIME.dayLength) * 10) / 10;
  return run;
};

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const f = (x: number, d = 1) => (Number.isNaN(x) ? '–' : x.toFixed(d));

describe.skipIf(!process.env.SIM)('balance sweep', () => {
  it('wolves, growth and how games end', () => {
    const lines: string[] = [];
    const original = { speed: WOLVES.speed, cost: ECONOMY.villagerCost.food, eat: ECONOMY.foodPerPop };
    for (const [speed, cost, eat] of CONFIGS) {
      WOLVES.speed = speed;
      ECONOMY.villagerCost.food = cost;
      ECONOMY.foodPerPop = eat;
      const runs = SEEDS.map(play);
      lines.push(
        `wolf ${speed}/min, villager ${cost} food, eats ${eat}/beat: wolves killed ${f(avg(runs.map((r) => r.wolvesKilled)))}, burned ${f(avg(runs.map((r) => r.burned)))}, ` +
          `settlements lost to packs ${f(avg(runs.map((r) => r.ravaged)))}`,
      );
      lines.push('   endings: ' + runs.map((r) => `${r.ending} (day ${r.endDay})`).join('; '));
      lines.push(
        '   towns (P0/P1) by day ' +
          CHECKPOINTS.map((d) => `${d}: ${runs.map((r) => (r.towns[d] ? r.towns[d].join('/') : '–')).join(' ')}`).join('  '),
      );
      lines.push('   people/food (P0 P1) by day ' + CHECKPOINTS.map((d) => `${d}: ${runs.map((r) => r.stock[d] ?? '–').join(' · ')}`).join('  '));
    }
    WOLVES.speed = original.speed;
    ECONOMY.villagerCost.food = original.cost;
    ECONOMY.foodPerPop = original.eat;
    console.log('\n' + lines.join('\n'));
    expect(lines.length).toBe(CONFIGS.length * 4);
  }, 3_600_000);
});
