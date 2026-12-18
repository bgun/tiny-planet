// Quickest routes over the map: each step costs its travel time factor (stepFactor), so units take roads when a
// road is quicker and cut across open land when it isn't.
import { stepFactor } from './logic';
import type { World } from './mapgen';
import type { GameState } from './state';

export interface RouteOptions {
  /** May a route step onto this tile? */
  enter: (tile: number) => boolean;
  /** May a route carry on from this tile (once it's been entered)? Defaults to yes. */
  expand?: (tile: number) => boolean;
  /** Stop as soon as the quickest route to this tile is known. */
  goal?: number;
}

/** Quickest routes from `start`: the previous tile on the quickest route to every tile reached (start maps to -1). */
export const quickestRoutes = (world: World, state: GameState, start: number, opts: RouteOptions): Map<number, number> => {
  const prev = new Map<number, number>([[start, -1]]);
  const cost = new Map<number, number>([[start, 0]]);
  const done = new Set<number>();
  // A small binary heap of [cost, tile].
  const heap: [number, number][] = [[0, start]];
  const push = (item: [number, number]) => {
    heap.push(item);
    for (let i = heap.length - 1; i > 0; ) {
      const parent = (i - 1) >> 1;
      if (heap[parent][0] <= heap[i][0]) break;
      [heap[parent], heap[i]] = [heap[i], heap[parent]];
      i = parent;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ; ) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  while (heap.length) {
    const [c, t] = pop();
    if (done.has(t)) continue;
    done.add(t);
    if (t === opts.goal) break;
    if (t !== start && opts.expand && !opts.expand(t)) continue;
    for (const nb of world.tiles[t].neighbors) {
      if (done.has(nb) || !opts.enter(nb)) continue;
      const next = c + stepFactor(state, t, nb);
      if (next < (cost.get(nb) ?? Infinity) - 1e-9) {
        cost.set(nb, next);
        prev.set(nb, t);
        push([next, nb]);
      }
    }
  }
  return prev;
};

/** The route to `to` from a quickestRoutes result (excluding the start), or null if it wasn't reached. */
export const routeTo = (prev: Map<number, number>, to: number): number[] | null => {
  if (!prev.has(to)) return null;
  const path: number[] = [];
  for (let x = to; prev.get(x) !== -1; x = prev.get(x)!) path.unshift(x);
  return path;
};
