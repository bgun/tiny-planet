import { describe, expect, it } from 'vitest';
import { checkBuilding } from './logic';
import { hexDistances, isWalkable } from './mapgen';
import { landPath, rich, setup } from './testkit';
import type { GameState, Structure } from './state';

const town = (owner: 0 | 1): Structure => ({ kind: 'settlement', owner, capital: false, paid: {}, level: 1, villagers: 3, growth: 0 });

/** A lone road 4+ tiles from every settlement, with a free land tile next to it, joined to the capital by road. */
const remoteRoad = () => {
  const { world, state } = setup();
  const s: GameState = rich(state);
  const cap = world.starts[0];
  const ring = [...hexDistances(world.tiles, cap, 5).entries()];
  for (const [t, d] of ring) {
    if (d !== 4 || !isWalkable(world.tiles[t])) continue;
    const spot = world.tiles[t].neighbors.find(
      (n) => isWalkable(world.tiles[n]) && (hexDistances(world.tiles, cap, 6).get(n) ?? 0) >= 4,
    );
    if (spot === undefined) continue;
    const path = landPath(world, cap, t);
    if (path.includes(spot) || path.length !== 5) continue;
    for (const r of path.slice(1)) s.structures[r] = { kind: 'road' };
    return { world, s, road: t, spot };
  }
  throw new Error('no remote road');
};

describe('building placement', () => {
  it('allows a building next to any road, far from settlements', () => {
    const { world, s, spot } = remoteRoad();
    expect(checkBuilding(world, s, 0, spot, 'farm')).toBeNull();
  });

  it('needs a road, building or settlement next to it', () => {
    const { world, s, road, spot } = remoteRoad();
    for (const n of world.tiles[spot].neighbors) delete s.structures[n];
    void road;
    expect(checkBuilding(world, s, 0, spot, 'farm')?.reason).toBe('Must be next to a road');
  });

  it('allows one library per settlement you own', () => {
    const { world, s } = remoteRoad();
    s.players[0].techs.push('writing');
    const cap = world.starts[0];
    const [a, b] = world.tiles[cap].neighbors.filter((t) => isWalkable(world.tiles[t]) && !s.structures[t]);
    s.structures[a] = { kind: 'building', owner: 0, building: 'library' };
    expect(checkBuilding(world, s, 0, b, 'library')?.reason).toBe('One per settlement you own');
    const other = [...hexDistances(world.tiles, cap, 5).entries()].find(([t, d]) => d === 5 && isWalkable(world.tiles[t]))![0];
    s.structures[other] = town(0);
    expect(checkBuilding(world, s, 0, b, 'library')).toBeNull();
  });
});
