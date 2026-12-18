// All tunable game rules. Edit the individual files; this just bundles them.
export * from './types';
export { TERRAIN, WORLD } from './terrain';
export { BUILDINGS, type BuildingId } from './buildings';
export { UNITS, type UnitId } from './units';
export { TECHS, type TechId } from './techs';
export { ECONOMY } from './economy';
export { FORTIFICATIONS, FORTIFIED_HEX } from './fortifications';
export { VICTORY } from './victory';
export { CLOUDS, GRASS, PUFFS, TORCHES, VISUALS, WATER } from './visuals';
export { RESEARCH, TIME, WOLVES } from './time';

export const PLAYER_COLORS = ['#ef4444', '#3b82f6'] as const;
