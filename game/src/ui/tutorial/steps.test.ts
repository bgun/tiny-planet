import { describe, expect, it } from 'vitest';
import { act, rich } from '../../engine/testkit';
import { generateWorld } from '../../engine/mapgen';
import { createInitialState, type GameState } from '../../engine/state';
import { TIME } from '../../rules';
import { currentStep, TUTORIAL_SEED, TUTORIAL_STEPS, type StepContext } from './steps';

const world = generateWorld(TUTORIAL_SEED);
const cap = world.starts[0];
const fresh = () =>
  createInitialState(world, {
    maxDays: null,
    tutorial: true,
    players: [
      { name: 'You', isAI: false },
      { name: 'AI', isAI: true },
    ],
  });
const idx = (id: string) => TUTORIAL_STEPS.findIndex((s) => s.id === id);
const step = (id: string) => TUTORIAL_STEPS[idx(id)];
const ctx = (state: GameState, start = state, darkSince: number | null = null): StepContext => ({ world, state, start, darkSince });
const done = (id: string, c: StepContext) => step(id).done!(c);

describe('tutorial steps', () => {
  it('has 13 steps in the spec’s order', () => {
    expect(TUTORIAL_STEPS.map((s) => s.id)).toEqual([
      'welcome', 'farm', 'farmBuilt', 'lumber', 'villager', 'warrior', 'move', 'enemy', 'research', 'night', 'hunt', 'dawn-watch', 'dawn',
    ]);
    expect(TUTORIAL_SEED).toBe(42);
    expect(TUTORIAL_STEPS.at(-1)!.final).toBe(true);
    for (const s of TUTORIAL_STEPS) expect(s.kind === 'info' ? s.done : typeof s.done).toBe(s.kind === 'info' ? undefined : 'function');
  });

  it('targets real tiles on seed 42: plains and forest next to the capital, and the enemy capital', () => {
    const s = fresh();
    const farm = step('farm').target!(world, s)!;
    const lumber = step('lumber').target!(world, s)!;
    expect(world.tiles[cap].neighbors).toContain(farm);
    expect(world.tiles[farm].terrain).toBe('plains');
    expect(world.tiles[cap].neighbors).toContain(lumber);
    expect(world.tiles[lumber].terrain).toBe('forest');
    expect(step('enemy').target!(world, s)).toBe(world.starts[1]);
    expect(step('welcome').target!(world, s)).toBe(cap);
  });

  it('counts the farm step done once a farm site exists, and farmBuilt once it stands', () => {
    const s0 = fresh();
    expect(done('farm', ctx(s0))).toBe(false);
    const farmTile = step('farm').target!(world, s0)!;
    const s1 = act(world, s0, 0, { type: 'buildBuilding', tile: farmTile, building: 'farm' });
    expect(done('farm', ctx(s1))).toBe(true);
    expect(done('farmBuilt', ctx(s1))).toBe(false);
    const s2 = structuredClone(s1);
    s2.structures[farmTile] = { kind: 'building', owner: 0, building: 'farm' };
    expect(done('farmBuilt', ctx(s2))).toBe(true);
    expect(step('farmBuilt').target!(world, s2)).toBe(farmTile);
  });

  it('counts the villager, warrior, move and research steps done against the state when the card appeared', () => {
    const s0 = rich(fresh());
    const v = act(world, s0, 0, { type: 'newVillager', tile: cap });
    expect(done('villager', ctx(s0, s0))).toBe(false);
    expect(done('villager', ctx(v, s0))).toBe(true);
    const w = act(world, s0, 0, { type: 'train', tile: cap, unit: 'warrior' });
    expect(done('warrior', ctx(s0, s0))).toBe(false);
    expect(done('warrior', ctx(w, s0))).toBe(true);
    expect(done('move', ctx(s0))).toBe(false);
    const unit = s0.units.find((u) => u.owner === 0)!;
    const to = world.tiles[cap].neighbors.find((n) => world.tiles[n].terrain === 'plains')!;
    const m = act(world, s0, 0, { type: 'move', unitIds: [unit.id], to });
    expect(done('move', ctx(m))).toBe(true);
    expect(done('research', ctx(s0))).toBe(false);
    expect(done('research', ctx(act(world, s0, 0, { type: 'research', tech: 'pottery' })))).toBe(true);
  });

  it('skips action steps already done when out of order (lumber camp before the farm)', () => {
    const s0 = fresh();
    const lumber = step('lumber').target!(world, s0)!;
    const farm = step('farm').target!(world, s0)!;
    let s = act(world, s0, 0, { type: 'buildBuilding', tile: lumber, building: 'lumberCamp' });
    s = act(world, s, 0, { type: 'buildBuilding', tile: farm, building: 'farm' });
    s.structures[farm] = { kind: 'building', owner: 0, building: 'farm' };
    // From the farm card: farm placed, farm standing, lumber camp there: lands on the villager card.
    expect(TUTORIAL_STEPS[currentStep(TUTORIAL_STEPS, idx('farm'), ctx(s))].id).toBe('villager');
  });

  it('never skips info steps', () => {
    const s = fresh();
    expect(currentStep(TUTORIAL_STEPS, idx('welcome'), ctx(s))).toBe(idx('welcome'));
    expect(currentStep(TUTORIAL_STEPS, idx('enemy'), ctx(s))).toBe(idx('enemy'));
  });

  it('judges a step reached by skipping against the state at that moment, not an older one', () => {
    const s0 = rich(fresh());
    // The villager count already rose since some earlier card, but nothing happened since the villager card appeared.
    const v = act(world, s0, 0, { type: 'newVillager', tile: cap });
    expect(done('villager', ctx(v, v))).toBe(false);
  });

  it('finishes the night step with a wolf, or with no wolf after 30 s of darkness', () => {
    const s = fresh();
    s.time = 100;
    expect(done('night', ctx(s, s, null))).toBe(false);
    expect(done('night', ctx(s, s, 80))).toBe(false);
    expect(done('night', ctx(s, s, 70))).toBe(true);
    const w = structuredClone(s);
    w.wolves.push({ id: 1, tile: world.tiles[cap].neighbors[0], path: [], progress: 0, target: null, fleeing: false });
    expect(done('night', ctx(w, w, null))).toBe(true);
    expect(step('hunt').target!(world, w)).toBe(world.tiles[cap].neighbors[0]);
  });

  it('finishes the hunt step when a unit is hunting, or no wolf is left', () => {
    const s = fresh();
    s.wolves.push({ id: 1, tile: world.tiles[cap].neighbors[0], path: [], progress: 0, target: null, fleeing: false });
    expect(done('hunt', ctx(s))).toBe(false);
    const h = structuredClone(s);
    h.units.find((u) => u.owner === 0)!.hunting = 1;
    expect(done('hunt', ctx(h))).toBe(true);
    expect(done('hunt', ctx(fresh()))).toBe(true);
  });

  it('finishes dawn-watch only once the capital is lit', () => {
    const s = fresh();
    expect(done('dawn-watch', ctx(s))).toBe(true); // morning at the start
    const night = structuredClone(s);
    night.time = TIME.dayLength / 2;
    // Find a dark moment at the capital, then the dawn after it.
    while (done('dawn-watch', ctx(night))) night.time += 1;
    expect(done('dawn-watch', ctx(night))).toBe(false);
    while (!done('dawn-watch', ctx(night))) night.time += 1;
    expect(night.time).toBeLessThan(TIME.dayLength * 1.5);
  });
});
