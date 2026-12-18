import { describe, expect, it } from 'vitest';
import { BUILDINGS, RESOURCES, TECHS, UNITS } from '.';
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
    expect(TECHS.philosophy.time).toBe(1200);
    expect(Object.values(TECHS).reduce((t, d) => t + d.time, 0)).toBe(4080);
  });
  it('has 3-minute days', () => {
    expect(TIME.dayLength).toBe(180);
  });
});
