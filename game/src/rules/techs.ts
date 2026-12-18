import type { TechDef } from './types';

/**
 * Research one tech at a time; `time` is research seconds; you make RESEARCH.baseRate a second (libraries add more). Switching keeps
 * progress. The whole tree takes longer than a game, so you have to choose.
 */
export const TECHS = {
  pottery: { name: 'Pottery', description: 'Upgrade farms to granaries (double food).', time: 60, requires: [] },
  mining: { name: 'Mining', description: 'Upgrade quarries to mines (double ore).', time: 60, requires: [] },
  woodFortification: { name: 'Wood Fortification', description: 'Build wooden walls on your hexes.', time: 120, requires: [] },
  masonry: { name: 'Masonry', description: 'Upgrade wooden walls to stone.', time: 300, requires: [] },
  writing: { name: 'Writing', description: 'Unlocks Library.', time: 360, requires: [] },
  horsebackRiding: { name: 'Horseback Riding', description: 'Unlocks Horseman (with Stables).', time: 480, requires: [] },
  engineering: { name: 'Engineering', description: 'Allows bridges across shallows.', time: 660, requires: ['masonry'] },
} satisfies Record<string, TechDef>;

export type TechId = keyof typeof TECHS;
