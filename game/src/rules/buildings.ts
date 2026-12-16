import type { BuildingDef } from './types';

/**
 * Buildings go on an empty tile (or a road) next to one of your settlements, including mountains.
 * Each ties up `ECONOMY.buildingPop` population while it stands. Buildings work as roads.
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
    description: 'Science.',
    cost: { wood: 5, ore: 6 },
    produces: { science: 2 },
    requiresTech: 'writing',
    vp: 1,
  },
  barracks: {
    maxPerSettlement: 1,
    name: 'Barracks',
    description: 'Required for advanced troops.',
    cost: { wood: 6, ore: 4 },
    produces: {},
  },
  monument: {
    maxPerSettlement: 1,
    name: 'Monument',
    description: 'Worth victory points.',
    cost: { ore: 20 },
    produces: {},
    requiresTech: 'masonry',
    vp: 2,
  },
} satisfies Record<string, BuildingDef>;

export type BuildingId = keyof typeof BUILDINGS;
