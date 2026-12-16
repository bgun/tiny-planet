import { ECONOMY, PLAYER_COLORS, RESOURCES, type BuildingId, type Resource, type Resources, type TechId, type UnitId } from '../rules';
import type { World } from './mapgen';

export type PlayerId = 0 | 1;

export interface PlayerState {
  id: PlayerId;
  name: string;
  color: string;
  isAI: boolean;
  resources: Record<Resource, number>;
  /** Total people. Settlements, buildings and units tie some of them up (see `employedPop`). */
  population: number;
  techs: TechId[];
  researching: TechId | null;
}

/** Roads and bridges belong to nobody: anyone can use and extend them. */
export type Structure =
  | { kind: 'road' }
  | { kind: 'bridge' }
  /** `paid` = what was spent on it (for disband refunds). `level` indexes FORTIFICATIONS (1 = plain settlement). */
  | { kind: 'settlement'; owner: PlayerId; capital: boolean; paid: Resources; level: number }
  | { kind: 'building'; owner: PlayerId; building: BuildingId };

export interface Unit {
  id: number;
  owner: PlayerId;
  type: UnitId;
  tile: number;
  movesLeft: number;
}

export interface LogEntry {
  turn: number;
  player: PlayerId;
  text: string;
}

export interface IncomeSource {
  label: string;
  /** How many of this source contributed (e.g. 3 farms). */
  count: number;
  output: Record<Resource, number>;
}

/** What happened at the start of a player's turn: shown as a card. */
export interface TurnReport {
  player: PlayerId;
  turn: number;
  gained: Record<Resource, number>;
  sources: IncomeSource[];
  population: { before: number; after: number; cap: number; free: number };
  /** VP at the start of this turn vs. at the start of the player's previous turn. */
  vp: { before: number; after: number };
  discovered: TechId | null;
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
  turn: number;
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

export interface GameState {
  seed: number;
  n: number;
  turn: number;
  maxTurns: number;
  current: PlayerId;
  players: [PlayerState, PlayerState];
  /** Keyed by tile id. One structure per tile. */
  structures: Record<number, Structure>;
  /** Fortified hexes (walls next to a settlement), keyed by tile id → owner. Can share a tile with a structure. */
  forts: Record<number, PlayerId>;
  units: Unit[];
  nextUnitId: number;
  /** RNG state for combat; advanced deterministically. */
  rng: number;
  log: LogEntry[];
  /** Recent battles, newest last (capped). */
  battles: BattleReport[];
  nextBattleId: number;
  /** Latest start-of-turn report per player. */
  reports: [TurnReport | null, TurnReport | null];
  status: 'playing' | 'ended';
}

export interface NewGameOptions {
  maxTurns: number;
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
      population: ECONOMY.startingPopulation,
      techs: [],
      researching: null,
    }),
  ) as [PlayerState, PlayerState];

  const structures: Record<number, Structure> = {};
  const units: Unit[] = [];
  let nextUnitId = 1;
  world.starts.forEach((tile, i) => {
    const owner = i as PlayerId;
    structures[tile] = { kind: 'settlement', owner, capital: true, paid: {}, level: 1 };
    for (const type of ECONOMY.startingUnits) {
      units.push({ id: nextUnitId++, owner, type, tile, movesLeft: 0 });
    }
  });

  return {
    seed: world.seed,
    n: world.n,
    turn: 1,
    maxTurns: opts.maxTurns,
    current: 0,
    players,
    structures,
    forts: {},
    units,
    nextUnitId,
    rng: world.seed ^ 0x5eed,
    log: [],
    battles: [],
    nextBattleId: 1,
    reports: [null, null],
    status: 'playing',
  };
};

/** Who owns a structure; null for roads and bridges (shared by everyone). */
export const ownerOf = (s: Structure | undefined): PlayerId | null => (s && 'owner' in s ? s.owner : null);
