// Read-only rule queries: legality checks, income, victory points.
import {
  BUILDINGS,
  ECONOMY,
  FOREST_WOOD,
  RESOURCES,
  SETTLEMENT_DEFENSE,
  TECHS,
  TERRAIN,
  UNITS,
  WALLS,
  type BuildingDef,
  type BuildingId,
  type Resource,
  type Resources,
  type TechDef,
  type TechId,
  type UnitDef,
  type UnitId,
  TIME,
} from '../rules';
import { hexDistances, type World } from './mapgen';
import { duelWinChance } from './combat';
import { findPath } from './movement';
import { villagersCanReach } from './population';
import { ownerOf, type GameState, type IncomeSource, type PlayerId, type Structure, type Unit } from './state';

export const buildingDef = (id: BuildingId): BuildingDef => BUILDINGS[id];
export const unitDef = (id: UnitId): UnitDef => UNITS[id];
export const techDef = (id: TechId): TechDef => TECHS[id];

/** null = allowed. `soft` = would be allowed with more resources/tech/pop (show disabled in UI). */
export type Check = null | { reason: string; soft: boolean };
const hard = (reason: string) => ({ reason, soft: false });
const soft = (reason: string) => ({ reason, soft: true });

// --- Resources -------------------------------------------------------------

export const canAfford = (state: GameState, p: PlayerId, cost: Resources) =>
  RESOURCES.every((r) => state.players[p].resources[r] >= (cost[r] ?? 0));

const affordCheck = (state: GameState, p: PlayerId, cost: Resources): Check =>
  canAfford(state, p, cost) ? null : soft('Not enough resources');

export const hasTech = (state: GameState, p: PlayerId, tech?: string) =>
  !tech || state.players[p].techs.includes(tech as TechId);

export const addResources = (...all: Resources[]): Resources => {
  const out: Resources = {};
  for (const r of all) for (const k of RESOURCES) if (r[k]) out[k] = (out[k] ?? 0) + r[k];
  return out;
};

export const scaleResources = (r: Resources, factor: number): Resources =>
  Object.fromEntries(RESOURCES.filter((k) => r[k]).map((k) => [k, (r[k] ?? 0) * factor])) as Resources;

/** Disband refund: a share of the cost, rounded up per resource. */
export const refund = (cost: Resources): Resources =>
  Object.fromEntries(
    RESOURCES.filter((k) => cost[k]).map((k) => [k, Math.ceil((cost[k] ?? 0) * ECONOMY.disbandRefund)]),
  ) as Resources;

// --- Population ----------------------------------------------------------------

/** Some settlement reachable by road from `tile` must have `need` free villagers. */
const villagerCheck = (world: World, state: GameState, p: PlayerId, tile: number, need: number): Check =>
  villagersCanReach(world, state, p, tile, need)
    ? null
    : soft(need === 1 ? 'No free villager can reach this' : `Needs ${need} free villagers nearby`);

// --- Network / placement -----------------------------------------------------

/** Land that takes roads (plains, desert, forest). */
export const isLand = (world: World, tile: number) => TERRAIN[world.tiles[tile].terrain].transport === 'road';

/**
 * Your network: every road and bridge (they belong to nobody, so either player can extend them),
 * plus your own settlements and buildings.
 */
const extendsNetwork = (s: Structure | undefined, p: PlayerId, kinds: ReadonlyArray<string>) => {
  if (!s || !kinds.includes(s.kind)) return false;
  const owner = ownerOf(s);
  return owner === null || owner === p;
};

export const touchesNetwork = (
  world: World,
  state: GameState,
  p: PlayerId,
  tile: number,
  kinds: ReadonlyArray<string> = ['road', 'bridge', 'settlement', 'building'],
) =>
  world.tiles[tile].neighbors.some((nb) => extendsNetwork(state.structures[nb], p, kinds));

const enemyUnitsOn = (state: GameState, p: PlayerId, tile: number) =>
  state.units.some((u) => u.tile === tile && u.owner !== p);

const isShallows = (world: World, tile: number) => TERRAIN[world.tiles[tile].terrain].transport === 'bridge';

/** Roads on land, bridges on shallows: one tile at a time, connecting like roads. */
export const roadCost = (world: World, tile: number) => (isShallows(world, tile) ? ECONOMY.bridgeCost : ECONOMY.roadCost);

export const checkRoad = (world: World, state: GameState, p: PlayerId, tile: number): Check => {
  const bridge = isShallows(world, tile);
  if (!bridge && !isLand(world, tile)) return hard('Impassable terrain');
  if (state.structures[tile]) return hard('Tile occupied');
  if (enemyUnitsOn(state, p, tile)) return hard('Enemy troops here');
  if (!touchesNetwork(world, state, p, tile)) return hard('Must connect to your roads or buildings');
  if (bridge && !hasTech(state, p, ECONOMY.bridgeRequiresTech)) {
    return soft(`Bridges need ${techDef(ECONOMY.bridgeRequiresTech as TechId).name}`);
  }
  return affordCheck(state, p, roadCost(world, tile));
};

// --- Buildings & settlements --------------------------------------------------------

export const nextToOwnSettlement = (world: World, state: GameState, p: PlayerId, tile: number) =>
  world.tiles[tile].neighbors.some((nb) => {
    const s = state.structures[nb];
    return s?.kind === 'settlement' && s.owner === p;
  });

export const checkBuilding = (
  world: World,
  state: GameState,
  p: PlayerId,
  tile: number,
  building: BuildingId,
): Check => {
  const def = buildingDef(building);
  if (def.upgradeOf) return hard(`Upgrade a ${buildingDef(def.upgradeOf as BuildingId).name} instead`);
  const terrain = world.tiles[tile].terrain;
  if (!TERRAIN[terrain].buildable) return hard('Cannot build here');
  if (def.allowedTerrain && !def.allowedTerrain.includes(terrain)) return hard('Wrong terrain');
  // Buildings can replace a road (they work as roads themselves).
  const here = state.structures[tile];
  if (here && here.kind !== 'road') return hard('Tile occupied');
  if (enemyUnitsOn(state, p, tile)) return hard('Enemy troops here');
  if (!world.tiles[tile].neighbors.some((nb) => state.structures[nb])) return hard('Must be next to a road');
  if (!hasTech(state, p, def.requiresTech)) return soft(`Needs ${techDef(def.requiresTech as TechId).name}`);
  if (def.maxPerSettlement !== undefined) {
    const settlements = Object.values(state.structures).filter((s) => s.kind === 'settlement' && s.owner === p).length;
    if (countBuildings(state, p, building) >= settlements * def.maxPerSettlement) {
      return hard(def.maxPerSettlement === 1 ? 'One per settlement you own' : `${def.maxPerSettlement} per settlement you own`);
    }
  }
  return affordCheck(state, p, def.cost) ?? villagerCheck(world, state, p, tile, 1);
};

export const settlementCost = (state: GameState, p: PlayerId): Resources => {
  const owned = Object.values(state.structures).filter((s) => s.kind === 'settlement' && s.owner === p).length;
  const factor = ECONOMY.settlementCostFactor ** Math.max(0, owned - 1);
  return Object.fromEntries(
    Object.entries(ECONOMY.settlementCost).map(([r, v]) => [r, Math.ceil((v ?? 0) * factor)]),
  ) as Resources;
};

export const checkSettlement = (world: World, state: GameState, p: PlayerId, tile: number): Check => {
  if (!isLand(world, tile)) return hard('Settlements go on land');
  if (state.structures[tile]) return hard('Tile occupied');
  if (enemyUnitsOn(state, p, tile)) return hard('Enemy troops here');
  const near = hexDistances(world.tiles, tile, ECONOMY.minSettlementDistance - 1);
  for (const id of near.keys()) {
    if (state.structures[id]?.kind === 'settlement') return hard('Too close to another settlement');
  }
  // Buildings act as roads, so a settlement may also go next to one.
  if (!touchesNetwork(world, state, p, tile)) return hard('Must connect to your roads');
  return affordCheck(state, p, settlementCost(state, p)) ?? villagerCheck(world, state, p, tile, ECONOMY.settlementPop);
};

export const checkTrain = (state: GameState, p: PlayerId, tile: number, unit: UnitId): Check => {
  const s = state.structures[tile];
  if (s?.kind !== 'settlement' || s.owner !== p) return hard('Train at your settlements');
  const def = unitDef(unit);
  if (!hasTech(state, p, def.requiresTech)) return soft(`Needs ${techDef(def.requiresTech as TechId).name}`);
  if (def.requiresBuilding && !ownsBuilding(state, p, def.requiresBuilding as BuildingId)) {
    return soft(`Needs a ${buildingDef(def.requiresBuilding as BuildingId).name}`);
  }
  if (s.villagers < def.popCost) return soft('No free villagers here');
  return affordCheck(state, p, def.cost);
};

/** The upgrade available for a building type, if any (e.g. farm → granary). */
export const upgradeFor = (building: BuildingId): BuildingId | null =>
  (Object.keys(BUILDINGS) as BuildingId[]).find((b) => buildingDef(b).upgradeOf === building) ?? null;

/** Everything paid into a building, including what it was upgraded from. */
export const buildingTotalCost = (building: BuildingId): Resources => {
  const def = buildingDef(building);
  return def.upgradeOf ? addResources(def.cost, buildingTotalCost(def.upgradeOf as BuildingId)) : def.cost;
};

/** Can player `p` upgrade the building on `tile`? Returns the target and the check (null = allowed). */
export const checkUpgrade = (state: GameState, p: PlayerId, tile: number): { to: BuildingId; check: Check } | null => {
  const s = state.structures[tile];
  if (s?.kind !== 'building' || s.owner !== p) return null;
  const to = upgradeFor(s.building);
  if (!to) return null;
  if (s.burned) return { to, check: hard('Restore it first') };
  if (s.site) return { to, check: soft('Still being built') };
  const def = buildingDef(to);
  const check = hasTech(state, p, def.requiresTech) ? affordCheck(state, p, def.cost) : soft(`Needs ${techDef(def.requiresTech as TechId).name}`);
  return { to, check };
};

/** What disbanding the structure on `tile` refunds; null if it can't be disbanded. */
export const disbandValue = (state: GameState, p: PlayerId, tile: number): Resources | null => {
  const s = state.structures[tile];
  if (!s || ownerOf(s) !== p) return null;
  if (s.kind === 'building') return refund(buildingTotalCost(s.building));
  if (s.kind === 'settlement' && !s.capital) return refund(s.paid);
  return null;
};

/** Restore your burned building: one villager from the nearest settlement by road moves back in. */
export const checkRestore = (world: World, state: GameState, p: PlayerId, tile: number): Check => {
  const s = state.structures[tile];
  if (s?.kind !== 'building' || s.owner !== p || !s.burned) return hard('Nothing to restore');
  if (s.site) return hard('Already being restored');
  if (enemyUnitsOn(state, p, tile)) return hard('Enemy troops here');
  return villagerCheck(world, state, p, tile, 1);
};

export const checkResearch = (state: GameState, p: PlayerId, tech: TechId): Check => {
  const player = state.players[p];
  if (player.techs.includes(tech)) return hard('Already known');
  const missing = techDef(tech).requires.filter((r) => !player.techs.includes(r as TechId));
  if (missing.length) return soft(`Needs ${missing.map((r) => techDef(r as TechId).name).join(', ')}`);
  return null;
};

export const countBuildings = (state: GameState, p: PlayerId, building: BuildingId) =>
  Object.values(state.structures).filter((s) => s.kind === 'building' && s.owner === p && s.building === building).length;

const ownsBuilding = (state: GameState, p: PlayerId, building: BuildingId) =>
  Object.values(state.structures).some((s) => s.kind === 'building' && s.owner === p && s.building === building && !s.burned && !s.site);

// --- Fortifications ------------------------------------------------------------

/** Build a wooden wall on `tile`: land with (or next to) a road, bridge, or your settlement, building or wall. */
export const checkWall = (world: World, state: GameState, p: PlayerId, tile: number): Check => {
  const here = state.structures[tile];
  if (state.walls[tile]) return hard('Already walled');
  if (here?.kind === 'bridge' || (!here && !isLand(world, tile))) return hard('Walls go on land');
  if (here && ownerOf(here) !== null && ownerOf(here) !== p) return hard("That's the enemy's");
  if (enemyUnitsOn(state, p, tile)) return hard('Enemy troops here');
  const linked = (t: number) => {
    const st = state.structures[t];
    return (!!st && (ownerOf(st) === null || ownerOf(st) === p)) || state.walls[t]?.owner === p;
  };
  if (!linked(tile) && !world.tiles[tile].neighbors.some(linked)) return hard('Must be next to your roads or buildings');
  if (!hasTech(state, p, WALLS.wood.requiresTech)) return soft(`Needs ${techDef(WALLS.wood.requiresTech as TechId).name}`);
  return affordCheck(state, p, WALLS.wood.cost);
};

/** Upgrade your wooden wall on `tile` to stone. null = there's no wall of yours to upgrade. */
export const checkWallUpgrade = (state: GameState, p: PlayerId, tile: number): Check | undefined => {
  const wall = state.walls[tile];
  if (wall?.owner !== p || wall.material !== 'wood') return undefined;
  if (!hasTech(state, p, WALLS.stone.requiresTech)) return soft(`Needs ${techDef(WALLS.stone.requiresTech as TechId).name}`);
  return affordCheck(state, p, WALLS.stone.cost);
};

/** Is there a wall on `tile` that blocks player `p` (anyone else's)? */
export const enemyWall = (state: GameState, p: PlayerId, tile: number) => {
  const wall = state.walls[tile];
  return !!wall && wall.owner !== p;
};

/** The defenses helping `defender` on `tile`: their settlement there, plus their wall. */
export const fortificationAt = (state: GameState, tile: number, defender: PlayerId | null) => {
  if (defender === null) return { defense: 0, name: null };
  const s = state.structures[tile];
  const town = s?.kind === 'settlement' && s.owner === defender;
  const wall = state.walls[tile]?.owner === defender ? WALLS[state.walls[tile].material] : null;
  const defense = (town ? SETTLEMENT_DEFENSE : 0) + (wall?.defense ?? 0);
  const name = [town ? (s.capital ? 'Capital' : 'Settlement') : null, wall?.name ?? null].filter(Boolean).join(' + ') || null;
  return { defense, name };
};

// --- Movement ----------------------------------------------------------------

/**
 * Units travel on any structure (roads, bridges, settlements, buildings, even on mountains), walls, and open
 * land (plains, desert, forest). Never onto bare mountains, ice or water. (Enemy walls block: see `enemyWall`.)
 */
export const isTraversable = (world: World, state: GameState, tile: number) =>
  !!state.structures[tile] || !!state.walls[tile] || isLand(world, tile);

/** A settlement: slow to step into or out of. */
const isSettlement = (state: GameState, tile: number) => state.structures[tile]?.kind === 'settlement';

/** Full-speed tiles: roads, bridges and buildings. Settlements are "off-road" stops. */
const isRoadLike = (state: GameState, tile: number) => {
  const kind = state.structures[tile]?.kind;
  return kind === 'road' || kind === 'bridge' || kind === 'building';
};

/** A step that starts or ends off road is slower (TIME.offRoadFactor). */
export const isOffRoadStep = (state: GameState, from: number, to: number) => !isRoadLike(state, from) || !isRoadLike(state, to);

/** How much slower than road speed a step is: ×2 into/out of a settlement or fort, ×1.5 over open land, else ×1. */
export const stepFactor = (state: GameState, from: number, to: number) => {
  if (isSettlement(state, from) || isSettlement(state, to)) return TIME.offRoadFactor;
  if (!isRoadLike(state, from) || !isRoadLike(state, to)) return TIME.openLandFactor;
  return 1;
};

export type MoveKind = 'move' | 'attack';

/** Rival troops or a rival settlement on the tile: moving there means a fight or a capture. */
export const isHostileTile = (state: GameState, p: PlayerId, tile: number) => {
  const s = state.structures[tile];
  return enemyUnitsOn(state, p, tile) || (s?.kind === 'settlement' && s.owner !== p) || enemyWall(state, p, tile);
};

/** Can these units (all yours, all on one tile) head for `to` together? Returns the path if so. */
export const checkMove = (
  world: World,
  state: GameState,
  p: PlayerId,
  units: Unit[],
  to: number,
): NonNullable<Check> | { ok: MoveKind; path: number[] } => {
  if (!units.length) return hard('No units');
  if (units.some((u) => u.owner !== p)) return hard('Not your unit');
  if (units.some((u) => u.tile !== units[0].tile)) return hard('Units must share a tile to move together');
  const path = findPath(world, state, units[0].tile, to, p);
  if (!path) return hard('No road there');
  return { ok: isHostileTile(state, p, to) ? 'attack' : 'move', path };
};

export interface Reach {
  kind: MoveKind;
  /** Tiles to step through, ending at the target. */
  path: number[];
}

/** Every tile these units can travel to (or attack) along roads, with the path to get there. */
export const reachableTiles = (world: World, state: GameState, units: Unit[]): Map<number, Reach> => {
  const out = new Map<number, Reach>();
  if (!units.length) return out;
  const p = units[0].owner;
  const start = units[0].tile;
  const prev = new Map<number, number>([[start, -1]]);
  const queue = [start];
  for (let qi = 0; qi < queue.length; qi++) {
    const t = queue[qi];
    for (const nb of world.tiles[t].neighbors) {
      if (prev.has(nb) || !isTraversable(world, state, nb)) continue;
      prev.set(nb, t);
      const path: number[] = [];
      for (let x = nb; x !== start; x = prev.get(x)!) path.unshift(x);
      const hostile = isHostileTile(state, p, nb);
      out.set(nb, { kind: hostile ? 'attack' : 'move', path });
      if (!hostile) queue.push(nb);
    }
  }
  return out;
};

// --- Combat ------------------------------------------------------------------

export const unitPower = (u: Unit) => unitDef(u.type).power;

/** Who would fight if `attacker` moved into `tile`: the enemy units there, and the walls helping them. */
export const battleSetup = (state: GameState, attacker: PlayerId, tile: number) => {
  const defenders = state.units.filter((u) => u.tile === tile && u.owner !== attacker);
  const s = state.structures[tile];
  const defenderId: PlayerId | null = defenders[0]?.owner ?? (s?.kind === 'settlement' ? s.owner : null);
  return { defenders, defenderId, fort: fortificationAt(state, tile, defenderId) };
};

/** Win chance for these units attacking `tile` (one-on-one duels, see combat.ts). */
export const attackChance = (state: GameState, units: Unit[], tile: number) => {
  const { defenders, fort } = battleSetup(state, units[0].owner, tile);
  if (!defenders.length) return 1;
  return duelWinChance(units.map(unitPower), defenders.map(unitPower), fort.defense);
};

// --- Economy -----------------------------------------------------------------

export const emptyResources = (): Record<Resource, number> =>
  Object.fromEntries(RESOURCES.map((r) => [r, 0])) as Record<Resource, number>;

/** Output of one building on one tile (before player-wide modifiers). */
/** Wood a forest hex holds in all (FOREST_WOOD.min–max, fixed per hex). */
export const forestWood = (tile: number) => {
  const h = Math.imul(tile + 1, 2654435761) >>> 0;
  return FOREST_WOOD.min + (h % (FOREST_WOOD.max - FOREST_WOOD.min + 1));
};

/** A forest whose wood is all cut: stumps. */
export const isFelled = (world: World, state: GameState, tile: number) =>
  world.tiles[tile].terrain === 'forest' && (state.woodCut[tile] ?? 0) >= forestWood(tile);

/** Per-minute output of `building` on `tile`; with `state`, a felled forest gives no wood. */
export const buildingOutput = (world: World, tile: number, building: BuildingId, state?: GameState): Record<Resource, number> => {
  const def = buildingDef(building);
  const mult = def.terrainMultiplier?.[world.tiles[tile].terrain] ?? 1;
  const out = emptyResources();
  for (const r of RESOURCES) out[r] = (def.produces[r] ?? 0) * mult;
  if (state && isFelled(world, state, tile)) out.wood = 0;
  return out;
};

/** Per-turn income, itemized by where it comes from. */
export const incomeSources = (world: World, state: GameState, p: PlayerId) => {
  const sources = new Map<string, IncomeSource>();
  const add = (label: string, out: Resources, count = 1) => {
    const src = sources.get(label) ?? { label, count: 0, output: emptyResources() };
    src.count += count;
    for (const r of RESOURCES) src.output[r] += out[r] ?? 0;
    sources.set(label, src);
  };
  const best = emptyResources();
  const bestFrom: Partial<Record<Resource, string>> = {};
  for (const [tileKey, s] of Object.entries(state.structures)) {
    if (ownerOf(s) !== p) continue;
    if (s.kind === 'settlement') {
      // Settlements make no resources, only villagers.
    } else if (s.kind === 'building' && !s.burned && !s.site) {
      const def = buildingDef(s.building);
      add(def.name, buildingOutput(world, Number(tileKey), s.building, state));
      for (const r of RESOURCES) {
        const m = def.modifiers?.[r] ?? 0;
        if (m > best[r]) [best[r], bestFrom[r]] = [m, def.name];
      }
    }
  }
  const base = emptyResources();
  for (const src of sources.values()) for (const r of RESOURCES) base[r] += src.output[r];
  for (const r of RESOURCES) {
    if (best[r] > 0) add(`${bestFrom[r]} +${Math.round(best[r] * 100)}%`, { [r]: base[r] * best[r] }, 0);
  }

  const total = emptyResources();
  for (const src of sources.values()) for (const r of RESOURCES) total[r] += src.output[r];
  return { sources: [...sources.values()], total };
};

export const income = (world: World, state: GameState, p: PlayerId) => incomeSources(world, state, p).total;
