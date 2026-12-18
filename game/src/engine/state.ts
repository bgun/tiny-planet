import { ECONOMY, PLAYER_COLORS, RESOURCES, type BuildingId, type Resource, type Resources, type TechId, type UnitId } from '../rules';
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
  /** How fast settlements grow (1 = normal), from spare food; refreshed about once a second. */
  growthRate?: number;
}

/** Roads and bridges belong to nobody: anyone can use and extend them. */
export type Structure =
  | { kind: 'road' }
  | { kind: 'bridge' }
  /**
   * `paid` = what was spent on it (for disband refunds). `level` indexes FORTIFICATIONS (1 = plain settlement).
   * `villagers` = free people living here; `growth` = seconds toward the next one.
   */
  | {
      kind: 'settlement';
      owner: PlayerId;
      capital: boolean;
      paid: Resources;
      level: number;
      villagers: number;
      growth: number;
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
    };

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

export interface IncomeSource {
  label: string;
  /** How many of this source contributed (e.g. 3 farms). */
  count: number;
  output: Record<Resource, number>;
}

/** One production beat's income for a player (shown as a toast). */
export interface BeatReport {
  player: PlayerId;
  time: number;
  gained: Record<Resource, number>;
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
  /** Fortification added to the defenders' power (settlement level or fortified hex). */
  fortification: number;
  /** e.g. "Fortress" or "Fortified hex"; null in the open. */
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
  /** Production beats paid so far. */
  beats: number;
  /** Sun angle at time 0 (radians), so both capitals start in morning light. */
  sunPhase: number;
  players: [PlayerState, PlayerState];
  /** Keyed by tile id. One structure per tile. */
  structures: Record<number, Structure>;
  /** Fortified hexes (walls next to a settlement), keyed by tile id → owner. Can share a tile with a structure. */
  forts: Record<number, PlayerId>;
  units: Unit[];
  nextUnitId: number;
  wolves: Wolf[];
  nextWolfId: number;
  workers: Worker[];
  nextWorkerId: number;
  /** Wolves that have appeared so far (one per day). */
  wolvesSpawned: number;
  /** RNG state for combat; advanced deterministically. */
  rng: number;
  log: LogEntry[];
  /** Recent battles, newest last (capped). */
  battles: BattleReport[];
  nextBattleId: number;
  /** Latest production beat per player. */
  lastBeat: [BeatReport | null, BeatReport | null];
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
}

const zeroResources = (): Record<Resource, number> =>
  Object.fromEntries(RESOURCES.map((r) => [r, ECONOMY.startingResources[r] ?? 0])) as Record<Resource, number>;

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
      level: 1,
      villagers: ECONOMY.startingPopulation - ECONOMY.startingUnits.length,
      growth: 0,
    };
    for (const type of ECONOMY.startingUnits) {
      units.push({ id: nextUnitId++, owner, type, tile, path: [], progress: 0, stepTime: 0, speed: 0 });
    }
  });

  return {
    seed: world.seed,
    n: world.n,
    time: 0,
    maxDays: opts.maxDays,
    beats: 0,
    sunPhase: sunPhaseFor(world),
    players,
    structures,
    forts: {},
    units,
    nextUnitId,
    wolves: [],
    nextWolfId: 1,
    workers: [],
    nextWorkerId: 1,
    wolvesSpawned: 0,
    rng: world.seed ^ 0x5eed,
    log: [],
    battles: [],
    nextBattleId: 1,
    lastBeat: [null, null],
    status: 'playing',
    result: null,
    lastLoss: [null, null],
  };
};

/** Who owns a structure; null for roads and bridges (shared by everyone). */
export const ownerOf = (s: Structure | undefined): PlayerId | null => (s && 'owner' in s ? s.owner : null);
