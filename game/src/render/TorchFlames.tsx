// Torches at night: a little wooden stick with a flickering flame on top, beside every unit and every standing
// building and settlement. Lit at twilight, out at sunrise (see torchSpots).
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import type { World } from '../engine/mapgen';
import type { GameState } from '../engine/state';
import { unitDef } from '../engine/logic';
import { SPOTS } from './Units';
import { structureTorches, unitTorch, wallTorchList, type Torch } from './torchSpots';
import { withTorchlight } from './torchlight';

/** A teardrop of flame: white-hot at the base, yellow, then orange fading out at the tip. */
const flameTexture = (() => {
  const w = 64;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  // Soft outer glow.
  const glow = ctx.createRadialGradient(w / 2, h * 0.68, 0, w / 2, h * 0.68, w / 2);
  glow.addColorStop(0, 'rgba(255,170,60,0.55)');
  glow.addColorStop(1, 'rgba(255,90,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
  // The tongue of flame.
  const g = ctx.createLinearGradient(0, h, 0, 0);
  g.addColorStop(0.15, 'rgba(255,250,220,1)');
  g.addColorStop(0.4, 'rgba(255,200,70,0.95)');
  g.addColorStop(0.75, 'rgba(255,110,20,0.7)');
  g.addColorStop(1, 'rgba(255,60,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(w / 2, h * 0.04);
  ctx.bezierCurveTo(w * 0.62, h * 0.35, w * 0.86, h * 0.6, w * 0.74, h * 0.8);
  ctx.bezierCurveTo(w * 0.66, h * 0.95, w * 0.34, h * 0.95, w * 0.26, h * 0.8);
  ctx.bezierCurveTo(w * 0.14, h * 0.6, w * 0.38, h * 0.35, w / 2, h * 0.04);
  ctx.fill();
  return new THREE.CanvasTexture(canvas);
})();

const stickGeometry = new THREE.CylinderGeometry(0.5, 0.65, 1, 5).translate(0, 0.5, 0);
const stickMaterial = withTorchlight(new THREE.MeshStandardMaterial({ color: '#5b3a1e', roughness: 1 }), 'torch-stick');
const Y = new THREE.Vector3(0, 1, 0);

const Sticks = ({ torches }: { torches: Torch[] }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    torches.forEach((t, i) => {
      const q = new THREE.Quaternion().setFromUnitVectors(Y, t.up);
      const width = t.stick * 0.12;
      mesh.setMatrixAt(i, new THREE.Matrix4().compose(t.base, q, new THREE.Vector3(width, t.stick * Math.min(1, t.lit * 3), width)));
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    invalidate();
  }, [torches, invalidate]);
  if (!torches.length) return null;
  return <instancedMesh key={torches.length} ref={ref} args={[stickGeometry, stickMaterial, torches.length]} raycast={() => null} castShadow />;
};

/** The flames flicker every frame: they stretch, sway and dim a little, each on its own beat. */
const Flames = ({ torches }: { torches: Torch[] }) => {
  const group = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    group.current?.children.forEach((child, i) => {
      const torch = torches[i];
      if (!torch) return;
      const sprite = child as THREE.Sprite;
      const k = torch.seed;
      const tall = 1 + 0.16 * Math.sin(t * 9.3 + k) + 0.08 * Math.sin(t * 23.1 + k * 2.3);
      const wide = 1 + 0.07 * Math.sin(t * 13.7 + k * 1.3);
      const size = torch.flame * torch.lit;
      sprite.scale.set(size * 0.55 * wide, size * tall, 1);
      // Keep the flame's base on the stick's tip while it stretches.
      sprite.position.copy(torch.base).addScaledVector(torch.up, torch.stick + (size * tall) * 0.38);
      const m = sprite.material;
      m.rotation = 0.12 * Math.sin(t * 5.1 + k * 0.7);
      m.opacity = torch.lit * (0.85 + 0.15 * Math.sin(t * 17.3 + k * 3.1));
    });
  });
  return (
    <group ref={group}>
      {torches.map((_, i) => (
        <sprite key={i} renderOrder={5} raycast={() => null}>
          <spriteMaterial map={flameTexture} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
        </sprite>
      ))}
    </group>
  );
};

export const TorchFlames = ({ world, state }: { world: World; state: GameState }) => {
  const torches = useMemo(() => {
    const out = [...structureTorches(world, state), ...wallTorchList(world, state)];
    const byTile = new Map<number, GameState['units']>();
    for (const u of state.units) byTile.set(u.tile, [...(byTile.get(u.tile) ?? []), u]);
    for (const units of byTile.values()) {
      // Same order and spots as the unit models (strongest first).
      const shown = [...units].sort((a, b) => unitDef(b.type).power - unitDef(a.type).power).slice(0, SPOTS.length);
      shown.forEach((u, i) => {
        const torch = unitTorch(world, state, u, SPOTS[i]);
        if (torch) out.push(torch);
      });
    }
    return out;
  }, [world, state]);
  return (
    <group>
      <Sticks torches={torches} />
      <Flames torches={torches} />
    </group>
  );
};
