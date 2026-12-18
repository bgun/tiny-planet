// What players do. Pure: (world, state, player, action) → new state. Time passing is in sim.ts.
import { ECONOMY, FORTIFICATIONS, FORTIFIED_HEX, RESOURCES, TERRAIN, type BuildingId, type Resources, type TechId, type UnitId } from '../rules';
import {
  addResources,
  buildingDef,
  checkBuilding,
  checkFortifyHex,
  checkFortifySettlement,
  checkMove,
  checkResearch,
  checkRestore,
  checkRoad,
  checkSettlement,
  checkTrain,
  checkUpgrade,
  disbandValue,
  refund,
  roadCost,
  settlementCost,
  unitDef,
  type Check,
} from './logic';
import type { World } from './mapgen';
import { orderMove } from './movement';
import { isDark } from './sun';
import { returnVillager, takeVillagers } from './population';
import { sendWorker } from './workers';
import type { GameState, PlayerId } from './state';

export type Action =
  /** A road on land, or a bridge on shallows. */
  | { type: 'buildRoad'; tile: number }
  | { type: 'buildBuilding'; tile: number; building: BuildingId }
  | { type: 'foundSettlement'; tile: number }
  | { type: 'train'; tile: number; unit: UnitId }
  /** Move units that share a tile one step, together. Moving onto enemies attacks with all of them. */
  | { type: 'move'; unitIds: number[]; to: number }
  /** Chase a visible wolf with units sharing a tile, until it's caught, reaches a mountain, or day hides it. */
  | { type: 'hunt'; unitIds: number[]; wolfId: number }
  /** Upgrade your settlement's fortification one level (Settlement → Stronghold → Fortress → Citadel). */
  | { type: 'fortifySettlement'; tile: number }
  /** Build walls on a hex next to your settlement. */
  | { type: 'fortifyHex'; tile: number }
  /** Upgrade your building in place (farm → granary, quarry → mine). */
  | { type: 'upgradeBuilding'; tile: number }
  | { type: 'disband'; tile: number }
  /** Send a villager back into your burned building. */
  | { type: 'restore'; tile: number }
  | { type: 'disbandUnit'; unitId: number }
  | { type: 'research'; tech: TechId };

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

export const log = (state: GameState, text: string, player: PlayerId | null = null) => {
  state.log.push({ time: state.time, player, text });
  if (state.log.length > 60) state.log.splice(0, state.log.length - 60);
};

/** Player `p` does something. Either player may act at any time. */
export const applyAction = (world: World, state: GameState, p: PlayerId, action: Action): GameState => {
  if (state.status !== 'playing') throw new IllegalActionError('Game is over');
  const s = structuredClone(state);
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
      const from = takeVillagers(world, s, p, action.tile, 1)!;
      s.structures[action.tile] = {
        kind: 'building',
        owner: p,
        building: action.building,
        site: { left: ECONOMY.buildSeconds, arrived: false },
      };
      sendWorker(world, s, p, from, action.tile);
      log(s, `${player.name} built a ${def.name}`, p);
      break;
    }
    case 'foundSettlement': {
      ensure(checkSettlement(world, s, p, action.tile));
      const cost = settlementCost(s, p);
      pay(s, p, cost);
      takeVillagers(world, s, p, action.tile, ECONOMY.settlementPop);
      s.structures[action.tile] = {
        kind: 'settlement',
        owner: p,
        capital: false,
        paid: cost,
        level: 1,
        villagers: ECONOMY.settlementPop,
        growth: 0,
      };
      log(s, `${player.name} founded a settlement`, p);
      break;
    }
    case 'train': {
      ensure(checkTrain(s, p, action.tile, action.unit));
      const def = unitDef(action.unit);
      pay(s, p, def.cost);
      const town = s.structures[action.tile];
      if (town.kind === 'settlement') town.villagers -= def.popCost;
      s.units.push({ id: s.nextUnitId++, owner: p, type: action.unit, tile: action.tile, path: [], progress: 0, stepTime: 0, speed: 0 });
      log(s, `${player.name} trained a ${def.name}`, p);
      break;
    }
    case 'move': {
      const ids = new Set(action.unitIds);
      const units = s.units.filter((u) => ids.has(u.id));
      if (units.length !== ids.size || !units.length) throw new IllegalActionError('No such unit');
      const result = checkMove(world, s, p, units, action.to);
      if ('reason' in result) throw new IllegalActionError(result.reason);
      for (const u of units) delete u.hunting;
      orderMove(world, s, units, action.to);
      break;
    }
    case 'hunt': {
      const ids = new Set(action.unitIds);
      const units = s.units.filter((u) => ids.has(u.id));
      if (units.length !== ids.size || !units.length) throw new IllegalActionError('No such unit');
      const wolf = s.wolves.find((w) => w.id === action.wolfId);
      if (!wolf || !isDark(world.tiles[wolf.tile], s.time, s.sunPhase)) throw new IllegalActionError("Can't see that wolf");
      const result = checkMove(world, s, p, units, wolf.tile);
      if ('reason' in result) throw new IllegalActionError(result.reason === 'No road there' ? "Can't reach that wolf" : result.reason);
      for (const u of units) u.hunting = wolf.id;
      orderMove(world, s, units, wolf.tile);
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
      log(s, `${player.name} fortified a settlement into a ${def.name}`, p);
      break;
    }
    case 'fortifyHex': {
      ensure(checkFortifyHex(world, s, p, action.tile));
      pay(s, p, FORTIFIED_HEX.cost);
      s.forts[action.tile] = p;
      log(s, `${player.name} fortified a hex`, p);
      break;
    }
    case 'upgradeBuilding': {
      const up = checkUpgrade(s, p, action.tile);
      if (!up) throw new IllegalActionError("Can't upgrade that");
      ensure(up.check);
      const from = s.structures[action.tile];
      pay(s, p, buildingDef(up.to).cost);
      s.structures[action.tile] = { kind: 'building', owner: p, building: up.to };
      log(s, `${player.name} upgraded a ${from.kind === 'building' ? buildingDef(from.building).name : ''} to a ${buildingDef(up.to).name}`, p);
      break;
    }
    case 'disband': {
      const value = disbandValue(s, p, action.tile);
      if (!value) throw new IllegalActionError("Can't disband that");
      const target = s.structures[action.tile];
      gain(s, p, value);
      delete s.structures[action.tile];
      // The worker goes home (a villager still walking to a site turns back by itself).
      if (target.kind === 'building' && (target.site ? target.site.arrived : !target.burned)) returnVillager(world, s, p, action.tile);
      // A disbanded settlement's villagers move to the nearest other settlement.
      if (target.kind === 'settlement') for (let i = 0; i < target.villagers; i++) returnVillager(world, s, p, action.tile);
      log(s, `${player.name} disbanded a ${target.kind === 'building' ? buildingDef(target.building).name : 'settlement'}`, p);
      break;
    }
    case 'restore': {
      ensure(checkRestore(world, s, p, action.tile));
      const from = takeVillagers(world, s, p, action.tile, 1)!;
      const b = s.structures[action.tile];
      // Still burned until the villager gets there and rebuilds it.
      if (b.kind === 'building') b.site = { left: ECONOMY.buildSeconds, arrived: false };
      sendWorker(world, s, p, from, action.tile);
      log(s, `${player.name} restored a ${b.kind === 'building' ? buildingDef(b.building).name : 'building'}`, p);
      break;
    }
    case 'disbandUnit': {
      const unit = s.units.find((u) => u.id === action.unitId);
      if (!unit || unit.owner !== p) throw new IllegalActionError('Not your unit');
      gain(s, p, refund(unitDef(unit.type).cost));
      s.units = s.units.filter((u) => u.id !== unit.id);
      for (let i = 0; i < unitDef(unit.type).popCost; i++) returnVillager(world, s, p, unit.tile);
      log(s, `${player.name} disbanded a ${unitDef(unit.type).name}`, p);
      break;
    }
    case 'research': {
      ensure(checkResearch(s, p, action.tech));
      player.researching = action.tech;
      break;
    }
  }
  return s;
};
