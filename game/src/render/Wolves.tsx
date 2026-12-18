// Wolves: drawn only in the dark (fading in and out at dusk and dawn), with glowing eyes.
import { Suspense, useMemo } from 'react';
import * as THREE from 'three';
import type { World } from '../engine/mapgen';
import { sunHeight } from '../engine/sun';
import type { GameState } from '../engine/state';
import { TIME } from '../rules';
import { tileSize, tileTop } from './geometry';
import { addPlacement, ModelGroups, type Placement } from './Models';

const DARK_DOT = Math.cos((TIME.nightAngle * Math.PI) / 180);
/** Wolves fade in over this much of the sun's travel past the night line (in sun-height units). */
const FADE = 0.12;
const WOLF_SCALE = 1.0;

const glow = (() => {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,230,120,0.9)');
  g.addColorStop(0.4, 'rgba(255,200,60,0.25)');
  g.addColorStop(1, 'rgba(255,180,40,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
})();

export const Wolves = ({ world, state }: { world: World; state: GameState }) => {
  const { groups, eyes } = useMemo(() => {
    const groups = new Map<string, Placement[]>();
    const eyes: { pos: THREE.Vector3; size: number; opacity: number }[] = [];
    for (const w of state.wolves) {
      const tile = world.tiles[w.tile];
      // 0 in daylight → 1 well into the night.
      const shown = THREE.MathUtils.clamp((DARK_DOT - sunHeight(tile, state.time, state.sunPhase)) / FADE, 0, 1);
      if (shown <= 0) continue;
      const s = tileSize(tile);
      const up = new THREE.Vector3(...tile.center);
      const from = tileTop(tile);
      const next = w.path.length ? tileTop(world.tiles[w.path[0]]) : null;
      const pos = next ? from.clone().lerp(next, w.progress) : from.clone();
      const fwd = (next ? next.clone().sub(from) : new THREE.Vector3(1, 0, 0)).projectOnPlane(up).normalize();
      if (fwd.lengthSq() < 0.5) fwd.set(0, 0, 1).projectOnPlane(up).normalize();
      // The model faces +Z (glTF's version of Blender's +Y).
      const rot = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, fwd), up, fwd));
      const scale = s * WOLF_SCALE * (0.4 + 0.6 * shown);
      addPlacement(groups, 'wolf', { matrix: new THREE.Matrix4().compose(pos, rot, new THREE.Vector3(scale, scale, scale)) });
      eyes.push({ pos: pos.clone().addScaledVector(up, scale * 0.47).addScaledVector(fwd, scale * 0.42), size: s * 0.5, opacity: shown });
    }
    return { groups, eyes };
  }, [world, state]);

  return (
    <group>
      <Suspense fallback={null}>
        <ModelGroups groups={groups} />
      </Suspense>
      {eyes.map((e, i) => (
        <sprite key={i} position={e.pos} scale={[e.size, e.size, 1]} renderOrder={5} raycast={() => null}>
          <spriteMaterial map={glow} transparent opacity={e.opacity} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
        </sprite>
      ))}
    </group>
  );
};
