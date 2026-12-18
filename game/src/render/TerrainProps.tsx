import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import type { World } from '../engine/mapgen';
import { isFelled } from '../engine/logic';
import type { GameState } from '../engine/state';
import { TERRAIN } from '../rules';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { withTorchlight } from './torchlight';
import { tileHash, tileQuaternion, tileSize, tileTop } from './geometry';

interface Instance {
  matrix: THREE.Matrix4;
  color: THREE.Color;
}

const TREE_SPOTS: [number, number][] = [
  [0, 0],
  [0.42, 0.22],
  [-0.38, 0.3],
  [0.1, -0.45],
  [-0.3, -0.3],
];

const STUMP_SPOTS: [number, number][] = [...TREE_SPOTS, [0.5, -0.12], [-0.5, -0.05], [0.25, 0.5], [-0.12, 0.55]];

const place = (tile: World['tiles'][number], dx: number, dz: number, scale: THREE.Vector3, yaw = 0) => {
  const q = tileQuaternion(tile);
  const size = tileSize(tile);
  const offset = new THREE.Vector3(dx * size, 0, dz * size).applyQuaternion(q);
  const pos = tileTop(tile).add(offset);
  const rot = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
  return new THREE.Matrix4().compose(pos, rot, scale);
};

/**
 * `cleared`: tiles whose trees were cut down to make room for a building or settlement. `felled`: forests whose wood
 * is used up, left as stumps (around any building on them).
 */
export const buildInstances = (world: World, cleared: ReadonlySet<number> = new Set(), felled: ReadonlySet<number> = new Set()) => {
  const trunks: Instance[] = [];
  const pines: Instance[] = [];
  const broadleaves: Instance[] = [];
  const stumps: Instance[] = [];
  const peaks: Instance[][] = MOUNTAINS.map(() => []);
  const caps: Instance[][] = MOUNTAINS.map(() => []);
  const bigCaps: Instance[][] = MOUNTAINS.map(() => []);
  for (const tile of world.tiles) {
    const props = TERRAIN[tile.terrain].props;
    const size = tileSize(tile);
    if (props === 'trees' && felled.has(tile.id)) {
      // Stumps where the trees stood (and in the gaps), leaving the middle free for a building.
      for (let i = 1; i < STUMP_SPOTS.length; i++) {
        const [dx, dz] = STUMP_SPOTS[i];
        const r = size * (0.09 + tileHash(tile.id, i + 20) * 0.05);
        stumps.push({
          matrix: place(tile, dx, dz, new THREE.Vector3(r, size * (0.06 + tileHash(tile.id, i + 30) * 0.05), r), tileHash(tile.id, i) * 3),
          color: new THREE.Color().setHSL(0.08, 0.35, 0.26 + tileHash(tile.id, i + 40) * 0.08),
        });
      }
    } else if (props === 'trees') {
      if (cleared.has(tile.id)) continue;
      const count = 3 + Math.floor(tileHash(tile.id, 1) * 3);
      for (let i = 0; i < count; i++) {
        const [dx, dz] = TREE_SPOTS[i];
        const s = size * (0.75 + tileHash(tile.id, i + 2) * 0.5);
        const yaw = tileHash(tile.id, i + 50) * Math.PI * 2;
        const matrix = place(tile, dx, dz, new THREE.Vector3(s, s, s), yaw);
        // Mostly pines; about a third are rounder broadleaf trees, a touch yellower.
        const broad = tileHash(tile.id, i + 60) < 0.35;
        (broad ? broadleaves : pines).push({
          matrix,
          color: new THREE.Color().setHSL(
            (broad ? 0.24 : 0.29) + tileHash(tile.id, i) * 0.06,
            broad ? 0.5 : 0.45,
            0.24 + tileHash(tile.id, i + 9) * 0.08,
          ),
        });
        trunks.push({ matrix, color: new THREE.Color().setHSL(0.07, 0.4, 0.2 + tileHash(tile.id, i + 70) * 0.06) });
      }
    } else if (props === 'peaks') {
      // A mountain ringed entirely by mountains is a big snowy massif.
      const massif = tile.neighbors.every((nb) => world.tiles[nb].terrain === tile.terrain);
      const grow = massif ? MASSIF_SCALE : 1;
      const mainH = size * (1.1 + tileHash(tile.id, 3) * 0.5) * grow;
      const peakList: [number, number, number, number][] = [[0, 0, size * 0.78 * grow, mainH]];
      if (!massif && tileHash(tile.id, 4) > 0.4) peakList.push([0.42, -0.3, size * 0.45, mainH * 0.6]);
      peakList.forEach(([dx, dz, r, h], j) => {
        // One of a few mountain shapes, turned at random.
        const yaw = tileHash(tile.id, 5 + j * 7) * Math.PI * 2;
        const shape = Math.floor(tileHash(tile.id, 6 + j * 7) * MOUNTAINS.length);
        const matrix = place(tile, dx, dz, new THREE.Vector3(r, h, r), yaw);
        peaks[shape].push({ matrix, color: new THREE.Color(TERRAIN[tile.terrain].propColor ?? '#857b6e') });
        (massif ? bigCaps : caps)[shape].push({ matrix, color: new THREE.Color('#f4f4f5') });
      });
    }
  }
  return { trunks, pines, broadleaves, stumps, peaks, caps, bigCaps };
};

// Unit-sized geometries with their base at y = 0; instances scale them.
const stumpGeometry = new THREE.CylinderGeometry(0.8, 1, 1, 6).translate(0, 0.5, 0);
const merge = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)))!;
/** A short trunk under every tree: a 4-sided open tube (8 triangles), mostly hidden by the crown. */
const trunkGeometry = new THREE.CylinderGeometry(0.045, 0.07, 0.26, 4, 1, true).translate(0, 0.13, 0);
/** A pine: three stacked tiers, each narrower than the one below. */
const pineGeometry = merge([
  new THREE.ConeGeometry(0.34, 0.42, 7).translate(0, 0.38, 0),
  new THREE.ConeGeometry(0.26, 0.36, 7).translate(0, 0.58, 0).rotateY(0.4),
  new THREE.ConeGeometry(0.17, 0.3, 7).translate(0, 0.78, 0).rotateY(0.8),
]);
/** A broadleaf: a lumpy crown of two faceted blobs. */
const broadleafGeometry = merge([
  new THREE.IcosahedronGeometry(0.27, 0).scale(1, 0.9, 1).translate(0, 0.48, 0),
  new THREE.IcosahedronGeometry(0.19, 0).translate(0.1, 0.66, -0.05),
]);

/**
 * A mountain shape: a cone 1 across and 1 tall with `sides` faces, its foot pushed in and out and its summit off
 * center. Caps are the same shape shrunk toward the summit, so they sit exactly on its upper part.
 */
const mountainShape = (sides: number, seed: number, lean: [number, number]) => {
  const rand = (i: number) => {
    const x = Math.sin(seed * 127.1 + i * 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  const g = new THREE.ConeGeometry(1, 1, sides, 1).translate(0, 0.5, 0);
  const pos = g.attributes.position;
  const apex = new THREE.Vector3(lean[0], 1, lean[1]);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y > 0.99) {
      pos.setXYZ(i, apex.x, apex.y, apex.z);
    } else if (y < 0.01) {
      const a = Math.atan2(pos.getZ(i), pos.getX(i));
      const k = Math.round(((a + Math.PI * 2) % (Math.PI * 2)) / ((Math.PI * 2) / sides)) % sides;
      const r = 0.82 + rand(k) * 0.32;
      pos.setXYZ(i, pos.getX(i) * r, 0, pos.getZ(i) * r);
    }
  }
  g.computeVertexNormals();
  /** The top `part` of the mountain, a little fatter so it doesn't flicker against it. */
  const cap = (part: number) =>
    g
      .clone()
      .translate(-apex.x, -apex.y, -apex.z)
      .scale(part * 1.06, part, part * 1.06)
      .translate(apex.x, apex.y + 0.002, apex.z);
  return { peak: g, cap: cap(0.35), bigCap: cap(0.5) };
};
const MOUNTAINS = [
  mountainShape(5, 1, [0, 0]),
  mountainShape(4, 2, [0.12, -0.08]),
  mountainShape(6, 3, [-0.15, 0.1]),
  mountainShape(7, 4, [0.08, 0.16]),
];
const MASSIF_SCALE = 2;

const Instanced = ({
  geometry,
  items,
  roughness = 0.9,
  shadow = true,
}: {
  geometry: THREE.BufferGeometry;
  items: Instance[];
  roughness?: number;
  /** Casts a shadow (small, hidden pieces skip it: the shadow pass draws every caster again). */
  shadow?: boolean;
}) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    items.forEach((it, i) => {
      mesh.setMatrixAt(i, it.matrix);
      mesh.setColorAt(i, it.color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    invalidate();
  }, [items, invalidate]);
  const material = useMemo(
    () => withTorchlight(new THREE.MeshStandardMaterial({ flatShading: true, roughness }), `props-${roughness}`),
    [roughness],
  );
  if (!items.length) return null;
  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, items.length]}
      raycast={() => null}
      castShadow={shadow}
      receiveShadow
    />
  );
};

/** Tiles whose trees are cleared (buildings and settlements), as a stable string key. */
export const clearedTilesKey = (state: GameState) =>
  Object.entries(state.structures)
    .filter(([, s]) => s.kind === 'building' || s.kind === 'settlement')
    .map(([t]) => t)
    .join(',');

export const TerrainProps = ({ world, state }: { world: World; state: GameState }) => {
  // Trees make way for buildings and settlements (roads keep theirs). Only rebuilt when that set of tiles changes.
  const clearedKey = clearedTilesKey(state);
  const felledKey = Object.keys(state.woodCut)
    .filter((t) => isFelled(world, state, Number(t)))
    .join(',');
  const { trunks, pines, broadleaves, stumps, peaks, caps, bigCaps } = useMemo(
    () =>
      buildInstances(
        world,
        new Set(clearedKey ? clearedKey.split(',').map(Number) : []),
        new Set(felledKey ? felledKey.split(',').map(Number) : []),
      ),
    [world, clearedKey, felledKey],
  );
  return (
    <group>
      <Instanced key={`t${trunks.length}`} geometry={trunkGeometry} items={trunks} shadow={false} />
      <Instanced key={`n${pines.length}`} geometry={pineGeometry} items={pines} />
      <Instanced key={`l${broadleaves.length}`} geometry={broadleafGeometry} items={broadleaves} />
      <Instanced key={`s${stumps.length}`} geometry={stumpGeometry} items={stumps} />
      {MOUNTAINS.map((m, i) => (
        <group key={i}>
          <Instanced key={`p${peaks[i].length}`} geometry={m.peak} items={peaks[i]} />
          <Instanced key={`c${caps[i].length}`} geometry={m.cap} items={caps[i]} roughness={0.6} />
          <Instanced key={`b${bigCaps[i].length}`} geometry={m.bigCap} items={bigCaps[i]} roughness={0.6} />
        </group>
      ))}
    </group>
  );
};
