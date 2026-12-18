// Research runs continuously on one chosen tech; progress per tech is kept when switching.
import { RESEARCH, TIME, type TechId } from '../rules';
import { log } from './actions';
import { buildingDef, techDef } from './logic';
import type { GameState, PlayerId } from './state';

/** Research seconds gained per second: the base rate, raised by every standing library's bonus. */
export const researchRate = (state: GameState, p: PlayerId) => {
  let rate = 1;
  for (const s of Object.values(state.structures)) {
    if (s.kind === 'building' && s.owner === p && !s.burned && !s.site) rate += buildingDef(s.building).researchBonus ?? 0;
  }
  return rate * RESEARCH.baseRate;
};

/** Seconds of research still needed for `tech` at the player's current rate. */
export const researchLeft = (state: GameState, p: PlayerId, tech: TechId) =>
  Math.max(0, techDef(tech).time - (state.players[p].research[tech] ?? 0)) / researchRate(state, p);

export const advanceResearch = (state: GameState) => {
  for (const player of state.players) {
    const tech = player.researching;
    if (!tech) continue;
    const done = (player.research[tech] ?? 0) + TIME.tick * researchRate(state, player.id);
    player.research[tech] = done;
    if (done + 1e-6 < techDef(tech).time) continue;
    player.techs.push(tech);
    player.researching = null;
    log(state, `${player.name} discovered ${techDef(tech).name}`, player.id);
  }
};
