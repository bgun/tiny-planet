import * as THREE from 'three';
import { TERRAIN } from '../rules';
import type { Tile, World } from '../engine/mapgen';

export const PLANET_RADIUS = 5;
/** Walls drop to just below the sea floor. */
const WALL_BOTTOM = 0.995;
export const WATER_LEVEL = 1.012;

const v3 = (p: readonly number[]) => new THREE.Vector3(p[0], p[1], p[2]);

const isWater = (tile: Tile) => tile.terrain === 'ocean' || tile.terrain === 'shallows';

/** Radius of a tile's ground (the sea floor for water). */
export const tileRadius = (tile: Tile) => PLANET_RADIUS * (1 + TERRAIN[tile.terrain].height);

/** Radius where things stand on a tile: the ground, or the water surface above a sea floor. */
export const surfaceRadius = (tile: Tile) => Math.max(tileRadius(tile), PLANET_RADIUS * WATER_LEVEL);

/** World-space top-center of a tile (on the water surface for water tiles). */
export const tileTop = (tile: Tile, lift = 0) => v3(tile.center).multiplyScalar(surfaceRadius(tile) + lift);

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

/** Surface kinds the planet shader treats differently (the `surface` vertex attribute). */
export const SURFACE = { plain: 0, grass: 1, seabed: 2 } as const;

export interface PlanetGeometry {
  geometry: THREE.BufferGeometry;
  /** Triangle index → tile id, for tap picking. */
  faceToTile: Int32Array;
}

const cornerKey = (c: readonly number[]) => `${c[0].toFixed(5)},${c[1].toFixed(5)},${c[2].toFixed(5)}`;

/**
 * Every tile as a raised prism with no gaps between them, merged into one mesh with vertex colors.
 * Land tops are flat; the sea floor is smoothed (each corner averages the water tiles meeting there) so shallows
 * fade into deep ocean under one continuous water surface.
 */
export const buildPlanetGeometry = (world: World): PlanetGeometry => {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const surfaces: number[] = [];
  const faceToTile: number[] = [];

  const tileColor = (tile: Tile) => new THREE.Color(TERRAIN[tile.terrain].color);

  // Sea floor corners: average height and color of the water tiles that share each corner.
  const seabed = new Map<string, { r: number; color: THREE.Color; n: number }>();
  for (const tile of world.tiles) {
    if (!isWater(tile)) continue;
    for (const c of tile.corners) {
      const k = cornerKey(c);
      const e = seabed.get(k) ?? { r: 0, color: new THREE.Color(0, 0, 0), n: 0 };
      e.r += tileRadius(tile);
      e.color.add(tileColor(tile));
      e.n++;
      seabed.set(k, e);
    }
  }

  const tmpN = new THREE.Vector3();
  const pushTri = (
    pts: [THREE.Vector3, THREE.Vector3, THREE.Vector3],
    cols: [THREE.Color, THREE.Color, THREE.Color],
    surface: number,
    tile: number,
    flat: boolean,
  ) => {
    if (flat) tmpN.subVectors(pts[1], pts[0]).cross(new THREE.Vector3().subVectors(pts[2], pts[0])).normalize();
    pts.forEach((p, i) => {
      positions.push(p.x, p.y, p.z);
      // Tops use the sphere normal so neighboring tiles shade as one smooth surface; walls stay faceted.
      const n = flat ? tmpN : p.clone().normalize();
      normals.push(n.x, n.y, n.z);
      colors.push(cols[i].r, cols[i].g, cols[i].b);
      surfaces.push(surface);
    });
    faceToTile.push(tile);
  };

  for (const tile of world.tiles) {
    const center = v3(tile.center);
    const top = tileRadius(tile);
    const color = tileColor(tile);
    const c0 = center.clone().multiplyScalar(top);

    if (isWater(tile)) {
      const corners = tile.corners.map((c) => {
        const e = seabed.get(cornerKey(c))!;
        return { p: v3(c).multiplyScalar(e.r / e.n), color: e.color.clone().multiplyScalar(1 / e.n) };
      });
      corners.forEach((a, i) => {
        const b = corners[(i + 1) % corners.length];
        pushTri([c0, a.p, b.p], [color, a.color, b.color], SURFACE.seabed, tile.id, false);
      });
      continue;
    }

    const wall = color.clone().multiplyScalar(0.62);
    const surface = tile.terrain === 'plains' ? SURFACE.grass : SURFACE.plain;
    const corners = tile.corners.map(v3);
    corners.forEach((a, i) => {
      const b = corners[(i + 1) % corners.length];
      const aTop = a.clone().multiplyScalar(top);
      const bTop = b.clone().multiplyScalar(top);
      pushTri([c0, aTop, bTop], [color, color, color], surface, tile.id, false);
      const aBot = a.clone().multiplyScalar(PLANET_RADIUS * WALL_BOTTOM);
      const bBot = b.clone().multiplyScalar(PLANET_RADIUS * WALL_BOTTOM);
      pushTri([aTop, aBot, bBot], [wall, wall, wall], SURFACE.plain, tile.id, true);
      pushTri([aTop, bBot, bTop], [wall, wall, wall], SURFACE.plain, tile.id, true);
    });
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('surface', new THREE.Float32BufferAttribute(surfaces, 1));
  geometry.computeBoundingSphere();
  return { geometry, faceToTile: Int32Array.from(faceToTile) };
};

/** Flat polygon over a tile (for highlights). */
export const buildTileOverlay = (tile: Tile, lift: number, inset = 0.9): THREE.BufferGeometry => {
  const center = v3(tile.center);
  const r = surfaceRadius(tile) + lift;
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
  const r = surfaceRadius(tile) + lift;
  const pts = tile.corners.map((c) => center.clone().lerp(v3(c), inset).normalize().multiplyScalar(r));
  return [...pts, pts[0]];
};
