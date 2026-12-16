import * as THREE from 'three';
import { TERRAIN } from '../rules';
import type { Tile, World } from '../engine/mapgen';

export const PLANET_RADIUS = 5;
/** Gap between tiles (1 = no gap). */
const INSET = 0.965;
/** Walls drop to just below the water surface. */
const WALL_BOTTOM = 0.995;
export const WATER_LEVEL = 1.012;

const v3 = (p: readonly number[]) => new THREE.Vector3(p[0], p[1], p[2]);

export const tileRadius = (tile: Tile) => PLANET_RADIUS * (1 + TERRAIN[tile.terrain].height);

/** World-space top-center of a tile. */
export const tileTop = (tile: Tile, lift = 0) => v3(tile.center).multiplyScalar(tileRadius(tile) + lift);

/** Approximate tile "radius" in world units (center → corner). */
export const tileSize = (tile: Tile) => v3(tile.center).distanceTo(v3(tile.corners[0])) * PLANET_RADIUS;

const UP = new THREE.Vector3(0, 1, 0);
/** Rotation aligning local +Y with the tile's outward normal. */
export const tileQuaternion = (tile: Tile) => new THREE.Quaternion().setFromUnitVectors(UP, v3(tile.center));

/** Deterministic per-tile jitter in [0,1). */
export const tileHash = (id: number, salt = 0) => {
  const x = Math.sin(id * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export interface PlanetGeometry {
  geometry: THREE.BufferGeometry;
  /** Triangle index → tile id, for tap picking. */
  faceToTile: Int32Array;
}

/** Every tile as a raised, slightly inset prism, merged into one mesh with vertex colors. */
export const buildPlanetGeometry = (world: World): PlanetGeometry => {
  const positions: number[] = [];
  const colors: number[] = [];
  const faceToTile: number[] = [];
  const color = new THREE.Color();
  const wall = new THREE.Color();

  const pushTri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, col: THREE.Color, tile: number) => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    for (let i = 0; i < 3; i++) colors.push(col.r, col.g, col.b);
    faceToTile.push(tile);
  };

  for (const tile of world.tiles) {
    const center = v3(tile.center);
    const top = tileRadius(tile);
    const corners = tile.corners.map((c) => center.clone().lerp(v3(c), INSET).normalize());
    color.set(TERRAIN[tile.terrain].color).offsetHSL(0, 0, (tileHash(tile.id) - 0.5) * 0.06);
    wall.copy(color).multiplyScalar(0.62);

    const c0 = center.clone().multiplyScalar(top);
    for (let i = 0; i < corners.length; i++) {
      const a = corners[i];
      const b = corners[(i + 1) % corners.length];
      const aTop = a.clone().multiplyScalar(top);
      const bTop = b.clone().multiplyScalar(top);
      pushTri(c0, aTop, bTop, color, tile.id);
      const aBot = a.clone().multiplyScalar(PLANET_RADIUS * WALL_BOTTOM);
      const bBot = b.clone().multiplyScalar(PLANET_RADIUS * WALL_BOTTOM);
      pushTri(aTop, aBot, bBot, wall, tile.id);
      pushTri(aTop, bBot, bTop, wall, tile.id);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return { geometry, faceToTile: Int32Array.from(faceToTile) };
};

/** Flat polygon over a tile (for highlights). */
export const buildTileOverlay = (tile: Tile, lift: number, inset = 0.9): THREE.BufferGeometry => {
  const center = v3(tile.center);
  const r = tileRadius(tile) + lift;
  const corners = tile.corners.map((c) => center.clone().lerp(v3(c), inset).normalize().multiplyScalar(r));
  const c0 = center.clone().multiplyScalar(r);
  const positions: number[] = [];
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length];
    positions.push(c0.x, c0.y, c0.z, a.x, a.y, a.z, b.x, b.y, b.z);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return g;
};

export const buildTileOutline = (tile: Tile, lift: number, inset = 0.95): THREE.Vector3[] => {
  const center = v3(tile.center);
  const r = tileRadius(tile) + lift;
  const pts = tile.corners.map((c) => center.clone().lerp(v3(c), inset).normalize().multiplyScalar(r));
  return [...pts, pts[0]];
};
