import type { TerrainDef, TerrainId } from './types';

export const TERRAIN: Record<TerrainId, TerrainDef> = {
  ocean: { name: 'Ocean', color: '#2f6fb3', height: 0, transport: null, buildable: false },
  /** Any water next to land. Takes bridges (one tile at a time). */
  shallows: { name: 'Shallows', color: '#4aa8e8', height: 0.022, transport: 'bridge', buildable: false },
  ice: { name: 'Ice', color: '#e6eef5', height: 0.045, transport: null, buildable: false },
  iceMountain: {
    name: 'Ice Mountain',
    color: '#dfe8ef',
    height: 0.05,
    transport: null,
    buildable: false,
    props: 'peaks',
    propColor: '#eef3f7',
  },
  plains: { name: 'Plains', color: '#86b94a', height: 0.04, transport: 'road', buildable: true },
  desert: { name: 'Desert', color: '#e2c27d', height: 0.04, transport: 'road', buildable: true },
  forest: { name: 'Forest', color: '#4e8a3c', height: 0.042, transport: 'road', buildable: true, props: 'trees' },
  mountain: { name: 'Mountain', color: '#8f8577', height: 0.05, transport: null, buildable: true, props: 'peaks' },
};

/** Map generation knobs. */
export const WORLD = {
  /** Goldberg frequency. Tiles = 10n² + 2 (n=12 → 1,442). */
  n: 12,
  /** Fraction of tiles at EACH pole that become ice (impassable, unbuildable). */
  iceCapFraction: 0.05,
  /** Fraction of ice tiles (the highest) that become ice mountains. */
  iceMountainFraction: 0.25,
  /** Fraction of non-ice tiles under water (deep ocean + shallows). */
  oceanFraction: 0.42,
  /** Fraction of land tiles that become mountains (highest elevation). */
  mountainFraction: 0.12,
  /** Of the remaining land, driest fraction → desert, wettest → forest. */
  desertFraction: 0.2,
  forestFraction: 0.33,
  /** Reject maps whose biggest walkable landmass is smaller than this fraction of all tiles. */
  minLandmassFraction: 0.3,
  /** Noise frequency — lower = bigger continents. */
  continentScale: 1.5,
};
