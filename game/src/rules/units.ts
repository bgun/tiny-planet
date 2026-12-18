import type { UnitDef } from './types';

/**
 * Troops train at your settlements, using one of that settlement's villagers, and travel along roads, bridges,
 * settlements, buildings and fortified hexes.
 * Speed: tiles per minute road-to-road. A step that starts or ends anywhere else (a settlement or fortified hex)
 *   takes TIME.offRoadFactor times as long. A stack travels at its slowest member's speed.
 * Power: battles are one-on-one duels, strongest first; a unit wins with chance power / (power + rival power).
 */
export const UNITS = {
  warrior: { name: 'Warrior', cost: { food: 2, wood: 1 }, popCost: 1, power: 1, speed: 6 },
  horseman: {
    name: 'Horseman',
    cost: { food: 4, wood: 2 },
    popCost: 1,
    power: 3,
    speed: 12,
    requiresTech: 'horsebackRiding',
    requiresBuilding: 'stables',
  },
} satisfies Record<string, UnitDef>;

export type UnitId = keyof typeof UNITS;
