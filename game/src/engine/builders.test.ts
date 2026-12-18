import { describe, expect, it } from 'vitest';
import { ECONOMY } from '../rules';
import { income } from './logic';
import { totalPop } from './population';
import { act, roadOut, runFor } from './testkit';
import type { GameState } from './state';

const site = (s: GameState, tile: number) => {
  const b = s.structures[tile];
  if (b?.kind !== 'building') throw new Error('no building');
  return b;
};
const villagers = (s: GameState, tile: number) => (s.structures[tile] as { villagers: number }).villagers;

/** A farm site next to the road, `dist` road tiles out from the capital (path[dist] is the road tile beside it). */
const farmAt = (dist: number) => {
  const { world, s, path } = roadOut();
  for (const r of Object.keys(s.players[0].resources) as (keyof typeof s.players[0]['resources'])[]) s.players[0].resources[r] = 50;
  const cap = path[0];
  (s.structures[cap] as { villagers: number }).villagers = 3;
  // The first road tile at least `dist` out with free land beside it.
  for (let at = dist; at < path.length; at++) {
    const spot = world.tiles[path[at]].neighbors.find(
      (t) => !s.structures[t] && ['plains', 'desert', 'forest'].includes(world.tiles[t].terrain) && !path.includes(t),
    );
    if (spot !== undefined) return { world, s, path, cap, spot, at };
  }
  throw new Error('no farm spot');
};

describe('villagers walk out to build', () => {
  it('starts as a building site that produces nothing', () => {
    const { world, s, spot, cap } = farmAt(3);
    const food = income(world, s, 0).food;
    const b = act(world, s, 0, { type: 'buildBuilding', tile: spot, building: 'farm' });
    expect(site(b, spot).site).toBeDefined();
    expect(income(world, b, 0).food).toBe(food);
    expect(villagers(b, cap)).toBe(2);
    expect(b.workers).toHaveLength(1);
    expect(totalPop(b, 0)).toBe(totalPop(s, 0));
  });

  it('takes the walk plus 10 s to finish, so far sites take longer', () => {
    const walkStep = 60 / ECONOMY.villagerSpeed;
    // Out of the capital (an off-road step, ×2), then 3 road steps (the site itself counts as road).
    const { world, s, spot, at } = farmAt(3);
    const b = act(world, s, 0, { type: 'buildBuilding', tile: spot, building: 'farm' });
    const walk = walkStep * (at + 2);
    expect(site(runFor(world, b, walk + 9.8), spot).site).toBeDefined();
    const done = runFor(world, b, walk + 10.3);
    expect(site(done, spot).site).toBeUndefined();
    expect(done.workers).toHaveLength(0);
    expect(income(world, done, 0).food).toBeGreaterThan(income(world, s, 0).food);
  });

  it('sends the villager home if the site is disbanded on the way', () => {
    const { world, s, spot, cap } = farmAt(4);
    let b = act(world, s, 0, { type: 'buildBuilding', tile: spot, building: 'farm' });
    b = runFor(world, b, 5);
    b = act(world, b, 0, { type: 'disband', tile: spot });
    b = runFor(world, b, 60);
    expect(b.workers).toHaveLength(0);
    expect(villagers(b, cap)).toBeGreaterThanOrEqual(3);
  });

  it('restoring a burned building also walks and takes 10 s', () => {
    const { world, s, path } = farmAt(2);
    s.structures[path[1]] = { kind: 'building', owner: 0, building: 'farm', burned: true, burnedAt: 0 };
    const r = act(world, s, 0, { type: 'restore', tile: path[1] });
    expect(site(r, path[1]).burned).toBe(true);
    expect(site(runFor(world, r, 9), path[1]).burned).toBe(true);
    const done = runFor(world, r, 60 / ECONOMY.villagerSpeed * 2 + 10.3);
    expect(site(done, path[1]).burned).toBeFalsy();
    expect(site(done, path[1]).site).toBeUndefined();
  });
});
