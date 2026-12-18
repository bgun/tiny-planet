import { describe, expect, it } from 'vitest';
import { BUILDINGS, ECONOMY, FORTIFICATIONS, RESOURCES, TECHS, UNITS } from '.';
import { TIME } from './time';

describe('rule tables', () => {
  it('has only food, wood and ore', () => {
    expect([...RESOURCES]).toEqual(['food', 'wood', 'ore']);
  });
  it('has warriors and horsemen only, horsemen 3x stronger and twice as fast', () => {
    expect(Object.keys(UNITS)).toEqual(['warrior', 'horseman']);
    expect(UNITS.horseman.power).toBe(3 * UNITS.warrior.power);
    expect(UNITS.warrior.speed).toBe(6);
    expect(UNITS.horseman.speed).toBe(12);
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
    for (const def of [...Object.values(BUILDINGS), ...Object.values(TECHS), ...FORTIFICATIONS]) expect('vp' in def).toBe(false);
  });
  it('makes roads cost ore and settlements feed 3', () => {
    expect(ECONOMY.roadCost).toEqual({ wood: 1, ore: 1 });
    expect(ECONOMY.settlementFeeds).toBe(3);
    expect(ECONOMY.startingPopulation).toBe(5);
  });
});
