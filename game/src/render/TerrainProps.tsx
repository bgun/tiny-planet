import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import type { World } from '../engine/mapgen';
import type { GameState } from '../engine/state';
import { TERRAIN } from '../rules';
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

const place = (tile: World['tiles'][number], dx: number, dz: number, scale: THREE.Vector3, yaw = 0) => {
  const q = tileQuaternion(tile);
  const size = tileSize(tile);
  const offset = new THREE.Vector3(dx * size, 0, dz * size).applyQuaternion(q);
  const pos = tileTop(tile).add(offset);
  const rot = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
  return new THREE.Matrix4().compose(pos, rot, scale);
};

/** `cleared`: tiles whose trees were cut down to make room for a building or settlement. */
export const buildInstances = (world: World, cleared: ReadonlySet<number> = new Set()) => {
  const trees: Instance[] = [];
  const peaks: Instance[] = [];
  const caps: Instance[] = [];
  const bigCaps: Instance[] = [];
  for (const tile of world.tiles) {
    const props = TERRAIN[tile.terrain].props;
    const size = tileSize(tile);
    if (props === 'trees') {
      if (cleared.has(tile.id)) continue;
      const count = 3 + Math.floor(tileHash(tile.id, 1) * 3);
      for (let i = 0; i < count; i++) {
        const [dx, dz] = TREE_SPOTS[i];
        const s = size * (0.75 + tileHash(tile.id, i + 2) * 0.5);
        trees.push({
          matrix: place(tile, dx, dz, new THREE.Vector3(s, s, s)),
          color: new THREE.Color().setHSL(0.27 + tileHash(tile.id, i) * 0.06, 0.45, 0.24 + tileHash(tile.id, i + 9) * 0.08),
        });
      }
    } else if (props === 'peaks') {
      // A mountain ringed entirely by mountains is a big snowy massif.
      const massif = tile.neighbors.every((nb) => world.tiles[nb].terrain === tile.terrain);
      const grow = massif ? MASSIF_SCALE : 1;
      const mainH = size * (1.1 + tileHash(tile.id, 3) * 0.5) * grow;
      const peakList: [number, number, number, number][] = [[0, 0, size * 0.78 * grow, mainH]];
      if (!massif && tileHash(tile.id, 4) > 0.4) peakList.push([0.42, -0.3, size * 0.45, mainH * 0.6]);
      for (const [dx, dz, r, h] of peakList) {
        const yaw = tileHash(tile.id, 5) * Math.PI;
        const matrix = place(tile, dx, dz, new THREE.Vector3(r, h, r), yaw);
        peaks.push({ matrix, color: new THREE.Color(TERRAIN[tile.terrain].propColor ?? '#857b6e') });
        (massif ? bigCaps : caps).push({ matrix, color: new THREE.Color('#f4f4f5') });
      }
    }
  }
  return { trees, peaks, caps, bigCaps };
};

// Unit-sized geometries with their base at y = 0; instances scale them.
const treeGeometry = new THREE.ConeGeometry(0.33, 0.75, 6).translate(0, 0.375, 0);
const peakGeometry = new THREE.ConeGeometry(1, 1, 5).translate(0, 0.5, 0);
/** The top 35% of the peak cone, same apex, slightly fatter to avoid z-fighting. */
const capGeometry = new THREE.ConeGeometry(0.37, 0.35, 5).translate(0, 0.825, 0);
/** Massif caps cover the top half of the cone (vs 35% normally). */
const bigCapGeometry = new THREE.ConeGeometry(0.52, 0.5, 5).translate(0, 0.75, 0);
const MASSIF_SCALE = 2;

const Instanced = ({ geometry, items, roughness = 0.9 }: { geometry: THREE.BufferGeometry; items: Instance[]; roughness?: number }) => {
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
      castShadow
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
  const { trees, peaks, caps, bigCaps } = useMemo(
    () => buildInstances(world, new Set(clearedKey ? clearedKey.split(',').map(Number) : [])),
    [world, clearedKey],
  );
  return (
    <group>
      <Instanced key={`t${trees.length}`} geometry={treeGeometry} items={trees} />
      <Instanced key={`p${peaks.length}`} geometry={peakGeometry} items={peaks} />
      <Instanced key={`c${caps.length}`} geometry={capGeometry} items={caps} roughness={0.6} />
      <Instanced key={`b${bigCaps.length}`} geometry={bigCapGeometry} items={bigCaps} roughness={0.6} />
    </group>
  );
};
