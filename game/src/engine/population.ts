// Villagers live in settlements. Each settlement grows its own, while the player's food can feed them.
import { ECONOMY, TIME } from '../rules';
import { income, unitDef } from './logic';
import type { World } from './mapgen';
import { ownerOf, type GameState, type PlayerId, type Structure } from './state';

type Settlement = Extract<Structure, { kind: 'settlement' }>;

const isRoadLike = (s: Structure | undefined) => !!s && s.kind !== undefined;

/** Everyone a player has: free villagers, workers in standing buildings, and troops. */
export const totalPop = (state: GameState, p: PlayerId) => {
  let n = 0;
  for (const s of Object.values(state.structures)) {
    if (ownerOf(s) !== p) continue;
    if (s.kind === 'settlement') n += s.villagers;
    // A site's villager counts once they're there; until then they're a walking worker.
    if (s.kind === 'building' && (s.site ? s.site.arrived : !s.burned)) n += 1;
  }
  for (const u of state.units) if (u.owner === p) n += unitDef(u.type).popCost;
  for (const w of state.workers) if (w.owner === p) n += 1;
  return n;
};

/** How many people the player's settlements can house. */
export const housing = (state: GameState, p: PlayerId) =>
  settlementsOf(state, p).reduce((n, [, s]) => n + (s.capital ? ECONOMY.capitalHousing : ECONOMY.settlementHousing), 0);

/** How many people the player's food can feed: the capital's own, plus food income. */
export const foodCap = (world: World, state: GameState, p: PlayerId) =>
  (settlementsOf(state, p).some(([, s]) => s.capital) ? ECONOMY.capitalFeeds : 0) +
  Math.floor(income(world, state, p).food / ECONOMY.foodPerPop);

/** The most people a player can have: the lower of food and housing. */
export const popCap = (world: World, state: GameState, p: PlayerId) => Math.min(housing(state, p), foodCap(world, state, p));

/** Road distance from `from` to every tile reachable along roads, bridges, buildings and settlements (anyone's). */
export const roadDistances = (world: World, state: GameState, from: number): Map<number, number> => {
  const dist = new Map<number, number>([[from, 0]]);
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    const t = queue[i];
    for (const nb of world.tiles[t].neighbors) {
      if (dist.has(nb) || !isRoadLike(state.structures[nb])) continue;
      dist.set(nb, dist.get(t)! + 1);
      queue.push(nb);
    }
  }
  return dist;
};

/**
 * Road-connected groups: tile → group id for every road-like tile. Depends only on which tiles have structures,
 * so it's cached per structures object and re-used while that set of tiles is unchanged.
 */
const componentCache = new WeakMap<object, { sig: number; comp: Map<number, number> }>();
const roadComponents = (world: World, state: GameState): Map<number, number> => {
  // Roads only connect differently when tiles gain or lose a structure; within one state object that always
  // changes the count (a structure replacing another, e.g. a building on a road, connects the same way).
  const sig = Object.keys(state.structures).length;
  const hit = componentCache.get(state.structures);
  if (hit && hit.sig === sig) return hit.comp;
  const keys = Object.keys(state.structures);
  const comp = new Map<number, number>();
  let id = 0;
  for (const k of keys) {
    const start = Number(k);
    if (comp.has(start)) continue;
    comp.set(start, id);
    const queue = [start];
    for (let i = 0; i < queue.length; i++) {
      for (const nb of world.tiles[queue[i]].neighbors) {
        if (comp.has(nb) || !state.structures[nb]) continue;
        comp.set(nb, id);
        queue.push(nb);
      }
    }
    id++;
  }
  componentCache.set(state.structures, { sig, comp });
  return comp;
};

/** Is some settlement of `p` with `need` free villagers connected by road to `tile`? (Fast; for checks.) */
export const villagersCanReach = (world: World, state: GameState, p: PlayerId, tile: number, need: number) => {
  const comp = roadComponents(world, state);
  const groups = new Set<number>();
  if (comp.has(tile)) groups.add(comp.get(tile)!);
  for (const nb of world.tiles[tile].neighbors) if (comp.has(nb)) groups.add(comp.get(nb)!);
  return settlementsOf(state, p).some(([t, s]) => s.villagers >= need && (t === tile || groups.has(comp.get(t)!)));
};

/** Tiles holding a settlement (anyone's), cached per structures object while the tile count is unchanged. */
const townCache = new WeakMap<object, { sig: number; tiles: number[] }>();
const townTiles = (state: GameState) => {
  const sig = Object.keys(state.structures).length;
  const hit = townCache.get(state.structures);
  if (hit && hit.sig === sig) return hit.tiles;
  const tiles = Object.entries(state.structures).filter(([, s]) => s.kind === 'settlement').map(([t]) => Number(t));
  townCache.set(state.structures, { sig, tiles });
  return tiles;
};

/** A player's settlements as [tile, settlement] (read live, so ownership and villagers are current). */
export const settlementsOf = (state: GameState, p: PlayerId) => {
  const out: (readonly [number, Settlement])[] = [];
  for (const t of townTiles(state)) {
    const s = state.structures[t];
    if (s?.kind === 'settlement' && s.owner === p) out.push([t, s]);
  }
  return out;
};

/** The player's settlement nearest to `tile` by road that has at least `need` free villagers. */
export const nearestSettlementWith = (world: World, state: GameState, p: PlayerId, tile: number, need: number): number | null => {
  const dist = roadDistances(world, state, tile);
  let best: number | null = null;
  for (const [t, s] of settlementsOf(state, p)) {
    if (s.villagers < need || !dist.has(t)) continue;
    if (best === null || dist.get(t)! < dist.get(best)!) best = t;
  }
  return best;
};

/** Take `n` villagers from the nearest settlement that has them. Returns its tile, or null (nothing taken). */
export const takeVillagers = (world: World, state: GameState, p: PlayerId, tile: number, n: number): number | null => {
  const from = nearestSettlementWith(world, state, p, tile, n);
  if (from === null) return null;
  (state.structures[from] as Settlement).villagers -= n;
  return from;
};

/** A villager goes home: the nearest settlement by road, else the capital, else any settlement, else lost. */
export const returnVillager = (world: World, state: GameState, p: PlayerId, tile: number) => {
  const towns = settlementsOf(state, p);
  if (!towns.length) return;
  const dist = roadDistances(world, state, tile);
  const reachable = towns.filter(([t]) => dist.has(t)).sort((a, b) => dist.get(a[0])! - dist.get(b[0])!);
  const home = reachable[0] ?? towns.find(([, s]) => s.capital) ?? towns[0];
  home[1].villagers += 1;
};

/**
 * Each settlement's growth timer fills over ECONOMY.growthSeconds; the new villager arrives once the player's food can feed
 * them (a full timer waits, checking about once a second).
 */
export const advancePopulation = (world: World, state: GameState) => {
  const recheck = Math.round(state.time * 10) % 10 === 0;
  for (const p of [0, 1] as PlayerId[]) {
    const player = state.players[p];
    // Spare food (room under the food limit) speeds growth; worked out about once a second.
    let room: number | null = null;
    if (player.growthRate === undefined || recheck) {
      const pop = totalPop(state, p);
      room = popCap(world, state, p) - pop;
      const spareFood = foodCap(world, state, p) - pop;
      player.growthRate = Math.min(ECONOMY.maxGrowthBoost, 1 + ECONOMY.growthBoostPerSpareFood * Math.max(0, spareFood - 1));
    }
    for (const [, s] of settlementsOf(state, p)) {
      if (s.growth < ECONOMY.growthSeconds - 1e-6) {
        s.growth = Math.min(ECONOMY.growthSeconds, s.growth + TIME.tick * player.growthRate);
        if (s.growth < ECONOMY.growthSeconds - 1e-6) continue;
      } else if (!recheck) continue;
      room ??= popCap(world, state, p) - totalPop(state, p);
      if (room <= 0) continue;
      s.villagers += 1;
      s.growth = 0;
      room--;
    }
  }
};

/** At a production beat, a player over the food or housing cap loses one person: a free villager, else a building's worker. */
export const shrinkIfStarving = (world: World, state: GameState, p: PlayerId) => {
  if (totalPop(state, p) <= popCap(world, state, p)) return;
  const towns = settlementsOf(state, p).filter(([, s]) => s.villagers > 0);
  if (towns.length) {
    towns.reduce((a, b) => (b[1].villagers > a[1].villagers ? b : a))[1].villagers -= 1;
    return;
  }
  const building = Object.values(state.structures).find((s) => s.kind === 'building' && s.owner === p && !s.burned);
  if (building?.kind === 'building') {
    building.burned = true;
    building.burnedAt = state.time;
  }
};
