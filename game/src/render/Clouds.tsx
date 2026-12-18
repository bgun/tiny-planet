// Drifting soft-sprite clouds with soft shadows on the surface. Purely visual; tune in rules/visuals.ts.
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { sunDirection } from '../engine/sun';
import { renderTime } from './clock';
import { makeRng } from '../engine/rng';
import { CLOUDS } from '../rules';
import { PLANET_RADIUS } from './geometry';

const CLUSTER_ANGLE = CLOUDS.size;
const PUFFS_PER_CLUSTER = CLOUDS.puffs;
/**
 * Sprite size (radians), independent of cloud size: big clouds are made of more sprites, not bigger ones,
 * so a sprite tilted toward the camera never dips into the terrain.
 */
const SPRITE_ANGLE = 0.26;
/** Shadows sit just above the land tops, curved to the planet. */
const SHADOW_RADIUS = PLANET_RADIUS * 1.052;
/** Fixed "sun" offset so shadows land beside their clouds rather than hidden right under them. */
const SHADOW_SHIFT = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.05, -0.07, 0));

interface Cluster {
  /** Drift axis (mostly east–west) and speed. */
  axis: THREE.Vector3;
  speed: number;
  /** Rotation that places the cluster at time 0. */
  start: THREE.Quaternion;
  /** Sprites: position in the cluster frame (+Y = up from the planet) and size. */
  puffs: { offset: THREE.Vector3; scale: THREE.Vector3 }[];
}

const UP = new THREE.Vector3(0, 1, 0);

const makeClusters = (seed: number): Cluster[] => {
  const rng = makeRng(seed ^ 0xc10d);
  const capFraction = (1 - Math.cos(CLUSTER_ANGLE)) / 2;
  const count = Math.round(CLOUDS.coverage / capFraction);
  const r = PLANET_RADIUS * CLOUDS.altitude;
  const unit = () => {
    const z = rng.next() * 2 - 1;
    const t = rng.next() * Math.PI * 2;
    const s = Math.sqrt(1 - z * z);
    return new THREE.Vector3(s * Math.cos(t), z, s * Math.sin(t));
  };
  return Array.from({ length: count }, () => {
    const dir = unit();
    const axis = UP.clone().add(unit().multiplyScalar(0.35)).normalize();
    const size = r * CLUSTER_ANGLE;
    // Kept small enough that a sprite tilted toward the camera doesn't dip into the terrain.
    const puffs = Array.from({ length: PUFFS_PER_CLUSTER }, (_, i) => {
      const spread = i === 0 ? 0 : size * 0.85 * Math.sqrt(rng.next());
      const a = rng.next() * Math.PI * 2;
      const d = r * SPRITE_ANGLE * (i === 0 ? 1.2 : 0.7 + rng.next() * 0.5);
      return {
        offset: new THREE.Vector3(Math.cos(a) * spread, 0, Math.sin(a) * spread),
        scale: new THREE.Vector3(d, d, 1),
      };
    });
    return {
      axis,
      speed: CLOUDS.speed * (0.6 + rng.next() * 0.8),
      start: new THREE.Quaternion().setFromUnitVectors(UP, dir),
      puffs,
    };
  });
};

const puffGeometry = new THREE.PlaneGeometry(1, 1);
/** Sprites overlap ~2× in a cloud's core, so each one is fainter than the cloud's target opacity. */
const SPRITE_ALPHA = 0.6;

/** Soft round blob: opaque-ish center feathering to nothing at the edge. */
export const puffTexture = (() => {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.75)');
  g.addColorStop(0.7, 'rgba(255,255,255,0.25)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
})();
const shadowGeometry = new THREE.SphereGeometry(SHADOW_RADIUS, 20, 6, 0, Math.PI * 2, 0, CLUSTER_ANGLE * 1.25);

/**
 * Alpha falls off from the cap's center to its rim (sphere-cap UV v: 1 at the pole → 0 at the rim).
 * alphaMap reads the green channel, so this is a white→black gradient.
 */
const shadowTexture = (() => {
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 64);
  g.addColorStop(0, '#fff');
  g.addColorStop(0.5, '#b3b3b3');
  g.addColorStop(1, '#000');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1, 64);
  const tex = new THREE.CanvasTexture(canvas);
  return tex;
})();

/** Cloud color in full sun and at night (they're unlit sprites, so we shade them by hand). */
const DAY = new THREE.Color('#f4f7fb');
const NIGHT = new THREE.Color('#1c2230');

export const Clouds = ({ seed, time, phase }: { seed: number; time: number; phase: number }) => {
  const latest = useRef({ time, phase });
  latest.current = { time, phase };
  const clusters = useMemo(() => makeClusters(seed), [seed]);
  const puffRef = useRef<THREE.InstancedMesh>(null);
  const shadowRef = useRef<THREE.InstancedMesh>(null);
  const puffCount = clusters.length * PUFFS_PER_CLUSTER;


  const scratch = useMemo(
    () => ({
      q: new THREE.Quaternion(),
      drift: new THREE.Quaternion(),
      m: new THREE.Matrix4(),
      pos: new THREE.Vector3(),
      one: new THREE.Vector3(1, 1, 1),
      shifted: new THREE.Quaternion(),
      sun: new THREE.Vector3(),
      color: new THREE.Color(),
    }),
    [],
  );

  useFrame(({ clock, camera }) => {
    const puffs = puffRef.current;
    const shadows = shadowRef.current;
    if (!puffs || !shadows) return;
    // Fade out as the camera comes down toward the cloud layer, so we never fly through them.
    const above = camera.position.length() / PLANET_RADIUS - CLOUDS.altitude;
    const fade = THREE.MathUtils.smoothstep(above, 0.05, CLOUDS.fadeDistance);
    (puffs.material as THREE.MeshBasicMaterial).opacity = (1 - CLOUDS.transparency) * SPRITE_ALPHA * fade;
    (shadows.material as THREE.MeshBasicMaterial).opacity = CLOUDS.shadowOpacity * fade;
    puffs.visible = shadows.visible = fade > 0.01;
    const t = clock.elapsedTime;
    const r = PLANET_RADIUS * CLOUDS.altitude;
    const { q, drift, m, pos, one, shifted, sun, color } = scratch;
    sun.fromArray(sunDirection(renderTime(latest.current.time), latest.current.phase));
    clusters.forEach((c, ci) => {
      drift.setFromAxisAngle(c.axis, c.speed * t);
      q.copy(drift).multiply(c.start); // cluster frame: +Y points away from the planet
      c.puffs.forEach((p, pi) => {
        pos.set(p.offset.x, p.offset.y + r, p.offset.z).applyQuaternion(q);
        m.compose(pos, camera.quaternion, p.scale); // billboard: always face the camera
        puffs.setMatrixAt(ci * PUFFS_PER_CLUSTER + pi, m);
        // Lit side white, night side dark, with a soft dusk in between.
        const light = THREE.MathUtils.smoothstep(pos.dot(sun) / r, -0.25, 0.3);
        puffs.setColorAt(ci * PUFFS_PER_CLUSTER + pi, color.copy(NIGHT).lerp(DAY, light));
      });
      m.compose(pos.set(0, 0, 0), shifted.copy(SHADOW_SHIFT).multiply(q), one);
      shadows.setMatrixAt(ci, m);
    });
    puffs.instanceMatrix.needsUpdate = true;
    if (puffs.instanceColor) puffs.instanceColor.needsUpdate = true;
    shadows.instanceMatrix.needsUpdate = true;
  });

  if (!CLOUDS.enabled || !clusters.length) return null;
  return (
    <group>
      <instancedMesh
        ref={shadowRef}
        args={[shadowGeometry, undefined, clusters.length]}
        raycast={() => null}
        renderOrder={1}
        frustumCulled={false}
      >
        <meshBasicMaterial color="#000" alphaMap={shadowTexture} transparent opacity={CLOUDS.shadowOpacity} depthWrite={false} />
      </instancedMesh>
      <instancedMesh ref={puffRef} args={[puffGeometry, undefined, puffCount]} raycast={() => null} renderOrder={3} frustumCulled={false}>
        {/* No depth writes: overlapping sprites blend into one soft cloud. */}
        <meshBasicMaterial color="#ffffff" map={puffTexture} transparent opacity={1 - CLOUDS.transparency} depthWrite={false} />
      </instancedMesh>
    </group>
  );
};
