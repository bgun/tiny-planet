import type { TechDef } from './types';

export const TECHS = {
  pottery: { name: 'Pottery', description: 'Upgrade farms to granaries (double food).', cost: 8, requires: [] },
  mining: { name: 'Mining', description: 'Upgrade quarries to mines (double ore).', cost: 8, requires: [] },
  archery: { name: 'Archery', description: 'Unlocks Archer.', cost: 8, requires: [] },
  masonry: { name: 'Masonry', description: 'Unlocks Monument.', cost: 10, requires: [] },
  writing: { name: 'Writing', description: 'Unlocks Library.', cost: 12, requires: [], vp: 1 },
  horsebackRiding: { name: 'Horseback Riding', description: 'Unlocks Horseman.', cost: 12, requires: [] },
  bronzeWorking: { name: 'Bronze Working', description: 'Unlocks Swordsman.', cost: 14, requires: ['mining'] },
  engineering: { name: 'Engineering', description: 'Allows bridges across shallows.', cost: 14, requires: ['masonry'] },
  mathematics: { name: 'Mathematics', description: 'Pure prestige.', cost: 24, requires: ['writing', 'masonry'], vp: 1 },
  philosophy: { name: 'Philosophy', description: 'Pure prestige.', cost: 30, requires: ['writing'], vp: 2 },
} satisfies Record<string, TechDef>;

export type TechId = keyof typeof TECHS;
