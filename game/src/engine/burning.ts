// Fires: a wolf or rival unit standing on an undefended building burns it down after WOLVES.burnTime seconds.
import { WOLVES } from '../rules';
import { log } from './actions';
import { buildingDef } from './logic';
import type { World } from './mapgen';
import type { GameState, PlayerId } from './state';

export const startBurn = (state: GameState, tile: number, by: PlayerId | 'wolf') => {
  const s = state.structures[tile];
  if (s?.kind !== 'building' || s.burned || s.burning) return;
  s.burning = { by, since: state.time };
};

/** Is the arsonist still there and the owner still absent? */
const stillBurning = (state: GameState, tile: number, by: PlayerId | 'wolf', owner: PlayerId) => {
  if (state.units.some((u) => u.tile === tile && u.owner === owner)) return false;
  if (by === 'wolf') return state.wolves.some((w) => w.tile === tile && !w.fleeing);
  // Only troops standing there keep a fire going: walking off (or past) puts it out.
  return state.units.some((u) => u.tile === tile && u.owner === by && !u.path.length);
};

export const advanceBurns = (_world: World, state: GameState) => {
  // Troops standing on a rival building set it alight (whenever they came to a stop there).
  for (const u of state.units) {
    if (u.path.length) continue;
    const b = state.structures[u.tile];
    if (b?.kind === 'building' && b.owner !== u.owner) startBurn(state, u.tile, u.owner);
  }
  for (const [key, s] of Object.entries(state.structures)) {
    if (s.kind !== 'building' || !s.burning) continue;
    if (!stillBurning(state, Number(key), s.burning.by, s.owner)) {
      delete s.burning;
      continue;
    }
    if (state.time - s.burning.since + 1e-6 < WOLVES.burnTime) continue;
    const by = s.burning.by;
    delete s.burning;
    s.burned = true;
    s.burnedAt = state.time;
    // A site (or restoration) burning down loses its builder too.
    delete s.site;
    const who = by === 'wolf' ? 'Wolves' : state.players[by].name;
    const owner = state.players[s.owner].name;
    // "You" is the human player's name vs the AI: "your Farm", not "You's Farm".
    const whose = owner === 'You' ? 'your' : `${owner}'s`;
    log(state, `${who} burned ${whose} ${buildingDef(s.building).name}`, s.owner);
  }
};
