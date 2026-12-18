import { describe, expect, it } from 'vitest';
import { FOREST_WOOD } from '../rules';
import { buildingOutput, forestWood, income, isFelled } from './logic';
import { buildingRate } from './production';
import type { GameState } from './state';
import { findTile, runFor, setup } from './testkit';

/** Player 0 with one lumber camp on a forest tile (no wolves). */
const withCamp = () => {
  const { world, state } = setup();
  const tile = findTile(world, (id) => world.tiles[id].terrain === 'forest' && !state.structures[id])!;
  const s: GameState = structuredClone(state);
  s.structures[tile] = { kind: 'building', owner: 0, building: 'lumberCamp' };
  s.wolves = [];
  return { world, s, tile };
};

describe('forests', () => {
  it('hold 6–8 minutes of a forest camp’s wood', () => {
    const { world } = setup();
    const forests = world.tiles.filter((t) => t.terrain === 'forest').map((t) => forestWood(t.id));
    expect(Math.min(...forests)).toBeGreaterThanOrEqual(FOREST_WOOD.min);
    expect(Math.max(...forests)).toBeLessThanOrEqual(FOREST_WOOD.max);
    expect(FOREST_WOOD.min).toBe(36);
    expect(FOREST_WOOD.max).toBe(48);
    expect(new Set(forests).size).toBeGreaterThan(3);
  });

  it('are cut down to stumps once their wood is used up, and the camp stops', () => {
    const { world, s, tile } = withCamp();
    s.woodCut[tile] = forestWood(tile) - 1;
    const wood = s.players[0].resources.wood;
    const after = runFor(world, s, 10);
    expect(after.players[0].resources.wood).toBe(wood + 1);
    expect(isFelled(world, after, tile)).toBe(true);
    expect(buildingOutput(world, tile, 'lumberCamp', after).wood).toBe(0);
    expect(buildingRate(world, after, tile)).toBeNull();
    expect(income(world, after, 0).wood).toBe(0);
    expect(after.bubbles.some((b) => b.tile === tile && b.text === 'Forest cut down!')).toBe(true);
  });

  it('count every log a camp makes there', () => {
    const { world, s, tile } = withCamp();
    expect(runFor(world, s, 10.1).woodCut[tile]).toBe(3);
  });

  it('still suit a farm once felled', () => {
    const { world, s, tile } = withCamp();
    s.woodCut[tile] = forestWood(tile);
    expect(buildingOutput(world, tile, 'farm', s).food).toBe(buildingOutput(world, tile, 'farm').food);
  });
});
