import type { TechDef } from './types';

/**
 * Research one tech at a time; `time` is seconds at the base rate (libraries speed it up). Switching keeps
 * progress. The whole tree takes longer than a game, so you have to choose.
 */
export const TECHS = {
  pottery: { name: 'Pottery', description: 'Upgrade farms to granaries (double food).', time: 60, requires: [] },
  mining: { name: 'Mining', description: 'Upgrade quarries to mines (double ore).', time: 60, requires: [] },
  masonry: { name: 'Masonry', description: 'Unlocks Monument and Fortress walls.', time: 300, requires: [] },
  writing: { name: 'Writing', description: 'Unlocks Library.', time: 360, requires: [], vp: 1 },
  horsebackRiding: { name: 'Horseback Riding', description: 'Unlocks Horseman (with Stables).', time: 480, requires: [] },
  engineering: { name: 'Engineering', description: 'Allows bridges across shallows, and Citadels.', time: 660, requires: ['masonry'] },
  mathematics: { name: 'Mathematics', description: 'Pure prestige.', time: 960, requires: ['writing', 'masonry'], vp: 1 },
  philosophy: { name: 'Philosophy', description: 'Pure prestige.', time: 1200, requires: ['writing'], vp: 2 },
} satisfies Record<string, TechDef>;

export type TechId = keyof typeof TECHS;
