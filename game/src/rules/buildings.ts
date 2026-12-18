import type { BuildingDef } from './types';

/**
 * Buildings go on an empty tile (or a road) next to any road, building or settlement, including mountains.
 * Each takes one villager from the nearest settlement by road; wolves and enemy troops can burn it. Buildings work as roads.
 * Output = produces × terrainMultiplier[tile terrain] (missing terrain = ×1, 0 = useless there).
 *
 * Each building's 3D model is models/buildings.blend → game/public/models/<id>.glb.
 *
 * Upgrades (`upgradeOf`) aren't placed fresh: they replace that building in place once their tech is known.
 */
export const BUILDINGS = {
  farm: {
    name: 'Farm',
    description: 'Food: 3 on plains, 2 elsewhere.',
    cost: { wood: 4 },
    produces: { food: 2 },
    terrainMultiplier: { plains: 1.5, mountain: 0 },
  },
  granary: {
    upgradeOf: 'farm',
    name: 'Granary',
    description: 'Upgraded farm: double food.',
    cost: { wood: 5, ore: 3 },
    produces: { food: 4 },
    terrainMultiplier: { plains: 1.5, mountain: 0 },
    requiresTech: 'pottery',
  },
  lumberCamp: {
    name: 'Lumber Camp',
    description: 'Wood. Best in forests.',
    cost: { food: 3 },
    produces: { wood: 2 },
    terrainMultiplier: { forest: 3, plains: 0.5, desert: 0, mountain: 0 },
  },
  quarry: {
    name: 'Quarry',
    description: 'Ore: 2 on mountains, 1 elsewhere.',
    cost: { wood: 5 },
    produces: { ore: 1 },
    terrainMultiplier: { mountain: 2 },
  },
  mine: {
    upgradeOf: 'quarry',
    name: 'Mine',
    description: 'Upgraded quarry: double ore.',
    cost: { wood: 6, ore: 2 },
    produces: { ore: 2 },
    terrainMultiplier: { mountain: 2 },
    requiresTech: 'mining',
  },
  library: {
    maxPerSettlement: 1,
    name: 'Library',
    description: 'Research 25% faster.',
    cost: { wood: 5, ore: 6 },
    produces: {},
    researchBonus: 0.25,
    requiresTech: 'writing',
  },
  stables: {
    maxPerSettlement: 1,
    name: 'Stables',
    description: 'Needed to train horsemen.',
    model: 'barracks',
    cost: { wood: 6, ore: 4 },
    produces: {},
  },
} satisfies Record<string, BuildingDef>;

export type BuildingId = keyof typeof BUILDINGS;

/**
 * Wood in each forest hex: 6–8 minutes of a forest lumber camp (6 a minute), fixed per hex. Once a camp has taken it
 * all the forest is cut down to stumps: the hex stays forest (dark green, farms do as before) but makes no more wood.
 */
export const FOREST_WOOD = { min: 36, max: 48 };
