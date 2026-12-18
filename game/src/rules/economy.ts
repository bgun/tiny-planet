import type { Resources } from './types';

export const ECONOMY = {
  startingResources: { food: 6, wood: 12, ore: 4 } as Resources,
  /** Capital starts with this many people: one is the starting warrior, the rest free villagers. */
  startingPopulation: 5,
  startingUnits: ['warrior'] as const,

  /** Population cap = floor(food income / foodPerPop). */
  foodPerPop: 1,
  /** Seconds for a settlement to grow one villager (while food allows). Separate from the harvest timer. */
  growthSeconds: 30,
  /** Spare food speeds growth: +20% per spare food beyond the first, up to 3× (one villager every 10 s). */
  growthBoostPerSpareFood: 0.2,
  maxGrowthBoost: 3,
  /** Villagers walk to new building sites at this many tiles a minute (on roads), then build for buildSeconds. */
  villagerSpeed: 8,
  buildSeconds: 10,
  /** Villagers who move from an existing settlement to found a new one. */
  settlementPop: 3,
  /** Disbanding a building, settlement or unit refunds this share of its cost (rounded up). */
  disbandRefund: 0.5,

  /** Each settlement feeds this many people by itself (raises the food limit; it isn't a resource). */
  settlementFeeds: 3,
  /** The capital feeds this many more, so a new game starts exactly at its food limit. */
  capitalFeedsExtra: 2,

  roadCost: { wood: 1, ore: 1 } as Resources,
  /** Per shallows tile. Bridges are roads on shallows: built one tile at a time, next to your network. */
  bridgeCost: { wood: 3, ore: 2 } as Resources,
  bridgeRequiresTech: 'engineering',
  settlementCost: { food: 6, wood: 8, ore: 4 } as Resources,
  /** Each settlement you already own makes the next one this much pricier (0.6 = +60% each). */
  settlementCostGrowth: 0.6,
  /** Minimum tile distance between any two settlements. */
  minSettlementDistance: 3,
};
