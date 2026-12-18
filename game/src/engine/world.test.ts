import { describe, expect, it } from 'vitest';
import { buildHexSphere } from './hexsphere';
import { generateWorld, walkDistances } from './mapgen';

describe('hex sphere', () => {
  const tiles = buildHexSphere(12);
  it('has 10n²+2 tiles with exactly 12 pentagons', () => {
    expect(tiles.length).toBe(1442);
    expect(tiles.filter((t) => t.isPentagon).length).toBe(12);
  });
  it('has symmetric neighbors and matching corner counts', () => {
    for (const t of tiles) {
      expect(t.neighbors.length).toBe(t.corners.length);
      for (const nb of t.neighbors) expect(tiles[nb].neighbors).toContain(t.id);
    }
  });
});

describe('map generation', () => {
  it('is deterministic per seed', () => {
    const a = generateWorld(42);
    const b = generateWorld(42);
    expect(a.tiles.map((t) => t.terrain)).toEqual(b.tiles.map((t) => t.terrain));
    expect(a.starts).toEqual(b.starts);
  });
  it.each([1, 2, 3, 99, 12345])('seed %i: pentagons hidden, polar ice, starts connected and apart', (seed) => {
    const w = generateWorld(seed);
    for (const t of w.tiles.filter((t) => t.isPentagon)) expect(['ocean', 'shallows', 'ice', 'iceMountain']).toContain(t.terrain);
    const ice = w.tiles.filter((t) => t.terrain === 'ice' || t.terrain === 'iceMountain');
    expect(ice.length / w.tiles.length).toBeCloseTo(0.1, 1);
    const iceEdge = Math.min(...ice.map((t) => Math.abs(t.center[1])));
    for (const t of w.tiles) if (Math.abs(t.center[1]) > iceEdge) expect(['ice', 'iceMountain']).toContain(t.terrain);
    for (const s of w.starts) expect(w.tiles[s].terrain).not.toBe('ice');
    const dist = walkDistances(w.tiles, w.starts[0]);
    expect(dist[w.starts[1]]).toBeGreaterThan(8);
    const counts: Record<string, number> = {};
    w.tiles.forEach((t) => (counts[t.terrain] = (counts[t.terrain] ?? 0) + 1));
    expect(counts.shallows ?? 0).toBeGreaterThan(50);
    expect(counts.iceMountain ?? 0).toBeGreaterThan(10);
    expect(counts.mountain).toBeGreaterThan(30);
  });

  it('starts both capitals within 60° of longitude, well apart', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const world = generateWorld(seed);
      const [a, b] = world.starts.map((t) => Math.atan2(world.tiles[t].center[2], world.tiles[t].center[0]));
      const diff = Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) * (180 / Math.PI);
      expect(diff, `seed ${seed}`).toBeLessThanOrEqual(60);
      expect(walkDistances(world.tiles, world.starts[0])[world.starts[1]], `seed ${seed}`).toBeGreaterThanOrEqual(8);
    }
  });
});
