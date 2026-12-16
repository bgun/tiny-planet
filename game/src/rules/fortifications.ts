import type { FortificationDef, Resources } from './types';

/**
 * Settlement fortification levels. Every settlement starts at level 1 and can be upgraded one level at a time.
 * The level's `defense` is added ONCE to the combined power of whoever defends the settlement (or fights alone
 * if it's empty: walls can't be destroyed, but an attacker must win a round against them to capture it).
 */
export const FORTIFICATIONS: FortificationDef[] = [
  { name: 'Settlement', defense: 1, cost: {}, model: 'settlement_1' },
  { name: 'Stronghold', defense: 2, cost: { wood: 4, ore: 4 }, model: 'settlement_2' },
  { name: 'Fortress', defense: 3, cost: { wood: 6, ore: 8 }, requiresTech: 'masonry', model: 'settlement_3' },
  { name: 'Citadel', defense: 4, cost: { wood: 6, ore: 14 }, requiresTech: 'engineering', vp: 1, model: 'settlement_4' },
];

/** Fortifying a hex next to your settlement: walls that help whoever of yours defends it. */
export const FORTIFIED_HEX = {
  defense: 1,
  cost: { wood: 2, ore: 3 } as Resources,
  /** The neighboring settlement must be at least this level (2 = Stronghold). */
  minSettlementLevel: 2,
};
