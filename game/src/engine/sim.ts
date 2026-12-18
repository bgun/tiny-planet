// The clock: one fixed step of the whole world. Everything that happens over time happens here.
import { RESOURCES, TIME } from '../rules';
import { log } from './actions';
import { incomeSources } from './logic';
import type { World } from './mapgen';
import { advancePopulation, shrinkIfStarving, totalPop } from './population';
import { advanceResearch } from './research';
import { advanceHunts, advanceUnits } from './movement';
import { advanceWorkers } from './workers';
import { advanceBurns } from './burning';
import { advanceWolves } from './wolves';
import { runAi } from './ai';
import type { GameResult, GameState, PlayerId } from './state';

/** Pay each player's income once per production beat. */
const payBeats = (world: World, s: GameState) => {
  if (Math.floor(s.time / TIME.beat + 1e-9) <= s.beats) return;
  s.beats++;
  for (const p of [0, 1] as PlayerId[]) {
    const { total } = incomeSources(world, s, p);
    for (const r of RESOURCES) s.players[p].resources[r] += total[r];
    s.lastBeat[p] = { player: p, time: s.time, gained: total };
    shrinkIfStarving(world, s, p);
  }
};

/** AI players think every TIME.aiInterval seconds (player 1 half an interval after player 0). */
const runAis = (world: World, s: GameState): GameState => {
  let next = s;
  for (const p of [0, 1] as PlayerId[]) {
    if (!next.players[p].isAI) continue;
    const phase = (s.time + (p * TIME.aiInterval) / 2) / TIME.aiInterval;
    if (phase - Math.floor(phase + 1e-9) > TIME.tick / TIME.aiInterval - 1e-9) continue;
    next = runAi(world, next, p);
  }
  return next;
};

const towns = (s: GameState, p: PlayerId) => Object.values(s.structures).filter((x) => x.kind === 'settlement' && x.owner === p).length;

const end = (s: GameState, result: GameResult) => {
  s.status = 'ended';
  s.result = result;
  const text =
    result.winner === null ? (result.reason === 'wolves' ? 'The wolves won' : 'The game ended in a draw') : `${s.players[result.winner].name} won`;
  log(s, text, result.winner);
};

/** A player with no settlements left loses; both at once is a draw. At the optional time limit, most settlements wins. */
const checkEnd = (s: GameState) => {
  const [a, b] = [towns(s, 0), towns(s, 1)];
  if (a === 0 && b === 0) return end(s, { winner: null, reason: 'wolves' });
  if (a === 0 || b === 0) {
    const loser: PlayerId = a === 0 ? 0 : 1;
    return end(s, { winner: loser === 0 ? 1 : 0, reason: s.lastLoss[loser] ?? 'conquest' });
  }
  if (s.maxDays === null || s.time + 1e-9 < s.maxDays * TIME.dayLength) return;
  if (a !== b) return end(s, { winner: a > b ? 0 : 1, reason: 'time' });
  const [pa, pb] = [totalPop(s, 0), totalPop(s, 1)];
  end(s, { winner: pa === pb ? null : pa > pb ? 0 : 1, reason: 'time' });
};

/** Advance the world by one tick (TIME.tick seconds). Pure. */
export const tick = (world: World, state: GameState): GameState => {
  if (state.status !== 'playing') return state;
  const s = structuredClone(state);
  s.time = Math.round((s.time + TIME.tick) * 1000) / 1000;
  advanceHunts(world, s);
  advanceUnits(world, s);
  advanceWorkers(world, s);
  advanceWolves(world, s);
  advanceBurns(world, s);
  advanceResearch(s);
  advancePopulation(world, s);
  payBeats(world, s);
  const after = runAis(world, s);
  checkEnd(after);
  return after;
};
