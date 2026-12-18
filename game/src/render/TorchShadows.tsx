// Cheap torch shadows: a soft dark streak on the ground behind each building and tree near a unit's torch, pointing
// away from it. One instanced draw; no real shadow-casting lights (which cost six extra renders per torch).
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { World } from '../engine/mapgen';
import { hexDistances } from '../engine/mapgen';
import { sunHeight } from '../engine/sun';
import { isFelled } from '../engine/logic';
import type { GameState } from '../engine/state';
import { TIME, TORCHES } from '../rules';
import { tileSize, tileTop } from './geometry';
import { buildInstances, clearedTilesKey } from './TerrainProps';

const MAX_SHADOWS = 500;
/** Torches are held this high (tile sizes) — keep in step with Units' TORCH_HEIGHT. */
const TORCH_HEIGHT = 1.6;
const DARK_DOT = Math.cos((TIME.nightAngle * Math.PI) / 180);

interface Caster {
  pos: THREE.Vector3;
  /** Height and width of what casts the shadow (world units). */
  height: number;
  width: number;
}

/** Plane lying flat (normal +Y), 1×1; scaled along Z for length. Soft edges come from the alpha map. */
const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
const alpha = (() => {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size * 0.35, 0, size / 2, size * 0.35, size * 0.6);
  g.addColorStop(0, '#fff');
  g.addColorStop(0.5, '#999');
  g.addColorStop(1, '#000');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
})();
const material = new THREE.MeshBasicMaterial({
  color: '#000000',
  alphaMap: alpha,
  transparent: true,
  opacity: 0.75,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -2,
});

export const TorchShadows = ({ world, state }: { world: World; state: GameState }) => {
  // Building and settlement tiles, plus forests cut down to stumps: no trees there to cast shadows.
  const clearedKey = [clearedTilesKey(state), ...Object.keys(state.woodCut).filter((t) => isFelled(world, state, Number(t)))].filter(Boolean).join(',');
  // Everything that can cast a torch shadow, by tile: trees (from the terrain props) and buildings/settlements.
  const casters = useMemo(() => {
    const byTile = new Map<number, Caster[]>();
    const cleared = new Set(clearedKey ? clearedKey.split(',').map(Number) : []);
    const add = (tile: number, c: Caster) => byTile.set(tile, [...(byTile.get(tile) ?? []), c]);
    // One trunk per tree, sharing its matrix.
    const { trunks: trees } = buildInstances(world, cleared);
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const q = new THREE.Quaternion();
    for (const t of trees) {
      t.matrix.decompose(pos, q, scale);
      // Trees sit on their tile; find it by the nearest center (trees stay well inside their hex).
      const dir = pos.clone().normalize();
      let best = 0;
      let bestDot = -2;
      for (const id of tileCandidates(world, dir)) {
        const c = world.tiles[id].center;
        const d = c[0] * dir.x + c[1] * dir.y + c[2] * dir.z;
        if (d > bestDot) [best, bestDot] = [id, d];
      }
      add(best, { pos: pos.clone(), height: scale.y * 0.9, width: scale.x * 0.6 });
    }
    for (const t of cleared) {
      const tile = world.tiles[t];
      const s = tileSize(tile);
      add(t, { pos: tileTop(tile), height: s * 0.55, width: s * 0.7 });
    }
    return byTile;
  }, [world, clearedKey]);

  const ref = useRef<THREE.InstancedMesh>(null);
  const matrices = useMemo(() => {
    const out: THREE.Matrix4[] = [];
    const seen = new Set<Caster>();
    for (const u of state.units) {
      if (out.length >= MAX_SHADOWS) break;
      const tile = world.tiles[u.tile];
      // Only at night.
      const night = THREE.MathUtils.clamp((DARK_DOT - sunHeight(tile, state.time, state.sunPhase)) / 0.15, 0, 1);
      if (night <= 0) continue;
      const s = tileSize(tile);
      const torch = tileTop(tile);
      const reach = s * TORCHES.radius;
      for (const id of hexDistances(world.tiles, u.tile, Math.ceil(TORCHES.radius)).keys()) {
        for (const c of casters.get(id) ?? []) {
          if (seen.has(c)) continue;
          // Lie flat on the caster's own ground (its "up" is its direction from the planet's center).
          const own = c.pos.clone().normalize();
          const away = c.pos.clone().sub(torch).projectOnPlane(own);
          const d = away.length();
          if (d > reach || d < s * 0.15) continue;
          seen.add(c);
          away.normalize();
          const strength = (1 - d / reach) * night;
          // Longer shadows further from the torch (similar triangles with the torch height), within reason.
          const length = Math.min(s * 1.6, (1.8 * c.height * d) / Math.max(s * TORCH_HEIGHT - c.height, s * 0.3)) * (0.4 + 0.6 * strength);
          const side = new THREE.Vector3().crossVectors(own, away).normalize();
          const m = new THREE.Matrix4().makeBasis(side.multiplyScalar(c.width * 1.6), own, away.multiplyScalar(length));
          m.setPosition(c.pos.clone().addScaledVector(own, s * 0.06));
          out.push(m);
          if (out.length >= MAX_SHADOWS) break;
        }
      }
    }
    return out;
  }, [world, state, casters]);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.count = matrices.length;
    mesh.instanceMatrix.needsUpdate = true;
  }, [matrices]);

  return <instancedMesh ref={ref} args={[geometry, material, MAX_SHADOWS]} raycast={() => null} frustumCulled={false} renderOrder={1} />;
};

/** Tiles whose center is near direction `dir` (cheap: scan a coarse cache built once per world). */
const candidateCache = new WeakMap<World, Map<string, number[]>>();
const bucket = (x: number, y: number, z: number) => `${Math.round(x * 8)},${Math.round(y * 8)},${Math.round(z * 8)}`;
const tileCandidates = (world: World, dir: THREE.Vector3): number[] => {
  let cache = candidateCache.get(world);
  if (!cache) {
    cache = new Map();
    for (const t of world.tiles) {
      const k = bucket(t.center[0], t.center[1], t.center[2]);
      cache.set(k, [...(cache.get(k) ?? []), t.id]);
    }
    candidateCache.set(world, cache);
  }
  const out: number[] = [];
  const [bx, by, bz] = [Math.round(dir.x * 8), Math.round(dir.y * 8), Math.round(dir.z * 8)];
  for (let dx = -1; dx <= 1; dx++)
    for (let dy = -1; dy <= 1; dy++)
      for (let dz = -1; dz <= 1; dz++) out.push(...(cache.get(`${bx + dx},${by + dy},${bz + dz}`) ?? []));
  return out.length ? out : world.tiles.map((t) => t.id);
};
