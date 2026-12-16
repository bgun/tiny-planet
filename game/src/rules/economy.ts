import type { Resources } from './types';

export const ECONOMY = {
  startingResources: { food: 6, wood: 8, ore: 4, science: 0 } as Resources,
  startingPopulation: 2,
  startingUnits: ['warrior'] as const,

  /** Population cap = floor(food income / foodPerPop). */
  foodPerPop: 1,
  /** Each turn, population grows by this much per settlement you own (capital included), up to the cap. */
  popGrowthPerSettlement: 1,
  /** If population is over the cap (food fell), it shrinks by this much per turn. */
  popShrinkPerTurn: 1,
  /**
   * Population tied up for as long as the thing exists (freed when it's disbanded, destroyed or captured).
   * Units use their own `popCost`. The capital is free.
   */
  settlementPop: 3,
  buildingPop: 1,
  /** Disbanding a building, settlement or unit refunds this share of its cost (rounded up). */
  disbandRefund: 0.5,

  /** Every settlement produces this per turn regardless of terrain. */
  settlementYield: { food: 1, wood: 1, ore: 1, science: 2 } as Resources,
  /** Extra yield for your capital (the food keeps a new player's population above their starting warrior). */
  capitalBonus: { food: 2, science: 1 } as Resources,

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
