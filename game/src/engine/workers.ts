// Villagers walking out to build: from the nearest settlement along the roads to a building site, then building it.
import { ECONOMY, TIME } from '../rules';
import { say } from './actions';
import type { World } from './mapgen';
import { findPath, stepSeconds } from './movement';
import { returnVillager } from './population';
import type { GameState, PlayerId } from './state';

/** Send a villager from settlement `from` to the site on `site`. */
export const sendWorker = (world: World, state: GameState, owner: PlayerId, from: number, site: number) => {
  const path = findPath(world, state, from, site, owner) ?? [site];
  state.workers.push({
    id: state.nextWorkerId++,
    owner,
    tile: from,
    path,
    progress: 0,
    stepTime: stepSeconds(state, from, path[0], ECONOMY.villagerSpeed),
    site,
  });
};

/** Is `tile` still a site of `owner` waiting for its villager? */
const waitingSite = (state: GameState, owner: PlayerId, tile: number) => {
  const s = state.structures[tile];
  return s?.kind === 'building' && s.owner === owner && s.site && !s.site.arrived ? s : null;
};

export const advanceWorkers = (world: World, state: GameState) => {
  for (const w of [...state.workers]) {
    const done = () => (state.workers = state.workers.filter((x) => x.id !== w.id));
    // The site is gone (disbanded, burned, captured): go home.
    if (!waitingSite(state, w.owner, w.site)) {
      returnVillager(world, state, w.owner, w.tile);
      done();
      continue;
    }
    w.progress += TIME.tick / w.stepTime;
    if (w.progress < 1 - 1e-6) continue;
    const spare = Math.max(0, w.progress - 1) * w.stepTime;
    w.tile = w.path.shift()!;
    w.progress = 0;
    if (w.path.length) {
      w.stepTime = stepSeconds(state, w.tile, w.path[0], ECONOMY.villagerSpeed);
      // Leftover time carries into the next step (short road steps don't round up to whole ticks).
      w.progress = spare / w.stepTime;
      continue;
    }
    waitingSite(state, w.owner, w.site)!.site!.arrived = true;
    done();
  }
  // Sites with their villager on hand get built.
  for (const [key, s] of Object.entries(state.structures)) {
    if (s.kind !== 'building' || !s.site?.arrived) continue;
    s.site.left -= TIME.tick;
    if (s.site.left > 1e-6) continue;
    delete s.site;
    say(state, Number(key), 'Built!');
    if (s.burned) {
      delete s.burned;
      delete s.burnedAt;
    }
  }
};
