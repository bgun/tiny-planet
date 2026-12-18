import { describe, expect, it } from 'vitest';
import { BUILDINGS, ECONOMY, RESOURCES, TECHS, UNITS } from '.';
import { TIME } from './time';

describe('rule tables', () => {
  it('has only food, wood and ore', () => {
    expect([...RESOURCES]).toEqual(['food', 'wood', 'ore']);
  });
  it('has warriors and horsemen only, horsemen 3x stronger and twice as fast', () => {
    expect(Object.keys(UNITS)).toEqual(['warrior', 'horseman']);
    expect(UNITS.horseman.power).toBe(3 * UNITS.warrior.power);
    // Road speeds; open land is TIME.openLandFactor (4.5×) slower, so roads are 3× quicker than before and open land unchanged.
    expect(UNITS.warrior.speed).toBe(54);
    expect(UNITS.horseman.speed).toBe(108);
    expect(ECONOMY.villagerSpeed).toBe(72);
    expect(TIME.openLandFactor).toBe(4.5);
    // Counting the villager each uses up (8 food), a horseman is about 1.6× a warrior's strength per food.
    expect(UNITS.warrior.cost).toEqual({ food: 10, wood: 1 });
    expect(UNITS.horseman.cost).toEqual({ food: 24, wood: 2 });
  });
  it('replaces barracks with stables', () => {
    expect('barracks' in BUILDINGS).toBe(false);
    expect(BUILDINGS.stables).toBeDefined();
  });
  it('researches by time, without archery or bronze working', () => {
    expect(Object.keys(TECHS)).not.toContain('archery');
    expect(Object.keys(TECHS)).not.toContain('bronzeWorking');
    expect(TECHS.pottery.time).toBe(60);
  });
  it('has 3-minute days', () => {
    expect(TIME.dayLength).toBe(180);
  });

  it('has no points: no monument, mathematics, philosophy or vp fields', () => {
    expect('monument' in BUILDINGS).toBe(false);
    expect('mathematics' in TECHS).toBe(false);
    expect('philosophy' in TECHS).toBe(false);
    for (const def of [...Object.values(BUILDINGS), ...Object.values(TECHS)]) expect('vp' in def).toBe(false);
  });
  it('makes roads cost ore; settlements house people, only the capital feeds', () => {
    expect(ECONOMY.roadCost).toEqual({ wood: 1, ore: 1 });
    expect(ECONOMY.capitalFeeds).toBe(5);
    expect(ECONOMY.capitalHousing).toBe(10);
    expect(ECONOMY.settlementHousing).toBe(6);
    expect(ECONOMY.settlementCost).toEqual({ food: 10, wood: 10, ore: 10 });
    expect(ECONOMY.startingPopulation).toBe(5);
  });
});
