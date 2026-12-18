// Fires: a wolf or rival unit standing on an undefended building burns it down after WOLVES.burnTime seconds.
import { WOLVES } from '../rules';
import { log, say } from './actions';
import { buildingDef } from './logic';
import type { World } from './mapgen';
import { isDark } from './sun';
import type { GameState, PlayerId } from './state';

export const startBurn = (state: GameState, tile: number, by: PlayerId | 'wolf') => {
  const s = state.structures[tile];
  if (s?.kind !== 'building' || s.burned || s.burning) return;
  s.burning = { by, since: state.time };
};

/** Is the arsonist still there and the owner still absent? */
const stillBurning = (world: World, state: GameState, tile: number, by: PlayerId | 'wolf', owner: PlayerId) => {
  if (state.units.some((u) => u.tile === tile && u.owner === owner)) return false;
  // A wolf's fire goes out when day hides it.
  if (by === 'wolf') return isDark(world.tiles[tile], state.time, state.sunPhase) && state.wolves.some((w) => w.tile === tile && !w.fleeing);
  // Only troops standing there keep a fire going: walking off (or past) puts it out.
  return state.units.some((u) => u.tile === tile && u.owner === by && !u.path.length);
};

/** 3+ wolves on an undefended settlement tear it down after WOLVES.packBurnTime; it's left as a plain road. */
const advanceRavaging = (world: World, state: GameState) => {
  for (const [key, s] of Object.entries(state.structures)) {
    if (s.kind !== 'settlement') continue;
    const tile = Number(key);
    // Wolves only act in the dark: at dawn a pack is hidden and the attack stops.
    const dark = isDark(world.tiles[tile], state.time, state.sunPhase);
    const pack = dark ? state.wolves.filter((w) => w.tile === tile && !w.fleeing).length : 0;
    const guarded = state.units.some((u) => u.tile === tile && u.owner === s.owner);
    if (pack < 3 || guarded) {
      delete s.ravaging;
      continue;
    }
    s.ravaging ??= { since: state.time };
    if (state.time - s.ravaging.since + 1e-6 < WOLVES.packBurnTime) continue;
    state.structures[tile] = { kind: 'road' };
    state.lastLoss[s.owner] = 'wolves';
    const owner = state.players[s.owner].name;
    log(state, `Wolves destroyed ${owner === 'You' ? 'your' : `${owner}'s`} ${s.capital ? 'capital' : 'settlement'}`, s.owner);
    say(state, tile, 'Destroyed!');
  }
};

export const advanceBurns = (world: World, state: GameState) => {
  advanceRavaging(world, state);
  // Troops standing on a rival building set it alight (whenever they came to a stop there).
  for (const u of state.units) {
    if (u.path.length) continue;
    const b = state.structures[u.tile];
    if (b?.kind === 'building' && b.owner !== u.owner) startBurn(state, u.tile, u.owner);
  }
  for (const [key, s] of Object.entries(state.structures)) {
    if (s.kind !== 'building' || !s.burning) continue;
    if (!stillBurning(world, state, Number(key), s.burning.by, s.owner)) {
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
    say(state, Number(key), 'Burned down!');
  }
};
