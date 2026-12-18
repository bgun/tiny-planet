// The tutorial: 13 cards through day 1 on one planet (seed 42). Each card is plain data: what to show, which tile to
// point at, and for action and watch cards a check against the game state that says it's done. The clock is held
// while an info or action card is up, and runs during watch cards (see useTutorial).
import { hexDistances, type World } from '../../engine/mapgen';
import type { GameState } from '../../engine/state';
import { isDark } from '../../engine/sun';
import { ECONOMY } from '../../rules';

export const TUTORIAL_SEED = 42;

export type StepKind = 'info' | 'action' | 'watch';

export interface StepContext {
  world: World;
  state: GameState;
  /** The game as it was when this card appeared. */
  start: GameState;
  /** Game time it got dark at the player's capital, if it has. */
  darkSince: number | null;
}

export interface TutorialStep {
  id: string;
  kind: StepKind;
  title: string;
  body: string;
  /** Tile to highlight and fly to, if any. */
  target?: (world: World, state: GameState) => number | null;
  /** For action and watch steps: has the player done it, or has it happened? */
  done?: (ctx: StepContext) => boolean;
  /** The last card shows Keep playing / Main menu instead of Next. */
  final?: boolean;
}

const ME = 0;
const capital = (world: World) => world.starts[ME];
const freeNeighbor = (world: World, state: GameState, terrain: string) =>
  world.tiles[capital(world)].neighbors.find((n) => world.tiles[n].terrain === terrain && !state.structures[n]) ?? null;
const ownBuildings = (state: GameState, building: string) =>
  Object.entries(state.structures).flatMap(([t, s]) => (s.kind === 'building' && s.owner === ME && s.building === building ? [{ tile: Number(t), s }] : []));
const ownFarm = (_world: World, state: GameState) => ownBuildings(state, 'farm')[0]?.tile ?? null;
const villagersAt = (state: GameState, tile: number) => {
  const s = state.structures[tile];
  return s?.kind === 'settlement' ? s.villagers : 0;
};
const ownUnits = (state: GameState) => state.units.filter((u) => u.owner === ME);
const capitalDark = (world: World, state: GameState) => isDark(world.tiles[capital(world)], state.time, state.sunPhase);
/** Seconds of darkness at the capital after which the night card moves on even if no wolf has come. */
const NIGHT_FALLBACK = 30;

export const TUTORIAL_STEPS: TutorialStep[] = [
  {
    id: 'welcome',
    kind: 'info',
    title: 'Welcome to your planet',
    body: 'This is your capital. Up top: your food, wood and ore, and your people out of the most your settlements can house.',
    target: capital,
  },
  {
    id: 'farm',
    kind: 'action',
    title: 'Build a farm',
    body: 'Tap the glowing plains tile next to your capital, then tap Farm.',
    target: (world, state) => ownFarm(world, state) ?? freeNeighbor(world, state, 'plains'),
    done: ({ state }) => ownBuildings(state, 'farm').length > 0,
  },
  {
    id: 'farmBuilt',
    kind: 'watch',
    title: 'A villager builds it',
    body: 'A free villager walks out from your capital and builds the farm. Once it stands, the ring over it fills as it makes food, one at a time.',
    target: ownFarm,
    done: ({ state }) => ownBuildings(state, 'farm').some(({ s }) => s.kind === 'building' && !s.site),
  },
  {
    id: 'lumber',
    kind: 'action',
    title: 'Build a lumber camp',
    body: 'Tap the glowing forest, then tap Lumber Camp. Forests run out: once cut down they turn to stumps.',
    target: (world, state) => ownBuildings(state, 'lumberCamp')[0]?.tile ?? freeNeighbor(world, state, 'forest'),
    done: ({ state }) => ownBuildings(state, 'lumberCamp').length > 0,
  },
  {
    id: 'villager',
    kind: 'action',
    title: 'Grow your people',
    body: `Villagers don't grow by themselves. Tap your capital and buy a New villager for ${ECONOMY.villagerCost.food} food.`,
    target: capital,
    done: ({ world, state, start }) => villagersAt(state, capital(world)) > villagersAt(start, capital(world)),
  },
  {
    id: 'warrior',
    kind: 'action',
    title: 'Train a warrior',
    body: 'At your capital, tap Train Warrior. Troops guard your land, take the enemy’s and chase off wolves.',
    target: capital,
    done: ({ state, start }) => ownUnits(state).length > ownUnits(start).length,
  },
  {
    id: 'move',
    kind: 'action',
    title: 'Move it',
    body: 'Tap a warrior on your capital, tap Move, then tap the glowing farm.',
    target: ownFarm,
    done: ({ world, state }) => ownUnits(state).some((u) => u.path.length > 0 || u.tile !== capital(world)),
  },
  {
    id: 'enemy',
    kind: 'info',
    title: 'Your rival',
    body: 'That’s the other player’s capital. Take their settlements to win, and keep troops home so they can’t take yours.',
    target: (world) => world.starts[1],
  },
  {
    id: 'research',
    kind: 'action',
    title: 'Research',
    body: 'Tap Research at the bottom and pick something to learn. It keeps going while you play.',
    done: ({ state }) => state.players[ME].researching !== null,
  },
  {
    id: 'night',
    kind: 'watch',
    title: 'Night is coming',
    body: 'Torches light up at dusk. Wolves roam the dark and burn buildings nobody guards. Watch for one.',
    target: capital,
    done: ({ state, darkSince }) => state.wolves.length > 0 || (darkSince !== null && state.time - darkSince >= NIGHT_FALLBACK),
  },
  {
    id: 'hunt',
    kind: 'action',
    title: 'Hunt the wolf',
    body: 'Tap a warrior, tap Move, then tap the wolf. Your troops chase it until they catch it or it gets away.',
    target: (world, state) => {
      const dist = hexDistances(world.tiles, capital(world), 30);
      return [...state.wolves].sort((a, b) => (dist.get(a.tile) ?? 99) - (dist.get(b.tile) ?? 99))[0]?.tile ?? null;
    },
    done: ({ state }) => state.wolves.length === 0 || ownUnits(state).some((u) => u.hunting !== undefined),
  },
  {
    id: 'dawn-watch',
    kind: 'watch',
    title: 'Through the night',
    body: 'Troops near your buildings keep wolves away. Hold on until sunrise.',
    target: capital,
    done: ({ world, state }) => !capitalDark(world, state),
  },
  {
    id: 'dawn',
    kind: 'info',
    title: 'You made it through day 1',
    body: 'Keep building, grow your people and watch your rival. Keep playing this planet, or start a new game from the menu.',
    target: capital,
    final: true,
  },
];

/**
 * From step `i`, the step to show now: moves past action and watch steps that are already done. A step reached this
 * way is judged against the state now (its card would appear now), not the earlier card's starting state. Info steps
 * never skip.
 */
export const currentStep = (steps: TutorialStep[], i: number, ctx: StepContext) => {
  let c = ctx;
  while (i < steps.length - 1 && steps[i].kind !== 'info' && steps[i].done?.(c)) {
    i++;
    c = { ...ctx, start: ctx.state };
  }
  return i;
};
