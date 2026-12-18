// Wolves: drawn only in the dark (fading in and out at dusk and dawn), with glowing red eyes that show through trees.
import { Suspense, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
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
/** Eye positions in model units (Blender: x side, y forward, z up), from build_creatures.py. */
const EYE_SIDE = 0.05;
const EYE_FWD = 0.44;
const EYE_UP = 0.475;

const radial = (stops: [number, string][]) => {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, color] of stops) g.addColorStop(at, color);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
};
/** A hot point of light: white-pink core fading to red. */
const glint = radial([
  [0, 'rgba(255,235,225,1)'],
  [0.25, 'rgba(255,60,40,0.95)'],
  [0.6, 'rgba(255,20,10,0.35)'],
  [1, 'rgba(255,0,0,0)'],
]);
/** A soft red haze around the eyes so they read from far out. */
const halo = radial([
  [0, 'rgba(255,60,30,0.9)'],
  [0.2, 'rgba(255,30,15,0.45)'],
  [0.5, 'rgba(255,10,5,0.12)'],
  [1, 'rgba(255,0,0,0)'],
]);
/** The halo keeps the same size on screen at any zoom (a share of the view's height), so wolves are spotted from far out. */
const HALO_SCREEN = 0.045;

interface Glow {
  pos: THREE.Vector3;
  /** Surface normal, to hide glows on the far side of the planet (they're drawn without depth testing). */
  up: THREE.Vector3;
  size: number;
  opacity: number;
  halo: boolean;
}

const GlowSprite = ({ g }: { g: Glow }) => (
  <sprite position={g.pos} scale={[g.size, g.size, 1]} renderOrder={g.halo ? 6 : 7} raycast={() => null} userData={{ up: g.up }}>
    <spriteMaterial
      sizeAttenuation={!g.halo}
      map={g.halo ? halo : glint}
      transparent
      opacity={g.opacity}
      depthWrite={false}
      depthTest={false}
      blending={THREE.AdditiveBlending}
      toneMapped={false}
    />
  </sprite>
);

const toCamera = new THREE.Vector3();

export const Wolves = ({ world, state }: { world: World; state: GameState }) => {
  const { groups, glows } = useMemo(() => {
    const groups = new Map<string, Placement[]>();
    const glows: Glow[] = [];
    for (const w of state.wolves) {
      const tile = world.tiles[w.tile];
      // 0 in daylight → 1 well into the night.
      const shown = THREE.MathUtils.clamp((DARK_DOT - sunHeight(tile, state.time, state.sunPhase)) / FADE, 0, 1);
      if (shown <= 0) continue;
      const s = tileSize(tile);
      const up = new THREE.Vector3(...tile.center).normalize();
      const from = tileTop(tile);
      const next = w.path.length ? tileTop(world.tiles[w.path[0]]) : null;
      const pos = next ? from.clone().lerp(next, w.progress) : from.clone();
      const fwd = (next ? next.clone().sub(from) : new THREE.Vector3(1, 0, 0)).projectOnPlane(up).normalize();
      if (fwd.lengthSq() < 0.5) fwd.set(0, 0, 1).projectOnPlane(up).normalize();
      const side = new THREE.Vector3().crossVectors(up, fwd);
      // The wolf model's head points along -Z, so turn it to face its heading (and put the eyes on its head).
      const rot = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(side.clone().negate(), up, fwd.clone().negate()));
      const scale = s * WOLF_SCALE * (0.4 + 0.6 * shown);
      addPlacement(groups, 'wolf', { matrix: new THREE.Matrix4().compose(pos, rot, new THREE.Vector3(scale, scale, scale)) });
      const head = pos.clone().addScaledVector(up, scale * EYE_UP).addScaledVector(fwd, scale * EYE_FWD);
      glows.push({ pos: head.clone().addScaledVector(up, scale * 0.02), up, size: HALO_SCREEN, opacity: shown, halo: true });
      for (const dir of [-1, 1]) {
        glows.push({ pos: head.clone().addScaledVector(side, dir * scale * EYE_SIDE), up, size: s * 0.24, opacity: shown, halo: false });
      }
    }
    return { groups, glows };
  }, [world, state]);

  // Glows ignore depth so trees and peaks can't hide them; hide the ones on the planet's far side instead.
  const group = useRef<THREE.Group>(null);
  useFrame(({ camera }) => {
    for (const child of group.current?.children ?? []) {
      const up = child.userData.up as THREE.Vector3 | undefined;
      if (up) child.visible = toCamera.copy(camera.position).sub(child.position).dot(up) > 0;
    }
  });

  return (
    <group>
      <Suspense fallback={null}>
        <ModelGroups groups={groups} />
      </Suspense>
      <group ref={group}>
        {glows.map((g, i) => (
          <GlowSprite key={i} g={g} />
        ))}
      </group>
    </group>
  );
};
