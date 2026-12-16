// The only way game state changes. Pure: (world, state, action) → new state.
// Online play will sync a log of these actions and replay them.
import { ECONOMY, FORTIFICATIONS, FORTIFIED_HEX, RESOURCES, TERRAIN, type BuildingId, type Resources, type TechId, type UnitId } from '../rules';
import {
  buildingDef,
  checkBuilding,
  checkUpgrade,
  checkMove,
  checkResearch,
  checkRoad,
  checkSettlement,
  checkTrain,
  disbandValue,
  freePop,
  incomeSources,
  isOffRoadStep,
  populationCap,
  refund,
  roadCost,
  settlementCost,
  victoryPoints,
  techDef,
  unitDef,
  addResources,
  battleSetup,
  battleWinChance,
  checkFortifyHex,
  checkFortifySettlement,
  unitPower,
  type Check,
} from './logic';
import type { World } from './mapgen';
import { rngStep } from './rng';
import type { BattleReport, GameState, PlayerId, Unit } from './state';

export type Action =
  /** A road on land, or a bridge on shallows. */
  | { type: 'buildRoad'; tile: number }
  | { type: 'buildBuilding'; tile: number; building: BuildingId }
  | { type: 'foundSettlement'; tile: number }
  | { type: 'train'; tile: number; unit: UnitId }
  /** Move units that share a tile one step, together. Moving onto enemies attacks with all of them. */
  | { type: 'move'; unitIds: number[]; to: number }
  /** Upgrade your settlement's fortification one level (Settlement → Stronghold → Fortress → Citadel). */
  | { type: 'fortifySettlement'; tile: number }
  /** Build walls on a hex next to your settlement. */
  | { type: 'fortifyHex'; tile: number }
  /** Upgrade your building in place (farm → granary, quarry → mine). */
  | { type: 'upgradeBuilding'; tile: number }
  | { type: 'disband'; tile: number }
  | { type: 'disbandUnit'; unitId: number }
  | { type: 'research'; tech: TechId }
  | { type: 'endTurn' };

export class IllegalActionError extends Error {}

const ensure = (check: Check) => {
  if (check) throw new IllegalActionError(check.reason);
};

const pay = (state: GameState, p: PlayerId, cost: Resources) => {
  for (const r of RESOURCES) state.players[p].resources[r] -= cost[r] ?? 0;
};

const gain = (state: GameState, p: PlayerId, amount: Resources) => {
  for (const r of RESOURCES) state.players[p].resources[r] += amount[r] ?? 0;
};

const log = (state: GameState, text: string) => {
  state.log.push({ turn: state.turn, player: state.current, text });
  if (state.log.length > 60) state.log.splice(0, state.log.length - 60);
};

/** Complete the current research target if banked science covers it. Returns the tech, if any. */
const tryCompleteResearch = (state: GameState, p: PlayerId): TechId | null => {
  const player = state.players[p];
  const tech = player.researching;
  if (!tech || player.resources.science < techDef(tech).cost) return null;
  player.resources.science -= techDef(tech).cost;
  player.techs.push(tech);
  player.researching = null;
  log(state, `${player.name} discovered ${techDef(tech).name}`);
  return tech;
};

/** Start-of-turn bookkeeping: income, population, research, unit moves, and the turn report. */
const beginTurn = (world: World, state: GameState, p: PlayerId) => {
  const player = state.players[p];
  const { sources, total } = incomeSources(world, state, p);
  gain(state, p, total);
  const popBefore = player.population;
  const cap = populationCap(world, state, p);
  const settlements = Object.values(state.structures).filter((s) => s.kind === 'settlement' && s.owner === p).length;
  if (player.population < cap) {
    player.population = Math.min(cap, player.population + settlements * ECONOMY.popGrowthPerSettlement);
  } else if (player.population > cap) {
    player.population = Math.max(cap, player.population - ECONOMY.popShrinkPerTurn);
  }
  const discovered = tryCompleteResearch(state, p);
  for (const u of state.units) if (u.owner === p) u.movesLeft = unitDef(u.type).moves;
  const vpNow = victoryPoints(state, p).total;
  state.reports[p] = {
    player: p,
    turn: state.turn,
    gained: total,
    sources,
    population: { before: popBefore, after: player.population, cap, free: freePop(state, p) },
    vp: { before: state.reports[p]?.vp.after ?? vpNow, after: vpNow },
    discovered,
  };
};

export const startGame = (world: World, state: GameState): GameState => {
  const next = structuredClone(state);
  beginTurn(world, next, next.current);
  return next;
};

export const applyAction = (world: World, state: GameState, action: Action): GameState => {
  if (state.status !== 'playing') throw new IllegalActionError('Game is over');
  const s = structuredClone(state);
  const p = s.current;
  const player = s.players[p];

  switch (action.type) {
    case 'buildRoad': {
      ensure(checkRoad(world, s, p, action.tile));
      pay(s, p, roadCost(world, action.tile));
      const kind = TERRAIN[world.tiles[action.tile].terrain].transport === 'bridge' ? 'bridge' : 'road';
      s.structures[action.tile] = { kind };
      break;
    }
    case 'buildBuilding': {
      ensure(checkBuilding(world, s, p, action.tile, action.building));
      const def = buildingDef(action.building);
      pay(s, p, def.cost);
      s.structures[action.tile] = { kind: 'building', owner: p, building: action.building };
      log(s, `${player.name} built a ${def.name}`);
      break;
    }
    case 'foundSettlement': {
      ensure(checkSettlement(world, s, p, action.tile));
      const cost = settlementCost(s, p);
      pay(s, p, cost);
      s.structures[action.tile] = { kind: 'settlement', owner: p, capital: false, paid: cost, level: 1 };
      log(s, `${player.name} founded a settlement`);
      break;
    }
    case 'train': {
      ensure(checkTrain(s, p, action.tile, action.unit));
      const def = unitDef(action.unit);
      pay(s, p, def.cost);
      s.units.push({ id: s.nextUnitId++, owner: p, type: action.unit, tile: action.tile, movesLeft: 0 });
      log(s, `${player.name} trained a ${def.name}`);
      break;
    }
    case 'move': {
      const ids = new Set(action.unitIds);
      const units = s.units.filter((u) => ids.has(u.id));
      if (units.length !== ids.size || !units.length) throw new IllegalActionError('No such unit');
      const result = checkMove(world, s, p, units, action.to);
      if ('reason' in result) throw new IllegalActionError(result.reason);
      if (result.ok === 'attack') {
        resolveBattle(s, units, action.to);
        break;
      }
      // The stack moves at its slowest member's pace: everyone ends with the same moves left.
      const left = isOffRoadStep(s, units[0].tile, action.to) ? 0 : Math.min(...units.map((u) => u.movesLeft)) - 1;
      for (const u of units) {
        u.tile = action.to;
        u.movesLeft = left;
      }
      captureEmpty(s, p, action.to);
      break;
    }
    case 'fortifySettlement': {
      const up = checkFortifySettlement(s, p, action.tile);
      if (!up) throw new IllegalActionError("Can't fortify that");
      ensure(up.check);
      const def = FORTIFICATIONS[up.to - 1];
      const town = s.structures[action.tile];
      pay(s, p, def.cost);
      if (town.kind === 'settlement') s.structures[action.tile] = { ...town, level: up.to, paid: addResources(town.paid, def.cost) };
      log(s, `${player.name} fortified a settlement into a ${def.name}`);
      break;
    }
    case 'fortifyHex': {
      ensure(checkFortifyHex(world, s, p, action.tile));
      pay(s, p, FORTIFIED_HEX.cost);
      s.forts[action.tile] = p;
      log(s, `${player.name} fortified a hex`);
      break;
    }
    case 'upgradeBuilding': {
      const up = checkUpgrade(s, p, action.tile);
      if (!up) throw new IllegalActionError("Can't upgrade that");
      ensure(up.check);
      const from = s.structures[action.tile];
      pay(s, p, buildingDef(up.to).cost);
      s.structures[action.tile] = { kind: 'building', owner: p, building: up.to };
      log(s, `${player.name} upgraded a ${from.kind === 'building' ? buildingDef(from.building).name : ''} to a ${buildingDef(up.to).name}`);
      break;
    }
    case 'disband': {
      const value = disbandValue(s, p, action.tile);
      if (!value) throw new IllegalActionError("Can't disband that");
      const target = s.structures[action.tile];
      gain(s, p, value);
      delete s.structures[action.tile];
      log(s, `${player.name} disbanded a ${target.kind === 'building' ? buildingDef(target.building).name : 'settlement'}`);
      break;
    }
    case 'disbandUnit': {
      const unit = s.units.find((u) => u.id === action.unitId);
      if (!unit || unit.owner !== p) throw new IllegalActionError('Not your unit');
      gain(s, p, refund(unitDef(unit.type).cost));
      s.units = s.units.filter((u) => u.id !== unit.id);
      log(s, `${player.name} disbanded a ${unitDef(unit.type).name}`);
      break;
    }
    case 'research': {
      ensure(checkResearch(s, p, action.tech));
      player.researching = action.tech;
      tryCompleteResearch(s, p);
      break;
    }
    case 'endTurn': {
      const nextPlayer: PlayerId = p === 0 ? 1 : 0;
      if (nextPlayer === 0) s.turn++;
      if (s.turn > s.maxTurns) {
        s.turn = s.maxTurns;
        s.status = 'ended';
        log(s, 'The game is over');
        break;
      }
      s.current = nextPlayer;
      beginTurn(world, s, nextPlayer);
      break;
    }
  }
  return s;
};

/** Walking onto an enemy building or fortified hex with nobody defending it takes it over. */
const captureEmpty = (s: GameState, p: PlayerId, tile: number): string | null => {
  let taken: string | null = null;
  const target = s.structures[tile];
  if (target?.kind === 'building' && target.owner !== p) {
    s.structures[tile] = { ...target, owner: p };
    taken = buildingDef(target.building).name;
  }
  if (target?.kind === 'settlement' && target.owner !== p) {
    s.structures[tile] = { ...target, owner: p, capital: false };
    taken = target.capital ? 'Capital' : FORTIFICATIONS[target.level - 1].name;
  }
  if (s.forts[tile] !== undefined && s.forts[tile] !== p) {
    s.forts[tile] = p;
    taken ??= 'Fortified hex';
  }
  if (taken) log(s, `${s.players[p].name} captured a ${taken}`);
  return taken;
};

const MAX_BATTLES_KEPT = 20;
const MAX_ROUNDS = 200;

/**
 * A whole battle in one move. Each round the attacker wins with p = A / (A + D) (A = attackers' combined power,
 * D = defenders' combined power + fortification); the round's loser loses its weakest unit. It ends when one side
 * has no units left. An empty settlement fights with its walls: winning one round against them takes it.
 * Winners move in (attackers) or stay (defenders); either way the attackers' turn is over.
 */
const resolveBattle = (s: GameState, attackers: Unit[], to: number) => {
  const p = attackers[0].owner;
  const { defenders, defenderId, fort } = battleSetup(s, p, to);
  const byPower = (a: Unit, b: Unit) => unitPower(b) - unitPower(a);
  const att = [...attackers].sort(byPower);
  const def = [...defenders].sort(byPower);
  const winChance = battleWinChance(att.map(unitPower), def.map(unitPower), fort.defense);
  const wallsOnly = def.length === 0;
  const lostA: Unit[] = [];
  const lostD: Unit[] = [];
  const total = (xs: Unit[]) => xs.reduce((t, u) => t + unitPower(u), 0);

  let rounds = 0;
  let attackerWon = false;
  while (att.length && rounds < MAX_ROUNDS) {
    rounds++;
    const A = total(att);
    const D = total(def) + fort.defense;
    const [roll, next] = rngStep(s.rng);
    s.rng = next;
    if (roll < A / (A + D)) {
      if (wallsOnly) {
        attackerWon = true;
        break;
      }
      lostD.push(def.pop()!);
      if (!def.length) {
        attackerWon = true;
        break;
      }
    } else {
      lostA.push(att.pop()!);
    }
  }

  const dead = new Set([...lostA, ...lostD].map((u) => u.id));
  s.units = s.units.filter((u) => !dead.has(u.id));
  for (const u of s.units) if (attackers.some((a) => a.id === u.id)) u.movesLeft = 0;

  let captured: string | null = null;
  if (attackerWon) {
    for (const u of s.units) if (attackers.some((a) => a.id === u.id)) u.tile = to;
    captured = captureEmpty(s, p, to);
  }

  const report: BattleReport = {
    id: s.nextBattleId++,
    turn: s.turn,
    tile: to,
    attacker: { player: p, before: attackers.map((u) => u.type), lost: lostA.map((u) => u.type) },
    defender: { player: defenderId ?? (p === 0 ? 1 : 0), before: defenders.map((u) => u.type), lost: lostD.map((u) => u.type) },
    fortification: fort.defense,
    fortificationName: fort.name,
    rounds,
    winChance,
    winner: attackerWon ? 'attacker' : 'defender',
    captured,
  };
  s.battles.push(report);
  if (s.battles.length > MAX_BATTLES_KEPT) s.battles.splice(0, s.battles.length - MAX_BATTLES_KEPT);
  const name = s.players[p].name;
  log(
    s,
    attackerWon
      ? `${name} won a battle (lost ${lostA.length}, killed ${lostD.length})`
      : `${name} lost a battle (lost ${lostA.length}, killed ${lostD.length})`,
  );
};
