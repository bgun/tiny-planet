// Flames and smoke on buildings that are being burned, and a little smoke from freshly burned ones.
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { World } from '../engine/mapgen';
import type { GameState } from '../engine/state';
import { WOLVES } from '../rules';
import { puffTexture } from './Clouds';
import { tileHash, tileSize, tileTop } from './geometry';

interface Blaze {
  tile: number;
  base: THREE.Vector3;
  up: THREE.Vector3;
  size: number;
  /** 0 = smouldering only, 1 = fully ablaze. */
  heat: number;
}

const FLAMES = 4;
const SMOKE = 5;

const flameTexture = (() => {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size * 0.6, 0, size / 2, size * 0.6, size / 2);
  g.addColorStop(0, 'rgba(255,240,170,1)');
  g.addColorStop(0.35, 'rgba(255,150,40,0.9)');
  g.addColorStop(0.7, 'rgba(230,60,10,0.35)');
  g.addColorStop(1, 'rgba(200,30,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
})();

export const Fire = ({ world, state }: { world: World; state: GameState }) => {
  const blazes = useMemo(() => {
    const out: Blaze[] = [];
    for (const [key, s] of Object.entries(state.structures)) {
      if (s.kind !== 'building') continue;
      const smoulder = s.burned && s.burnedAt !== undefined ? 1 - (state.time - s.burnedAt) / WOLVES.smoulder : 0;
      if (!s.burning && smoulder <= 0) continue;
      const tile = world.tiles[Number(key)];
      out.push({
        tile: tile.id,
        base: tileTop(tile),
        up: new THREE.Vector3(...tile.center),
        size: tileSize(tile),
        heat: s.burning ? Math.min(1, 0.4 + (state.time - s.burning.since) / WOLVES.burnTime) : 0,
      });
      if (smoulder > 0 && !s.burning) out[out.length - 1].heat = -smoulder; // negative = smoke strength
    }
    return out;
  }, [world, state]);

  const group = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const g = group.current;
    if (!g) return;
    const t = clock.elapsedTime;
    g.children.forEach((blazeGroup, bi) => {
      const b = blazes[bi];
      if (!b) return;
      blazeGroup.children.forEach((child, i) => {
        const sprite = child as THREE.Sprite;
        const mat = sprite.material as THREE.SpriteMaterial;
        const seed = tileHash(b.tile, i);
        if (i < FLAMES) {
          const heat = Math.max(0, b.heat);
          const flick = 0.75 + 0.25 * Math.sin(t * (9 + seed * 6) + seed * 10);
          const side = new THREE.Vector3(Math.cos(seed * 6.3), 0, Math.sin(seed * 6.3)).multiplyScalar(b.size * 0.25);
          sprite.position.copy(b.base).add(side.projectOnPlane(b.up)).addScaledVector(b.up, b.size * (0.15 + 0.1 * flick));
          sprite.scale.setScalar(b.size * (0.35 + 0.35 * heat) * flick);
          mat.opacity = heat > 0 ? 0.9 : 0;
        } else {
          // Smoke: rising puffs on a loop.
          const strength = b.heat > 0 ? 0.6 + 0.4 * b.heat : -b.heat * 0.6;
          const phase = (t * 0.35 + seed) % 1;
          const drift = new THREE.Vector3(Math.cos(seed * 9), 0, Math.sin(seed * 9)).projectOnPlane(b.up).multiplyScalar(b.size * 0.3 * phase);
          sprite.position.copy(b.base).add(drift).addScaledVector(b.up, b.size * (0.3 + 1.4 * phase));
          sprite.scale.setScalar(b.size * (0.3 + 0.6 * phase));
          mat.opacity = strength * (1 - phase) * 0.7;
        }
      });
    });
  });

  return (
    <group ref={group}>
      {blazes.map((b) => (
        <group key={b.tile}>
          {Array.from({ length: FLAMES }, (_, i) => (
            <sprite key={`f${i}`} renderOrder={5} raycast={() => null}>
              <spriteMaterial map={flameTexture} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
            </sprite>
          ))}
          {Array.from({ length: SMOKE }, (_, i) => (
            <sprite key={`s${i}`} renderOrder={4} raycast={() => null}>
              <spriteMaterial map={puffTexture} color="#4a4744" transparent depthWrite={false} />
            </sprite>
          ))}
        </group>
      ))}
    </group>
  );
};
