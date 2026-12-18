export const VICTORY = {
  perSettlement: 2,
  /** Catan-style bonus for the player with the most units (must be ≥ minUnits, ties = nobody). */
  largestArmy: { minUnits: 3, vp: 2 },
  /** Tech and building VP come from their `vp` fields. Game length is in rules/time.ts. */
};
