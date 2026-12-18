import { ECONOMY, PLAYER_COLORS, RESOURCES, TIME, type BuildingId, type Resource, type Resources, type TechId, type UnitId, type WallMaterial } from '../rules';
import type { World } from './mapgen';
import { sunPhaseFor } from './sun';

export type PlayerId = 0 | 1;

export interface PlayerState {
  id: PlayerId;
  name: string;
  color: string;
  isAI: boolean;
  resources: Record<Resource, number>;
  techs: TechId[];
  researching: TechId | null;
  /** Research seconds banked per tech (kept when switching). */
  research: Partial<Record<TechId, number>>;
}

/** Roads and bridges belong to nobody: anyone can use and extend them. */
export type Structure =
  | { kind: 'road' }
  | { kind: 'bridge' }
  /**
   * `paid` = what was spent on it (for disband refunds).
   * `villagers` = free people living here (bought with food, see ECONOMY.villagerCost).
   */
  | {
      kind: 'settlement';
      owner: PlayerId;
      capital: boolean;
      paid: Resources;
      villagers: number;
      /** A wolf pack (3+) is tearing it down; destroyed after WOLVES.packBurnTime unless troops come. */
      ravaging?: { since: number };
    }
  /** A burned building produces nothing and has no worker until restored. */
  | {
      kind: 'building';
      owner: PlayerId;
      building: BuildingId;
      burned?: boolean;
      burnedAt?: number;
      /** Being set on fire right now (burns after WOLVES.burnTime unless the arsonist leaves). */
      burning?: { by: PlayerId | 'wolf'; since: number };
      /** Under construction (or being restored): its villager is on the way, then builds for `left` seconds. */
      site?: { left: number; arrived: boolean };
      /** 0–1 toward the next item it makes (one at a time), and when it last finished one. */
      making?: number;
      madeAt?: number;
    };

/** A wall on a hex. `damage` = unit-seconds of siege so far; it falls at WALLS[material].breakSeconds. */
export interface Wall {
  owner: PlayerId;
  material: WallMaterial;
  damage: number;
}

export interface Unit {
  id: number;
  owner: PlayerId;
  type: UnitId;
  tile: number;
  /** Tiles still to walk, next first. Empty = standing still. */
  path: number[];
  /** 0–1 through the step to path[0]. */
  progress: number;
  /** Seconds the current step takes (the stack's pace, off-road steps slower). */
  stepTime: number;
  /** Pace of the current order in tiles per minute (the stack's slowest member). */
  speed: number;
  /** The wolf this unit is chasing (re-routed after every step), if any. */
  hunting?: number;
}

/** A villager walking from a settlement to build (or restore) a building. */
export interface Worker {
  id: number;
  owner: PlayerId;
  tile: number;
  path: number[];
  progress: number;
  stepTime: number;
  /** The building site it's heading for. */
  site: number;
}

/** A wolf: neutral, roams the dark, burns unguarded buildings. Frozen and hidden while its tile is in daylight. */
export interface Wolf {
  id: number;
  tile: number;
  /** Tiles still to walk, next first. */
  path: number[];
  /** 0–1 through the step to path[0]. */
  progress: number;
  /** The building it's hunting, if any. */
  target: number | null;
  /** Driven off by troops: heading away, not hunting. */
  fleeing: boolean;
}

export interface LogEntry {
  time: number;
  player: PlayerId | null;
  text: string;
}

/** A short message over a tile (a unit or building speaking), shown for a few seconds as a speech bubble. */
export interface Bubble {
  time: number;
  tile: number;
  text: string;
}

export interface IncomeSource {
  label: string;
  /** How many of this source contributed (e.g. 3 farms). */
  count: number;
  output: Record<Resource, number>;
}

export interface BattleSide {
  player: PlayerId;
  /** Unit types at the start of the battle, and the ones lost. */
  before: UnitId[];
  lost: UnitId[];
}

/** One battle, resolved in a single move, for the results card. */
export interface BattleReport {
  id: number;
  time: number;
  tile: number;
  attacker: BattleSide;
  /** null player = an empty enemy settlement fighting with its walls alone. */
  defender: BattleSide;
  /** Fortification added to the defenders' power (settlement and wall). */
  fortification: number;
  /** e.g. "Settlement + Stone wall"; null in the open. */
  fortificationName: string | null;
  rounds: number;
  /** The attacker's chance of winning, before the dice. */
  winChance: number;
  winner: 'attacker' | 'defender';
  /** What the attacker took, if anything (e.g. "Capital", "Farm"). */
  captured: string | null;
}

export type LossCause = 'conquest' | 'wolves';
export interface GameResult {
  winner: PlayerId | null;
  reason: LossCause | 'time';
}

export interface GameState {
  seed: number;
  n: number;
  /** Seconds since the game started. */
  time: number;
  /** Optional time limit in days; null = play until someone wins. */
  maxDays: number | null;
  /** Beats (minutes) checked for starvation so far. */
  beats: number;
  /** Sun angle at time 0 (radians), so both capitals start in morning light. */
  sunPhase: number;
  players: [PlayerState, PlayerState];
  /** Keyed by tile id. One structure per tile. */
  structures: Record<number, Structure>;
  /** Wood taken from each forest hex so far (see FOREST_WOOD); a forest with none left is stumps. */
  woodCut: Record<number, number>;
  /** Walls by tile (a hex can have a wall as well as a road, building or settlement). */
  walls: Record<number, Wall>;
  units: Unit[];
  nextUnitId: number;
  wolves: Wolf[];
  nextWolfId: number;
  workers: Worker[];
  nextWorkerId: number;
  /** Wolves that have appeared so far (one per day). */
  wolvesSpawned: number;
  /** Tutorial: AI troops don't attack or raid the other player before this time. */
  quietUntil?: number;
  /** Tutorial: the first wolf comes once player 0's capital is dark (instead of at the fixed half-day mark). */
  firstWolfAtDusk?: boolean;
  /** RNG state for combat; advanced deterministically. */
  rng: number;
  log: LogEntry[];
  /** Recent speech bubbles, newest last (capped). */
  bubbles: Bubble[];
  /** Recent battles, newest last (capped). */
  battles: BattleReport[];
  nextBattleId: number;
  status: 'playing' | 'ended';
  /** How it ended (once status is 'ended'). winner null = draw. */
  result: GameResult | null;
  /** How each player most recently lost a settlement (decides whether a loss was conquest or wolves). */
  lastLoss: [LossCause | null, LossCause | null];
}

export interface NewGameOptions {
  /** Optional time limit in days; null = play until someone wins. */
  maxDays: number | null;
  players: [{ name: string; isAI: boolean }, { name: string; isAI: boolean }];
  /** A tutorial game: player 0 gets 40 extra food, a quiet enemy until day 1 ends, and the first wolf at their dusk. */
  tutorial?: boolean;
}

const zeroResources = (): Record<Resource, number> =>
  Object.fromEntries(RESOURCES.map((r) => [r, ECONOMY.startingResources[r] ?? 0])) as Record<Resource, number>;

/** A tutorial player's extra starting food, so no step has to wait for a harvest. */
const TUTORIAL_EXTRA_FOOD = 40;

export const createInitialState = (world: World, opts: NewGameOptions): GameState => {
  const players = opts.players.map(
    (p, i): PlayerState => ({
      id: i as PlayerId,
      name: p.name,
      color: PLAYER_COLORS[i],
      isAI: p.isAI,
      resources: zeroResources(),
      techs: [],
      researching: null,
      research: {},
    }),
  ) as [PlayerState, PlayerState];

  const structures: Record<number, Structure> = {};
  const units: Unit[] = [];
  let nextUnitId = 1;
  world.starts.forEach((tile, i) => {
    const owner = i as PlayerId;
    structures[tile] = {
      kind: 'settlement',
      owner,
      capital: true,
      paid: {},
      villagers: ECONOMY.startingPopulation - ECONOMY.startingUnits.length,
    };
    for (const type of ECONOMY.startingUnits) {
      units.push({ id: nextUnitId++, owner, type, tile, path: [], progress: 0, stepTime: 0, speed: 0 });
    }
  });

  if (opts.tutorial) players[0].resources.food += TUTORIAL_EXTRA_FOOD;

  return {
    seed: world.seed,
    n: world.n,
    time: 0,
    maxDays: opts.maxDays,
    beats: 0,
    sunPhase: sunPhaseFor(world),
    players,
    structures,
    walls: {},
    woodCut: {},
    units,
    nextUnitId,
    wolves: [],
    nextWolfId: 1,
    workers: [],
    nextWorkerId: 1,
    wolvesSpawned: 0,
    ...(opts.tutorial ? { quietUntil: TIME.dayLength, firstWolfAtDusk: true } : {}),
    rng: world.seed ^ 0x5eed,
    log: [],
    bubbles: [],
    battles: [],
    nextBattleId: 1,
    status: 'playing',
    result: null,
    lastLoss: [null, null],
  };
};

/** Who owns a structure; null for roads and bridges (shared by everyone). */
export const ownerOf = (s: Structure | undefined): PlayerId | null => (s && 'owner' in s ? s.owner : null);
