// Greedy real-time AI: every TIME.aiInterval seconds, take a few of the best-scoring affordable actions and give
// idle troops orders (raid, defend, guard buildings from wolves at night).
import { BUILDINGS, ECONOMY, WALLS, RESOURCES, TECHS, TIME, UNITS, type BuildingId, type Resource, type Resources, type TechId, type UnitId } from '../rules';
import { applyAction, type Action } from './actions';
import {
  attackChance,
  buildingDef,
  buildingOutput,
  checkBuilding,
  checkWall,
  isFelled,
  checkWallUpgrade,
  checkResearch,
  checkRestore,
  checkRoad,
  checkSettlement,
  checkTrain,
  checkUpgrade,
  hasTech,
  income,
  isLand,
  reachableTiles,
  settlementCost,
  techDef,
  unitDef,
  unitPower,
} from './logic';
import { hexDistances, walkDistances, type World } from './mapgen';
import { checkVillager, foodCap, housing, popCap, settlementsOf, totalPop } from './population';
import { isDark } from './sun';
import { ownerOf, type GameState, type PlayerId, type Structure, type Unit } from './state';

/** Ours, or a shared road/bridge. */
const usable = (st: Structure | undefined, p: PlayerId) => !!st && (ownerOf(st) === null || ownerOf(st) === p);

const VALUE: Record<Resource, number> = { food: 1.2, wood: 1, ore: 1.1 };
const worth = (r: Resources) => RESOURCES.reduce((sum, k) => sum + (r[k] ?? 0) * VALUE[k], 0);
/** Like `worth`, but a resource we're already hoarding counts for less. */
/** settlementCost, cached per state object (it's asked for every candidate building). */
const costCache = new WeakMap<GameState, Resources[]>();
const nextSettlementCost = (s: GameState, p: PlayerId) => {
  const cached = costCache.get(s) ?? [];
  cached[p] ??= settlementCost(s, p);
  costCache.set(s, cached);
  return cached[p];
};

const needWorth = (s: GameState, p: PlayerId, r: Resources) => {
  // What the next settlement still needs counts triple: the AI saves up toward expanding.
  const next = nextSettlementCost(s, p);
  return RESOURCES.reduce((sum, k) => {
    const short = (next[k] ?? 0) > s.players[p].resources[k] ? 3 : 1;
    return sum + ((r[k] ?? 0) * VALUE[k] * 25 * short) / (25 + Math.max(0, s.players[p].resources[k]));
  }, 0);
};

const MAX_ACTIONS = 3;
/** Roads are only considered on some AI calls (about 2 a minute), so cheap roads don't get spammed. */
const ROAD_EVERY_N_CALLS = 4;
const ATTACK_THRESHOLD = 0.55;
const MIN_EXITS = 2;
const OPEN_LAND_CAP = 60;

/** Empty tiles connected to anything we own. */
const frontier = (world: World, s: GameState, p: PlayerId) => {
  const out = new Set<number>();
  for (const [key, st] of Object.entries(s.structures)) {
    if (!usable(st, p)) continue;
    const tile = Number(key);
    for (const nb of world.tiles[tile].neighbors) if (!s.structures[nb]) out.add(nb);
  }
  return [...out];
};

const settlementTiles = (s: GameState, p?: PlayerId) =>
  Object.entries(s.structures)
    .filter(([, st]) => st.kind === 'settlement' && (p === undefined || st.owner === p))
    .map(([k]) => Number(k));

/** Best output any known building could get on this tile. */
const tilePotential = (world: World, s: GameState, p: PlayerId, tile: number) =>
  (Object.keys(BUILDINGS) as BuildingId[])
    .filter((b) => !buildingDef(b).upgradeOf && (!buildingDef(b).requiresTech || s.players[p].techs.includes(buildingDef(b).requiresTech as TechId)))
    .reduce((best, b) => Math.max(best, worth(buildingOutput(world, tile, b, s))), 0);

/** Free villagers across all of a player's settlements. */
const freeVillagers = (s: GameState, p: PlayerId) => settlementsOf(s, p).reduce((n, [, t]) => n + t.villagers, 0);

/** The old "turn" clock, in production beats, for pacing decisions. */
const beatsNow = (s: GameState) => s.time / TIME.beat;
/** Game length in beats (a no-limit game is paced like a 10-day one). */
const beatsTotal = (s: GameState) => ((s.maxDays ?? 10) * TIME.dayLength) / TIME.beat;

/** A building that would start a resource we earn nothing of yet is worth a lot more. */
const firstOfItsKind = (out: Record<Resource, number>, inc: Record<Resource, number>) =>
  RESOURCES.reduce((bonus, r) => bonus + (out[r] > 0 && inc[r] <= 0 ? 6 : 0), 0);

const scoreBuilding = (
  world: World,
  s: GameState,
  p: PlayerId,
  tile: number,
  b: BuildingId,
  inc = income(world, s, p),
  free = freeVillagers(s, p),
) => {
  const def = buildingDef(b);
  const out = buildingOutput(world, tile, b, s);
  let score = needWorth(s, p, out) * 2.5 + firstOfItsKind(out, inc);
  // Every building employs someone; food grows population only while it's food (not housing) that limits it.
  const foodRoom = housing(s, p) - foodCap(world, s, p);
  const netPeople = Math.min(out.food / ECONOMY.foodPerPop, Math.max(0, foodRoom)) - 1;
  score += netPeople * (free <= 2 ? 3 : 1);
  // Don't keep stacking a resource we already hoard.
  for (const r of RESOURCES) score += (def.modifiers?.[r] ?? 0) * inc[r] * VALUE[r] * 2;
  const owned = Object.values(s.structures).filter((st) => st.kind === 'building' && st.owner === p && st.building === b).length;
  if (b === 'stables') score += owned === 0 && beatsNow(s) > 8 && hasTech(s, p, 'horsebackRiding') ? 4 : -10;
  score += (def.researchBonus ?? 0) * 12;
  if (def.modifiers) score -= owned * 3; // diminishing returns on global buffs
  return score - worth(def.cost) * 0.15;
};

const bestTrainable = (s: GameState, p: PlayerId, tile: number): UnitId | null =>
  (Object.keys(UNITS) as UnitId[])
    .filter((u) => !checkTrain(s, p, tile, u))
    .sort((a, b) => unitDef(b).power - unitDef(a).power)[0] ?? null;

const chooseResearch = (s: GameState, p: PlayerId, needBridges: boolean): TechId | null => {
  const open = (Object.keys(TECHS) as TechId[]).filter((t) => !checkResearch(s, p, t));
  if (needBridges) {
    const toward = open.find((t) => t === ECONOMY.bridgeRequiresTech || techDef(ECONOMY.bridgeRequiresTech as TechId).requires.includes(t));
    if (toward) return toward;
  }
  const cost = (t: TechId) => techDef(t).time / 30;
  return open.sort((a, b) => cost(a) - cost(b))[0] ?? null;
};

const pickEconomyAction = (
  world: World,
  s: GameState,
  p: PlayerId,
  roadsAllowed: boolean,
  enemyDist: number[],
) => {
  const candidates: { action: Action; score: number }[] = [];
  const front = frontier(world, s, p);
  const settlements = settlementTiles(s);
  const inc = income(world, s, p);
  const foodLimited = totalPop(s, p) >= foodCap(world, s, p) - 1;
  // Hex distance from any settlement (only near ones matter).
  const townDist = new Map<number, number>();
  for (const st of settlements) {
    for (const [t, d] of hexDistances(world.tiles, st, ECONOMY.minSettlementDistance)) townDist.set(t, Math.min(d, townDist.get(t) ?? Infinity));
  }
  const lateGame = beatsNow(s) > beatsTotal(s) * 0.3;
  const myNetDist = Math.min(
    ...Object.entries(s.structures)
      .filter(([, st]) => usable(st, p) && st.kind !== 'building')
      .map(([k]) => (enemyDist[Number(k)] >= 0 ? enemyDist[Number(k)] : Infinity)),
  );

  // Never wall ourselves in: a building may not cut us off from open land,
  // and late game we keep the way toward the enemy clear.
  const roadable = (tile: number) => isLand(world, tile);
  const exits = front.filter(roadable).length;
  const openNow = openLand(world, s, front, -1);

  // A settlement site is within reach (blocked only by pop/resources): keep enough free people for it.
  const siteChecks = front.map((t) => checkSettlement(world, s, p, t));
  const siteWaiting = siteChecks.some((c) => c?.soft);
  const siteInReach = siteChecks.some((c) => !c || c.soft);
  const free = freeVillagers(s, p);
  const ownBuildings = Object.values(s.structures).filter((st) => st.kind === 'building' && st.owner === p).length;
  // Another worker would leave too little room under housing for settlers.
  const houseTight = totalPop(s, p) - free + 1 + ECONOMY.settlementPop > housing(s, p);
  const ownSettlementNear = (tile: number) =>
    world.tiles[tile].neighbors.filter((nb) => s.structures[nb]?.kind === 'settlement' && s.structures[nb].owner === p);

  // Roads next to our settlements are building slots too (a building works as a road).
  const roadSlots = settlementTiles(s, p)
    .flatMap((t) => world.tiles[t].neighbors)
    .filter((nb) => s.structures[nb]?.kind === 'road');

  for (const tile of [...front, ...new Set(roadSlots)]) {
    // Only worked out when some building could actually go here (it's a flood fill).
    let blocks: boolean | null = null;
    const blocksExit = () =>
      (blocks ??=
        roadable(tile) &&
        ((lateGame && enemyDist[tile] >= 0 && enemyDist[tile] < myNetDist) || openLand(world, s, front, tile) < openNow - 3));
    for (const b of Object.keys(BUILDINGS) as BuildingId[]) {
      if (!checkBuilding(world, s, p, tile, b) && !blocksExit()) {
        let score = scoreBuilding(world, s, p, tile, b, inc, free);
        const out = buildingOutput(world, tile, b, s);
        // Starting a resource we earn none of (ore, usually) is never put off: settling needs all three.
        const essential = firstOfItsKind(out, inc) > 0;
        // Farms are exempt from saving up for a settlement only while food actually limits growth.
        const feeds = out.food > 0 && foodLimited;
        const saving = !essential && free - 1 < ECONOMY.settlementPop;
        if (saving && siteWaiting && !feeds) score -= 8;
        // Plenty of buildings already: hold villagers back for a new settlement.
        if (saving && siteInReach && ownBuildings >= 4 * settlementTiles(s, p).length) score -= 6;
        // Housing nearly full: a new settlement is the only way to grow, so keep villagers (and room) for one.
        if (saving && houseTight) score -= 8;
        // Ore pays for roads and settlements: get some coming in before the capital fills up.
        if (inc.ore <= 0 && ownBuildings >= 3 && !(out.ore > 0)) score -= 10;
        candidates.push({ action: { type: 'buildBuilding', tile, building: b }, score });
      }
    }
    if (!checkSettlement(world, s, p, tile)) {
      const around = world.tiles[tile].neighbors.reduce((sum, nb) => sum + tilePotential(world, s, p, nb), 0);
      candidates.push({ action: { type: 'foundSettlement', tile }, score: 12 + around * 0.5 });
    }
    if (roadsAllowed && !roadable(tile) && !checkRoad(world, s, p, tile)) {
      // A bridge tile is worth it if it heads across the shallows toward open land.
      const hops = shallowsToOpenLand(world, s, p, tile);
      if (hops !== null) {
        const score = (exits <= MIN_EXITS ? 6 : 1) - hops * 0.7 - worth(ECONOMY.bridgeCost) * 0.1;
        candidates.push({ action: { type: 'buildRoad', tile }, score });
      }
    }
    if (roadsAllowed && roadable(tile) && !checkRoad(world, s, p, tile)) {
      // Roads are for reaching settlement sites (and the enemy), not for their own sake.
      let score = -0.5 - worth(ECONOMY.roadCost) * 0.2;
      const nearest = townDist.get(tile) ?? Infinity;
      // Only push outward when there's no settlement site in reach already.
      if (!siteInReach) {
        if (nearest >= ECONOMY.minSettlementDistance) score += 3;
        else if (nearest === ECONOMY.minSettlementDistance - 1) score += 1.5;
      }
      if (exits <= MIN_EXITS) score += 2;
      // Each tile next to a settlement is a building slot; one road out is enough.
      const towns = ownSettlementNear(tile);
      if (towns.some((t) => world.tiles[t].neighbors.some((nb) => s.structures[nb]?.kind === 'road'))) score -= 2;
      if (lateGame && enemyDist[tile] >= 0 && enemyDist[tile] < myNetDist) score += 4;
      candidates.push({ action: { type: 'buildRoad', tile }, score });
    }
  }

  // Ring settlements that are threatened by troops or wolves (or the capital, once the game is under way) with walls
  // on the hexes around them, then upgrade those walls to stone.
  for (const town of settlementTiles(s, p)) {
    const near = hexDistances(world.tiles, town, 5);
    const threat = s.units.filter((u) => u.owner !== p && near.has(u.tile)).length + s.wolves.filter((w) => near.has(w.tile)).length * 0.5;
    const st = s.structures[town];
    const capital = st?.kind === 'settlement' && st.capital;
    const want = threat * 3 + (capital && lateGame ? 3 : 0);
    for (const tile of world.tiles[town].neighbors) {
      if (!checkWall(world, s, p, tile)) {
        const score = want - 1 - worth(WALLS.wood.cost) * 0.1;
        if (score > 0) candidates.push({ action: { type: 'buildWall', tile }, score });
      } else if (checkWallUpgrade(s, p, tile) === null) {
        const score = want - 2 - worth(WALLS.stone.cost) * 0.1;
        if (score > 0) candidates.push({ action: { type: 'upgradeWall', tile }, score });
      }
    }
  }

  // A lumber camp on stumps makes nothing: give it up to free its villager.
  for (const [key, st] of Object.entries(s.structures)) {
    if (st.kind === 'building' && st.owner === p && !st.site && st.building === 'lumberCamp' && isFelled(world, s, Number(key))) {
      candidates.push({ action: { type: 'disband', tile: Number(key) }, score: 5 });
    }
  }

  // Burned buildings: a villager brings them back.
  for (const [key, st] of Object.entries(s.structures)) {
    if (st.kind === 'building' && st.owner === p && st.burned && !checkRestore(world, s, p, Number(key))) {
      candidates.push({ action: { type: 'restore', tile: Number(key) }, score: 4 + worth(buildingOutput(world, Number(key), st.building, s)) * 2 });
    }
  }

  // Upgrades: more output from the same tile and the same people.
  for (const [key, st] of Object.entries(s.structures)) {
    if (st.kind !== 'building' || st.owner !== p) continue;
    const tile = Number(key);
    const up = checkUpgrade(s, p, tile);
    if (!up || up.check) continue;
    const gain = worth(buildingOutput(world, tile, up.to, s)) - worth(buildingOutput(world, tile, st.building, s));
    if (gain > 0) candidates.push({ action: { type: 'upgradeBuilding', tile }, score: 3 + gain * 2 - worth(buildingDef(up.to).cost) * 0.15 });
  }

  const myUnits = s.units.filter((u) => u.owner === p).length;
  const enemyUnits = s.units.length - myUnits;
  // Troops fight the other player and guard against wolves at night.
  const desiredArmy = Math.min(enemyUnits + 2, Math.floor(beatsNow(s) / 5) + 1) + Math.min(2, s.wolves.length);
  // No wood coming in: wood is the bottleneck for everything, so don't spend on troops yet.
  if (myUnits < desiredArmy && (inc.wood > 0 || enemyUnits > myUnits)) {
    for (const tile of settlementTiles(s, p)) {
      const unit = bestTrainable(s, p, tile);
      if (!unit) continue;
      const starvesSettling = siteWaiting && free - unitDef(unit).popCost < ECONOMY.settlementPop && enemyUnits <= myUnits;
      candidates.push({ action: { type: 'train', tile, unit }, score: 5 + (enemyUnits > myUnits ? 4 : 0) - (starvesSettling ? 6 : 0) });
    }
  }

  // Villagers don't grow by themselves: buy one when we're short of free hands (most of all with none, or while
  // saving up settlers for a new settlement), at whichever of our settlements can take one.
  // Only as many as food income feeds, unless the stores could carry them for a good while.
  const affordToFeed = totalPop(s, p) < foodCap(world, s, p) || s.players[p].resources.food > 60;
  const recruitAt = settlementTiles(s, p).find((t) => !checkVillager(world, s, p, t));
  if (recruitAt !== undefined && affordToFeed) {
    const score = free === 0 ? 9 : siteInReach && free < ECONOMY.settlementPop ? 7 : free < 2 ? 4 : 1;
    candidates.push({ action: { type: 'newVillager', tile: recruitAt }, score });
  }

  // Boxed in by water: don't spend what the next bridge tile needs on anything else.
  const boxedIn = exits === 0 && hasTech(s, p, ECONOMY.bridgeRequiresTech) && front.some((t) => !roadable(t) && !checkRoad(world, s, p, t)?.soft);
  const affordable = boxedIn
    ? candidates.filter((c) => c.action.type === 'buildRoad' || keepsMoney(s, p, c.action, ECONOMY.bridgeCost))
    : candidates;
  return affordable.sort((a, b) => b.score - a.score)[0];
};

/** How many free walkable tiles we can still reach from our frontier (capped), with `blocked` removed. */
const openLand = (world: World, s: GameState, front: number[], blocked: number) => {
  const walkableFree = (t: number) => t !== blocked && !s.structures[t] && isLand(world, t);
  const seen = new Set(front.filter(walkableFree));
  const queue = [...seen];
  for (let qi = 0; qi < queue.length && seen.size < OPEN_LAND_CAP; qi++) {
    for (const nb of world.tiles[queue[qi]].neighbors) {
      if (!seen.has(nb) && walkableFree(nb)) {
        seen.add(nb);
        queue.push(nb);
      }
    }
  }
  return Math.min(seen.size, OPEN_LAND_CAP);
};

const actionCost = (s: GameState, p: PlayerId, action: Action): Resources => {
  if (action.type === 'buildBuilding') return buildingDef(action.building).cost;
  if (action.type === 'foundSettlement') return settlementCost(s, p);
  if (action.type === 'train') return unitDef(action.unit).cost;
  if (action.type === 'newVillager') return ECONOMY.villagerCost;
  if (action.type === 'buildWall') return WALLS.wood.cost;
  if (action.type === 'upgradeWall') return WALLS.stone.cost;
  if (action.type === 'upgradeBuilding') {
    const st = s.structures[action.tile];
    const to = st?.kind === 'building' ? checkUpgrade(s, p, action.tile)?.to : null;
    return to ? buildingDef(to).cost : {};
  }
  return {};
};

/**
 * Bridge hops from a shallows tile to empty land we don't already border (BFS across shallows).
 * null if there's none within reach.
 */
const shallowsToOpenLand = (world: World, s: GameState, p: PlayerId, from: number, maxHops = 8): number | null => {
  const ours = (t: number) => world.tiles[t].neighbors.some((nb) => usable(s.structures[nb], p));
  const dist = new Map([[from, 0]]);
  const queue = [from];
  for (let qi = 0; qi < queue.length; qi++) {
    const cur = queue[qi];
    const d = dist.get(cur)!;
    for (const nb of world.tiles[cur].neighbors) {
      if (dist.has(nb)) continue;
      if (isLand(world, nb) && !s.structures[nb] && !ours(nb)) return d;
      if (world.tiles[nb].terrain === 'shallows' && !s.structures[nb] && d < maxHops) {
        dist.set(nb, d + 1);
        queue.push(nb);
      }
    }
  }
  return null;
};

const keepsMoney = (s: GameState, p: PlayerId, action: Action, reserve: Resources) => {
  const cost = actionCost(s, p, action);
  return RESOURCES.every((r) => s.players[p].resources[r] - (cost[r] ?? 0) >= (reserve[r] ?? 0));
};

const tryApply = (world: World, s: GameState, p: PlayerId, action: Action) => {
  try {
    return applyAction(world, s, p, action);
  } catch {
    return null;
  }
};

/** A visible wolf worth chasing with this stack, if any. */
const huntTarget = (world: World, s: GameState, p: PlayerId, stack: Unit[]): number | null => {
  const fast = stack.every((u) => u.type === 'horseman');
  const here = hexDistances(world.tiles, stack[0].tile, fast ? 6 : 2);
  const ours = (t: number) =>
    world.tiles[t].neighbors.concat(t).some((n) => {
      const st = s.structures[n];
      return st?.kind === 'building' && st.owner === p;
    });
  const wolf = s.wolves
    .filter((w) => here.has(w.tile) && isDark(world.tiles[w.tile], s.time, s.sunPhase))
    .filter((w) => !fast || ours(w.tile) || here.get(w.tile)! <= 2)
    .sort((a, b) => here.get(a.tile)! - here.get(b.tile)!)[0];
  return wolf ? wolf.id : null;
};

const send = (world: World, s: GameState, p: PlayerId, units: Unit[], to: number) =>
  tryApply(world, s, p, { type: 'move', unitIds: units.map((u) => u.id), to });

/** Buildings worth guarding from wolves: ours, standing, scored by how many of our buildings are around. */
const guardPosts = (world: World, s: GameState, p: PlayerId) =>
  Object.entries(s.structures)
    .filter(([, st]) => st.kind === 'building' && st.owner === p && !st.burned)
    .map(([k]) => Number(k))
    .filter((t) => isDark(world.tiles[t], s.time, s.sunPhase))
    .map((t) => ({
      tile: t,
      value: 1 + world.tiles[t].neighbors.filter((n) => { const x = s.structures[n]; return x?.kind === 'building' && x.owner === p; }).length,
    }))
    .sort((a, b) => b.value - a.value);

/**
 * Orders for idle troops (and urgent ones for anyone): rush to a building a wolf is after; raid or attack when the
 * odds are good; keep the strongest unit in the capital and threatened settlements; at night stand guard on the
 * busiest buildings.
 */
const moveUnits = (world: World, state: GameState, p: PlayerId): GameState => {
  let s = state;
  const mine = () => s.units.filter((u) => u.owner === p);
  const busy = new Set<number>();

  // Wolves heading for our buildings: the nearest idle stack goes there.
  for (const wolf of s.wolves) {
    const t = wolf.target;
    const st = t === null ? undefined : s.structures[t];
    if (t === null || st?.kind !== 'building' || st.owner !== p || s.units.some((u) => u.tile === t && u.owner === p)) continue;
    if (s.units.some((u) => u.owner === p && u.path.at(-1) === t)) continue;
    const helper = mine()
      .filter((u) => !busy.has(u.id))
      .map((u) => ({ u, reach: reachableTiles(world, s, [u]).get(t) }))
      .filter((x) => x.reach && x.reach.kind === 'move')
      .sort((a, b) => a.reach!.path.length - b.reach!.path.length)[0];
    if (!helper) continue;
    busy.add(helper.u.id);
    s = send(world, s, p, [helper.u], t) ?? s;
  }

  const threatened = (tile: number) => {
    const near = hexDistances(world.tiles, tile, 4);
    return s.units.some((u) => u.owner !== p && near.has(u.tile));
  };
  const garrisoned = new Set<number>();
  const guarded = new Set(mine().map((u) => u.path.at(-1) ?? u.tile));
  const posts = guardPosts(world, s, p).filter((g) => !guarded.has(g.tile));

  const idleTiles = [...new Set(mine().filter((u) => !u.path.length && !busy.has(u.id)).map((u) => u.tile))];
  for (const tile of idleTiles) {
    let stack = mine()
      .filter((u) => u.tile === tile && !u.path.length && !busy.has(u.id))
      .sort((a, b) => unitPower(b) - unitPower(a));
    if (!stack.length) continue;
    const st = s.structures[tile];
    if (st?.kind === 'settlement' && st.owner === p && !garrisoned.has(tile) && (st.capital || threatened(tile))) {
      garrisoned.add(tile);
      stack = stack.slice(1);
      if (!stack.length) continue;
    }
    // Hunt: horsemen chase visible wolves near our buildings; anyone chases a wolf right next to them.
    const prey = huntTarget(world, s, p, stack);
    if (prey !== null) {
      s = tryApply(world, s, p, { type: 'hunt', unitIds: stack.map((u) => u.id), wolfId: prey }) ?? s;
      continue;
    }
    // Already guarding a building at night: stay.
    if (st?.kind === 'building' && st.owner === p && isDark(world.tiles[tile], s.time, s.sunPhase) && s.wolves.length) continue;

    const reach = reachableTiles(world, s, stack);
    const targets = [...reach.entries()]
      .map(([t, r]) => {
        const target = s.structures[t];
        const raid = target?.kind === 'building' && target.owner !== p && !target.burned && r.kind === 'move';
        if (r.kind !== 'attack' && !raid) return null;
        const chance = r.kind === 'attack' ? attackChance(s, stack, t) : 1;
        return { t, chance, len: r.path.length };
      })
      .filter((x): x is { t: number; chance: number; len: number } => !!x && x.chance >= ATTACK_THRESHOLD)
      .sort((a, b) => b.chance - a.chance || a.len - b.len);
    // Hold off early on, and while a tutorial's quiet spell lasts.
    const raidTime = beatsNow(s) > beatsTotal(s) * 0.25 && s.time >= (s.quietUntil ?? 0);
    if (raidTime && targets[0]) {
      s = send(world, s, p, stack, targets[0].t) ?? s;
      continue;
    }
    // Night watch: stand on a busy building.
    const post = posts.find((g) => reach.get(g.tile)?.kind === 'move');
    if (post && s.wolves.length) {
      posts.splice(posts.indexOf(post), 1);
      s = send(world, s, p, stack.slice(0, 1), post.tile) ?? s;
    }
  }
  return s;
};

/**
 * Out of people for a settlement and not growing: disband the least useful non-food building
 * (one per turn) to free up a worker.
 */
const disbandIfStuck = (world: World, s: GameState, p: PlayerId): GameState => {
  const free = freeVillagers(s, p);
  if (free >= ECONOMY.settlementPop || totalPop(s, p) < popCap(world, s, p)) return s;
  // Let anything already under way finish first (its worker might be the one we need).
  if (s.workers.some((w) => w.owner === p)) return s;
  if (Object.values(s.structures).some((st) => st.kind === 'building' && st.owner === p && st.site)) return s;
  // No ore coming in and none to build roads with: give up a building (and its slot) for a quarry.
  const noOre = income(world, s, p).ore <= 0 && s.players[p].resources.ore < (ECONOMY.roadCost.ore ?? 0) && free === 0;
  const front = frontier(world, s, p);
  // Housing full, the next settlement affordable, but too few free people to found it.
  const cost = nextSettlementCost(s, p);
  const affordable = RESOURCES.every((r) => s.players[p].resources[r] >= (cost[r] ?? 0));
  const housed = totalPop(s, p) >= housing(s, p) && affordable;
  if (!noOre && !housed && !front.some((t) => checkSettlement(world, s, p, t)?.reason.includes('villagers'))) return s;
  const victim = Object.entries(s.structures)
    .filter(([k, st]) => ownerOf(st) === p && st.kind === 'building' && !st.site && buildingOutput(world, Number(k), st.building, s).food === 0)
    .map(([k, st]) => ({ tile: Number(k), value: st.kind === 'building' ? scoreBuilding(world, s, p, Number(k), st.building) : 0 }))
    .sort((a, b) => a.value - b.value)[0];
  return victim ? (tryApply(world, s, p, { type: 'disband', tile: victim.tile }) ?? s) : s;
};

/** One AI think for player `p`: research, a few economy actions, troop orders. Returns the new state. */
export const runAi = (world: World, state: GameState, p: PlayerId): GameState => {
  let s = state;
  if (s.status !== 'playing') return s;
  if (!settlementsOf(s, p).length && !s.units.some((u) => u.owner === p)) return s;
  const enemyCapital = settlementTiles(s).find((t) => ownerOf(s.structures[t]) !== p) ?? world.starts[p === 0 ? 1 : 0];
  const enemyDist = walkDistances(world.tiles, enemyCapital);

  const exits = frontier(world, s, p).filter((t) => isLand(world, t)).length;
  if (!s.players[p].researching) {
    const tech = chooseResearch(s, p, exits <= MIN_EXITS);
    if (tech) s = tryApply(world, s, p, { type: 'research', tech }) ?? s;
  }

  s = disbandIfStuck(world, s, p);

  const call = Math.floor(s.time / TIME.aiInterval + 1e-9);
  let roadsAllowed = Math.floor(call / 2) % ROAD_EVERY_N_CALLS === p;
  // The economy search is the expensive part: every other call (troops get orders every call).
  const economyTurn = call % 2 === 0;
  for (let i = 0; economyTurn && i < MAX_ACTIONS; i++) {
    const best = pickEconomyAction(world, s, p, roadsAllowed, enemyDist);
    if (!best || best.score <= 0) break;
    const next = tryApply(world, s, p, best.action);
    if (!next) break;
    if (best.action.type === 'buildRoad') roadsAllowed = false;
    s = next;
  }

  return moveUnits(world, s, p);
};
