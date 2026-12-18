import type { Resources } from './types';

export const ECONOMY = {
  startingResources: { food: 6, wood: 8, ore: 4 } as Resources,
  startingPopulation: 2,
  startingUnits: ['warrior'] as const,

  /** Population cap = floor(food income / foodPerPop). */
  foodPerPop: 1,
  /** Villagers who move from an existing settlement to found a new one. */
  settlementPop: 3,
  /** Disbanding a building, settlement or unit refunds this share of its cost (rounded up). */
  disbandRefund: 0.5,

  /** Every settlement produces this each production beat regardless of terrain. */
  settlementYield: { food: 1, wood: 1, ore: 1 } as Resources,
  /** Extra yield for your capital (the food keeps a new player's population above their starting warrior). */
  capitalBonus: { food: 2 } as Resources,

  roadCost: { wood: 1 } as Resources,
  /** Per shallows tile. Bridges are roads on shallows: built one tile at a time, next to your network. */
  bridgeCost: { wood: 3, ore: 2 } as Resources,
  bridgeRequiresTech: 'engineering',
  settlementCost: { food: 6, wood: 8, ore: 4 } as Resources,
  /** Each settlement you already own makes the next one this much pricier (0.6 = +60% each). */
  settlementCostGrowth: 0.6,
  /** Minimum tile distance between any two settlements. */
  minSettlementDistance: 3,
};
