// All tunable game rules. Edit the individual files; this just bundles them.
export * from './types';
export { TERRAIN, WORLD } from './terrain';
export { BUILDINGS, FOREST_WOOD, type BuildingId } from './buildings';
export { UNITS, type UnitId } from './units';
export { TECHS, type TechId } from './techs';
export { ECONOMY } from './economy';
export { SETTLEMENT_DEFENSE, WALLS, type WallMaterial } from './fortifications';
export { CLOUDS, GRASS, PUFFS, TORCHES, VISUALS, WATER } from './visuals';
export { RESEARCH, TIME, WOLVES } from './time';

export const PLAYER_COLORS = ['#ef4444', '#3b82f6'] as const;
