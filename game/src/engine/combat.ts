// What happens when units arrive on a tile: duels with rival troops, then capturing or setting fire.
import { FORTIFICATIONS } from '../rules';
import { log } from './actions';
import { startBurn } from './burning';
import { isDark } from './sun';
import { killWolf } from './wolves';
import { fortificationAt, unitPower } from './logic';
import type { World } from './mapgen';
import { rngStep } from './rng';
import type { BattleReport, GameState, PlayerId, Unit } from './state';

const MAX_BATTLES_KEPT = 20;

const strongestFirst = (a: Unit, b: Unit) => unitPower(b) - unitPower(a);

/**
 * The attacker's chance to win a battle of one-on-one duels: each side's strongest surviving unit fights; the
 * attacker's unit wins with a / (a + d + fort); the loser dies. Ends when a side has no units left.
 */
export const duelWinChance = (attackers: number[], defenders: number[], fort: number): number => {
  const a = [...attackers].sort((x, y) => y - x);
  const d = [...defenders].sort((x, y) => y - x);
  const memo = new Map<number, number>();
  const f = (i: number, j: number): number => {
    if (j === d.length) return 1;
    if (i === a.length) return 0;
    const key = i * 1000 + j;
    const hit = memo.get(key);
    if (hit !== undefined) return hit;
    const q = a[i] / (a[i] + d[j] + fort);
    const result = q * f(i, j + 1) + (1 - q) * f(i + 1, j);
    memo.set(key, result);
    return result;
  };
  return f(0, 0);
};

/** Fight the rival troops on `tile`. Returns the surviving attackers (empty if they lost). */
const fight = (state: GameState, attackers: Unit[], tile: number): Unit[] => {
  const p = attackers[0].owner;
  const defenders = state.units.filter((u) => u.tile === tile && u.owner !== p).sort(strongestFirst);
  const defenderId = defenders[0].owner;
  const fort = fortificationAt(state, tile, defenderId);
  const att = [...attackers].sort(strongestFirst);
  const def = [...defenders];
  const winChance = duelWinChance(att.map(unitPower), def.map(unitPower), fort.defense);
  const lostA: Unit[] = [];
  const lostD: Unit[] = [];
  let duels = 0;
  while (att.length && def.length) {
    duels++;
    const a = unitPower(att[0]);
    const d = unitPower(def[0]) + fort.defense;
    const [roll, next] = rngStep(state.rng);
    state.rng = next;
    if (roll < a / (a + d)) lostD.push(def.shift()!);
    else lostA.push(att.shift()!);
  }
  const dead = new Set([...lostA, ...lostD].map((u) => u.id));
  state.units = state.units.filter((u) => !dead.has(u.id));

  const report: BattleReport = {
    id: state.nextBattleId++,
    time: state.time,
    tile,
    attacker: { player: p, before: attackers.map((u) => u.type), lost: lostA.map((u) => u.type) },
    defender: { player: defenderId, before: defenders.map((u) => u.type), lost: lostD.map((u) => u.type) },
    fortification: fort.defense,
    fortificationName: fort.name,
    rounds: duels,
    winChance,
    winner: att.length ? 'attacker' : 'defender',
    captured: null,
  };
  state.battles.push(report);
  if (state.battles.length > MAX_BATTLES_KEPT) state.battles.splice(0, state.battles.length - MAX_BATTLES_KEPT);
  const name = state.players[p].name;
  log(state, `${name} ${att.length ? 'won' : 'lost'} a battle (lost ${lostA.length}, killed ${lostD.length})`, p);
  return att;
};

/** Units step onto `tile`: fight whoever's there, then take a settlement, start a fire, or just stand. */
export const arrive = (world: World, state: GameState, units: Unit[], tile: number) => {
  const p: PlayerId = units[0].owner;
  let movers = units;
  if (state.units.some((u) => u.tile === tile && u.owner !== p)) {
    movers = fight(state, units, tile);
    if (!movers.length) return;
  }
  const report = state.battles.at(-1);
  const justFought = report && report.time === state.time && report.tile === tile;
  const s = state.structures[tile];
  let captured: string | null = null;

  if (s?.kind === 'settlement' && s.owner !== p) {
    // One attacker settles in as a villager; the settlement changes sides.
    const settler = [...movers].sort(strongestFirst).at(-1)!;
    state.units = state.units.filter((u) => u.id !== settler.id);
    movers = movers.filter((u) => u.id !== settler.id);
    captured = s.capital ? 'Capital' : FORTIFICATIONS[s.level - 1].name;
    state.lastLoss[s.owner] = 'conquest';
    state.structures[tile] = { ...s, owner: p, capital: false, villagers: s.villagers + 1 };
  } else if (s?.kind === 'building' && s.owner !== p && !s.burned && movers.some((u) => u.path.length <= 1)) {
    // Troops stopping on a rival building set it alight; troops just passing through don't.
    startBurn(state, tile, p);
  }
  if (state.forts[tile] !== undefined && state.forts[tile] !== p) {
    state.forts[tile] = p;
    captured ??= 'Fortified hex';
  }
  for (const u of movers) u.tile = tile;
  // Catching a wolf: troops stepping onto a visible (night-time) wolf kill it.
  if (isDark(world.tiles[tile], state.time, state.sunPhase)) {
    for (const w of state.wolves.filter((x) => x.tile === tile)) killWolf(state, w.id, p);
  }
  // Hunters whose wolf is gone stand down.
  for (const u of movers) if (u.hunting !== undefined && !state.wolves.some((w) => w.id === u.hunting)) delete u.hunting;
  if (captured) {
    log(state, `${state.players[p].name} captured a ${captured}`, p);
    if (justFought) report.captured = captured;
  }
};
