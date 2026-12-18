import { TERRAIN, WORLD, type TerrainId } from '../rules';
import { buildHexSphere, type SphereTile, type Vec3 } from './hexsphere';
import { makeRng, type Rng } from './rng';

export interface Tile extends SphereTile {
  terrain: TerrainId;
  elevation: number;
}

export interface World {
  /** The seed that was requested; the map is fully determined by (seed, n). */
  seed: number;
  n: number;
  tiles: Tile[];
  /** Capital tiles for player 0 and 1. */
  starts: [number, number];
}

// --- Seeded 3D value noise -------------------------------------------------

const makeNoise3 = (rng: Rng) => {
  const perm = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = rng.int(i + 1);
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  const values = Array.from({ length: 256 }, () => rng.next() * 2 - 1);
  const hash = (x: number, y: number, z: number) => perm[(perm[(perm[x & 255] + y) & 255] + z) & 255];
  const fade = (t: number) => t * t * (3 - 2 * t);
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

  const noise = (x: number, y: number, z: number) => {
    const [xi, yi, zi] = [Math.floor(x), Math.floor(y), Math.floor(z)];
    const [u, v, w] = [fade(x - xi), fade(y - yi), fade(z - zi)];
    const c = (dx: number, dy: number, dz: number) => values[hash(xi + dx, yi + dy, zi + dz)];
    return lerp(
      lerp(lerp(c(0, 0, 0), c(1, 0, 0), u), lerp(c(0, 1, 0), c(1, 1, 0), u), v),
      lerp(lerp(c(0, 0, 1), c(1, 0, 1), u), lerp(c(0, 1, 1), c(1, 1, 1), u), v),
      w,
    );
  };

  const offset: Vec3 = [rng.next() * 100, rng.next() * 100, rng.next() * 100];
  return (p: Vec3, frequency: number, octaves = 4) => {
    let sum = 0;
    let amp = 1;
    let freq = frequency;
    let norm = 0;
    for (let o = 0; o < octaves; o++) {
      sum += amp * noise(p[0] * freq + offset[0], p[1] * freq + offset[1], p[2] * freq + offset[2]);
      norm += amp;
      amp *= 0.5;
      freq *= 2;
    }
    return sum / norm;
  };
};

// --- Helpers ---------------------------------------------------------------

/** Value at the given quantile (0..1) of a list. */
const quantile = (values: number[], q: number) => {
  if (values.length === 0) return Infinity;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
};

/** Land you can put roads on (not water, ice or mountains). */
export const isWalkable = (t: Tile) => TERRAIN[t.terrain].transport === 'road';

/** BFS distances over walkable tiles from `from`. Unreachable = -1. */
export const walkDistances = (tiles: Tile[], from: number): number[] => {
  const dist = new Array<number>(tiles.length).fill(-1);
  dist[from] = 0;
  const queue = [from];
  for (let qi = 0; qi < queue.length; qi++) {
    const cur = queue[qi];
    for (const nb of tiles[cur].neighbors) {
      if (dist[nb] === -1 && isWalkable(tiles[nb])) {
        dist[nb] = dist[cur] + 1;
        queue.push(nb);
      }
    }
  }
  return dist;
};

/** Plain hex-hop distance ignoring terrain. */
export const hexDistances = (tiles: Tile[], from: number, maxDist = Infinity): Map<number, number> => {
  const dist = new Map<number, number>([[from, 0]]);
  const queue = [from];
  for (let qi = 0; qi < queue.length; qi++) {
    const cur = queue[qi];
    const d = dist.get(cur)!;
    if (d >= maxDist) continue;
    for (const nb of tiles[cur].neighbors) {
      if (!dist.has(nb)) {
        dist.set(nb, d + 1);
        queue.push(nb);
      }
    }
  }
  return dist;
};

const largestWalkableComponent = (tiles: Tile[]): number[] => {
  const seen = new Set<number>();
  let best: number[] = [];
  for (const t of tiles) {
    if (seen.has(t.id) || !isWalkable(t)) continue;
    const dist = walkDistances(tiles, t.id);
    const comp = tiles.filter((x) => dist[x.id] >= 0).map((x) => x.id);
    comp.forEach((id) => seen.add(id));
    if (comp.length > best.length) best = comp;
  }
  return best;
};

// --- Generation ------------------------------------------------------------

const sphereCache = new Map<number, SphereTile[]>();
const sphere = (n: number) => {
  if (!sphereCache.has(n)) sphereCache.set(n, buildHexSphere(n));
  return sphereCache.get(n)!;
};

/** Tiles within the polar caps (by latitude, ±y), covering `iceCapFraction` of tiles at each pole. */
const polarIce = (base: SphereTile[]): Set<number> => {
  const ys = base.map((t) => t.center[1]);
  const top = quantile(ys, 1 - WORLD.iceCapFraction);
  const bottom = quantile(ys, WORLD.iceCapFraction);
  return new Set(base.filter((t) => t.center[1] >= top || t.center[1] <= bottom).map((t) => t.id));
};

const assignTerrain = (base: SphereTile[], rng: Rng): Tile[] => {
  const elevationNoise = makeNoise3(rng);
  const moistureNoise = makeNoise3(rng);
  const elevation = base.map((t) => elevationNoise(t.center, WORLD.continentScale));
  const moisture = base.map((t) => moistureNoise(t.center, 2.2, 3));
  const ice = polarIce(base);

  // Ocean/land/biome fractions apply to the non-ice part of the planet.
  const open = base.filter((t) => !ice.has(t.id));
  const seaLevel = quantile(open.map((t) => elevation[t.id]), WORLD.oceanFraction);
  const landElev = open.map((t) => elevation[t.id]).filter((e) => e > seaLevel);
  const mountainLevel = quantile(landElev, 1 - WORLD.mountainFraction);
  const lowlandMoisture = open
    .filter((t) => elevation[t.id] > seaLevel && elevation[t.id] < mountainLevel)
    .map((t) => moisture[t.id]);
  const dryLevel = quantile(lowlandMoisture, WORLD.desertFraction);
  const wetLevel = quantile(lowlandMoisture, 1 - WORLD.forestFraction);

  const iceLevel = quantile([...ice].map((id) => elevation[id]), 1 - WORLD.iceMountainFraction);

  const tiles: Tile[] = base.map((t, i) => {
    let terrain: TerrainId;
    if (ice.has(t.id)) terrain = elevation[i] >= iceLevel ? 'iceMountain' : 'ice';
    // Pentagons always sink: they're the 12 unavoidable non-hexes.
    else if (t.isPentagon || elevation[i] <= seaLevel) terrain = 'ocean';
    else if (elevation[i] >= mountainLevel) terrain = 'mountain';
    else if (moisture[i] <= dryLevel) terrain = 'desert';
    else if (moisture[i] >= wetLevel) terrain = 'forest';
    else terrain = 'plains';
    return { ...t, terrain, elevation: elevation[i] };
  });

  markShallows(tiles);
  return tiles;
};

const LAND: ReadonlySet<TerrainId> = new Set(['plains', 'desert', 'forest', 'mountain']);

/** Ocean next to land becomes shallows (pentagons too, so they don't stand out; bridges skip them). */
const markShallows = (tiles: Tile[]) => {
  const coastal = tiles.filter((t) => t.terrain === 'ocean' && t.neighbors.some((nb) => LAND.has(tiles[nb].terrain)));
  for (const t of coastal) t.terrain = 'shallows';
};

const MAX_START_LONGITUDE = (55 * Math.PI) / 180;
const MIN_START_WALK = 8;
const MIN_START_HEX = 6;
const START_SAMPLES = 24;

const pickStarts = (tiles: Tile[], land: number[], rng: Rng): [number, number] => {
  const farthest = (from: number) => {
    const dist = walkDistances(tiles, from);
    return land.reduce((best, id) => (dist[id] > dist[best] ? id : best), from);
  };
  // Both capitals must share the sun (within MAX_START_LONGITUDE of each other) so they start in daylight
  // together; among such pairs, take the one farthest apart on foot (sampled from a few origins).
  const lon = (id: number) => Math.atan2(tiles[id].center[2], tiles[id].center[0]);
  const close = (x: number, y: number) =>
    Math.abs(Math.atan2(Math.sin(lon(x) - lon(y)), Math.cos(lon(x) - lon(y)))) <= MAX_START_LONGITUDE;
  let pair: [number, number] | null = null;
  let pairDist = MIN_START_WALK - 1;
  for (let i = 0; i < START_SAMPLES; i++) {
    const from = rng.pick(land);
    const dist = walkDistances(tiles, from);
    // Straight-line apart too, so nudging both toward nicer tiles can't bring them together across a channel.
    const nearby = hexDistances(tiles, from, MIN_START_HEX - 1);
    for (const id of land) {
      if (dist[id] > pairDist && !nearby.has(id) && close(from, id)) [pair, pairDist] = [[from, id], dist[id]];
    }
  }
  const unconstrained = farthest(rng.pick(land));
  const [a, b] = pair ?? [unconstrained, farthest(unconstrained)];
  // Nudge each end toward a nice spot: plains with food-friendly neighbors.
  const score = (id: number) => {
    const t = tiles[id];
    if (t.terrain !== 'plains' && t.terrain !== 'desert' && t.terrain !== 'forest') return -Infinity;
    const nbScore = t.neighbors.reduce((s, nb) => {
      const terr = tiles[nb].terrain;
      return s + (terr === 'plains' || terr === 'forest' ? 1 : terr === 'mountain' ? 0.5 : 0);
    }, 0);
    return (t.terrain === 'plains' ? 2 : 0) + nbScore;
  };
  let fromFirst: number[] | undefined;
  const settle = (center: number, avoid?: number) => {
    const candidates = [...hexDistances(tiles, center, 2).keys()].filter(
      (id) =>
        land.includes(id) &&
        id !== avoid &&
        (!pair || close(id, center === a ? b : a)) &&
        (avoid === undefined || (fromFirst ??= walkDistances(tiles, avoid))[id] >= MIN_START_WALK),
    );
    return candidates.reduce((best, id) => (score(id) > score(best) ? id : best), candidates[0] ?? center);
  };
  const s0 = settle(a);
  return [s0, settle(b, s0)];
};

export const generateWorld = (seed: number, n = WORLD.n): World => {
  const base = sphere(n);
  const rng = makeRng(seed);
  for (let attempt = 0; attempt < 30; attempt++) {
    const tiles = assignTerrain(base, rng);
    const land = largestWalkableComponent(tiles);
    if (land.length >= WORLD.minLandmassFraction * tiles.length) {
      return { seed, n, tiles, starts: pickStarts(tiles, land, rng) };
    }
  }
  throw new Error(`Could not generate a playable map for seed ${seed}`);
};
