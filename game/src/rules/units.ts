import type { UnitDef } from './types';

/**
 * Troops train at your settlements and move along roads, bridges, settlements, buildings and fortified hexes.
 * `popCost` population stays tied up while the unit lives.
 * Power: units on the same hex add it up, attacking or defending. Defense comes from places, not units
 *   (see fortifications.ts).
 * Speed: `moves` applies road-to-road only (bridges and buildings count as road). If a unit's turn starts or ends
 *   anywhere else (a settlement or fortified hex), it can move just 1 tile that turn. A stack moves at its
 *   slowest member's speed.
 */
export const UNITS = {
  warrior: { name: 'Warrior', cost: { food: 2, wood: 1 }, popCost: 1, power: 2, moves: 2 },
  archer: { name: 'Archer', cost: { food: 2, wood: 4 }, popCost: 1, power: 3, moves: 2, requiresTech: 'archery' },
  swordsman: {
    name: 'Swordsman',
    cost: { food: 3, ore: 3 },
    popCost: 1,
    power: 4,
    moves: 2,
    requiresTech: 'bronzeWorking',
    requiresBuilding: 'barracks',
  },
  horseman: {
    name: 'Horseman',
    cost: { food: 4, wood: 2 },
    popCost: 1,
    power: 3,
    moves: 4,
    requiresTech: 'horsebackRiding',
    requiresBuilding: 'barracks',
  },
} satisfies Record<string, UnitDef>;

export type UnitId = keyof typeof UNITS;
