// Buildings make their goods one item at a time: a farm making 3 food a minute finishes one every 20 s.
// Over a minute that adds up to the building's income (see `incomeSources`), just paid out item by item.
import { RESOURCES, TIME, type Resource } from '../rules';
import { log, say } from './actions';
import { buildingDef, buildingOutput, isFelled } from './logic';
import type { World } from './mapgen';
import type { GameState, PlayerId } from './state';

/** A player's best bonus per resource (e.g. 0.25 = +25%) from the buildings they own. */
const bonusesOf = (state: GameState, p: PlayerId) => {
  const best: Partial<Record<Resource, number>> = {};
  for (const s of Object.values(state.structures)) {
    if (s.kind !== 'building' || s.owner !== p || s.burned || s.site) continue;
    for (const r of RESOURCES) best[r] = Math.max(best[r] ?? 0, buildingDef(s.building).modifiers?.[r] ?? 0);
  }
  return best;
};

/** What the building on `tile` makes and how many a minute (TIME.beat), or null if it makes nothing. */
export const buildingRate = (world: World, state: GameState, tile: number, bonus?: Partial<Record<Resource, number>>) => {
  const s = state.structures[tile];
  if (s?.kind !== 'building') return null;
  bonus ??= bonusesOf(state, s.owner);
  const out = buildingOutput(world, tile, s.building, state);
  const resource = RESOURCES.find((r) => out[r] > 0);
  return resource ? { resource, perBeat: out[resource] * (1 + (bonus[resource] ?? 0)) } : null;
};

/** One log taken from a forest; the last one leaves stumps. */
const cutWood = (world: World, state: GameState, tile: number) => {
  state.woodCut[tile] = (state.woodCut[tile] ?? 0) + 1;
  if (!isFelled(world, state, tile)) return;
  const s = state.structures[tile];
  say(state, tile, 'Forest cut down!');
  if (s?.kind === 'building') {
    delete s.making;
    log(state, `${state.players[s.owner].name === 'You' ? 'Your' : `${state.players[s.owner].name}'s`} forest is cut down`, s.owner);
  }
};

/** Working buildings (built, not burned, not on fire) move toward their next item, and deliver it when done. */
export const advanceProduction = (world: World, state: GameState) => {
  const bonus = [bonusesOf(state, 0), bonusesOf(state, 1)];
  for (const [key, s] of Object.entries(state.structures)) {
    if (s.kind !== 'building' || s.burned || s.site || s.burning) continue;
    const rate = buildingRate(world, state, Number(key), bonus[s.owner]);
    if (!rate) continue;
    s.making = (s.making ?? 0) + (TIME.tick * rate.perBeat) / TIME.beat;
    while (s.making + 1e-9 >= 1) {
      s.making = Math.max(0, s.making - 1);
      state.players[s.owner].resources[rate.resource] += 1;
      s.madeAt = state.time;
      if (rate.resource === 'wood' && world.tiles[Number(key)].terrain === 'forest') cutWood(world, state, Number(key));
      if (!buildingRate(world, state, Number(key))) break;
    }
  }
};
