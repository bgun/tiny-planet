import type { Resources } from './types';

/** Every settlement gives its owner's defenders this much, added once to the defending stack's power. */
export const SETTLEMENT_DEFENSE = 1;

/**
 * Walls go on a hex (alone or with a road, building or settlement on it). Enemy troops can't step onto one: they wait
 * beside it and wear it down (`breakSeconds` for one unit; each extra unit speeds that up), fighting any defenders on
 * it first. Wolves never enter a wall hex. The owner's units on it get `defense` (on top of a settlement's).
 * Stone is an upgrade of a wooden wall; `cost` is what that step costs.
 */
export const WALLS = {
  wood: { name: 'Wooden wall', cost: { wood: 3 } as Resources, defense: 1, breakSeconds: 15, requiresTech: 'woodFortification' },
  stone: { name: 'Stone wall', cost: { wood: 2, ore: 4 } as Resources, defense: 2, breakSeconds: 40, requiresTech: 'masonry' },
};

export type WallMaterial = keyof typeof WALLS;
