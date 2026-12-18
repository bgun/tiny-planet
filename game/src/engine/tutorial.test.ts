import { describe, expect, it } from 'vitest';
import { ECONOMY, TIME, WOLVES } from '../rules';
import { generateWorld, hexDistances } from './mapgen';
import { createInitialState, type GameState } from './state';
import { tick } from './sim';
import { isDark } from './sun';
import { put, rich } from './testkit';

const tutorialGame = () => {
  const world = generateWorld(42);
  const state = createInitialState(world, {
    maxDays: null,
    tutorial: true,
    players: [
      { name: 'You', isAI: false },
      { name: 'AI', isAI: true },
    ],
  });
  return { world, state };
};

const runFor = (world: ReturnType<typeof generateWorld>, s: GameState, seconds: number) => {
  let x = s;
  for (let i = 0; i < Math.round(seconds / TIME.tick); i++) x = tick(world, x);
  return x;
};

describe('tutorial games', () => {
  it('give the tutorial player 40 extra food, a quiet enemy until day 1 ends, and a wolf at dusk', () => {
    const { state } = tutorialGame();
    expect(state.players[0].resources.food).toBe((ECONOMY.startingResources.food ?? 0) + 40);
    expect(state.players[1].resources.food).toBe(ECONOMY.startingResources.food ?? 0);
    expect(state.quietUntil).toBe(TIME.dayLength);
    expect(state.firstWolfAtDusk).toBe(true);
  });

  it('keep AI troops from attacking or raiding the player before quietUntil, but not after', () => {
    const { world, state } = tutorialGame();
    const cap = world.starts[0];
    // An undefended player-0 farm a couple of tiles out, with four AI horsemen right next to it.
    const ring = hexDistances(world.tiles, cap, 2);
    const farm = world.tiles.find((t) => ring.get(t.id) === 2 && t.terrain === 'plains' && !state.structures[t.id])!.id;
    const base = rich(state);
    base.structures[farm] = { kind: 'building', owner: 0, building: 'farm' };
    base.wolves = [];
    const camp = world.tiles[farm].neighbors.find((n) => ['plains', 'desert', 'forest'].includes(world.tiles[n].terrain) && !base.structures[n] && n !== cap)!;
    for (let i = 0; i < 4; i++) put(base, 1, 'horseman', camp);
    const ownTiles = (s: GameState) =>
      new Set(Object.entries(s.structures).filter(([, st]) => 'owner' in st && st.owner === 0).map(([t]) => Number(t)));
    const goingForUs = (s: GameState) => {
      const mine = ownTiles(s);
      return s.units.some((u) => u.owner === 1 && (mine.has(u.tile) || (u.path.length > 0 && mine.has(u.path.at(-1)!))));
    };

    // Late enough that the AI would normally raid (it holds off early on by itself); only quietUntil differs.
    base.time = TIME.dayLength * 3;
    base.beats = Math.floor(base.time / TIME.beat);
    base.wolvesSpawned = 99;
    const quiet = structuredClone(base);
    quiet.quietUntil = TIME.dayLength * 10;
    expect(goingForUs(runFor(world, quiet, 6))).toBe(false);
    const quietLater = runFor(world, quiet, 20);
    expect(quietLater.status).toBe('playing');
    expect(goingForUs(quietLater)).toBe(false);
    // (Checked early: given longer, these horsemen take the capital and the game is over.)
    expect(goingForUs(runFor(world, base, 6))).toBe(true);
  });

  it('spawn the first wolf only once the player’s capital is dark, within reach of it', () => {
    const { world, state } = tutorialGame();
    const cap = world.starts[0];
    let s = state;
    while (!isDark(world.tiles[cap], s.time, s.sunPhase)) {
      expect(s.wolves).toHaveLength(0);
      s = tick(world, s);
    }
    s = runFor(world, s, 1);
    expect(s.wolves).toHaveLength(1);
    const reach = hexDistances(world.tiles, cap, WOLVES.spawnMaxDistance);
    expect(reach.has(s.wolves[0].tile)).toBe(true);
  });
});
