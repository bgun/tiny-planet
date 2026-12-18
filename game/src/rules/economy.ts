import type { Resources } from './types';

export const ECONOMY = {
  startingResources: { food: 6, wood: 12, ore: 4 } as Resources,
  /** Capital starts with this many people: one is the starting warrior, the rest free villagers. */
  startingPopulation: 5,
  startingUnits: ['warrior'] as const,

  /** Food limit = capitalFeeds + floor(food income / foodPerPop); people are capped by the lower of food and housing. */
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

  /** The capital feeds this many people by itself, so a new game starts exactly at its food limit. Others feed nobody. */
  capitalFeeds: 5,
  /** Housing: the most people (villagers, workers and troops) a player can have, per settlement they own. */
  capitalHousing: 10,
  settlementHousing: 6,

  roadCost: { wood: 1, ore: 1 } as Resources,
  /** Per shallows tile. Bridges are roads on shallows: built one tile at a time, next to your network. */
  bridgeCost: { wood: 3, ore: 2 } as Resources,
  bridgeRequiresTech: 'engineering',
  /** The 2nd settlement's cost; each one after costs settlementCostFactor times the last (10, 25, 63, 157…). */
  settlementCost: { food: 10, wood: 10, ore: 10 } as Resources,
  settlementCostFactor: 2.5,
  /** Minimum tile distance between any two settlements. */
  minSettlementDistance: 3,
};
