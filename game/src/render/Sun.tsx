// The sun: a bright disc circling the equator far out in space, and the light (with shadows) it casts.
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { sunDirection } from '../engine/sun';
import { renderTime } from './clock';
import { PLANET_RADIUS } from './geometry';

const SUN_DISTANCE = 70;
const LIGHT_DISTANCE = 20;
/** Half-size of the shadow camera: covers the whole planet plus clouds. */
const SHADOW_HALF = PLANET_RADIUS * 1.3;

const glowTexture = (() => {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,250,230,1)');
  g.addColorStop(0.2, 'rgba(255,230,170,0.85)');
  g.addColorStop(0.5, 'rgba(255,190,110,0.25)');
  g.addColorStop(1, 'rgba(255,170,90,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
})();

/** How often the shadow map is redrawn. */
const SHADOW_EVERY_MS = 100;

export const Sun = ({ time, phase }: { time: number; phase: number }) => {
  const light = useRef<THREE.DirectionalLight>(null);
  const disc = useRef<THREE.Group>(null);
  const latest = useRef({ time, phase });
  latest.current = { time, phase };
  const target = useMemo(() => new THREE.Object3D(), []);
  const dir = useMemo(() => new THREE.Vector3(), []);

  const lastShadow = useRef(-Infinity);
  useFrame(({ gl }) => {
    // The sun creeps (2° a second), so the shadow map is redrawn about 10 times a second rather than every frame:
    // it's a second full draw of the scene from the sun's side. Units' shadows trail by at most a tenth of a second.
    gl.shadowMap.autoUpdate = false;
    const now = performance.now();
    if (now - lastShadow.current >= SHADOW_EVERY_MS) {
      gl.shadowMap.needsUpdate = true;
      lastShadow.current = now;
    }
    const [x, y, z] = sunDirection(renderTime(latest.current.time), latest.current.phase);
    dir.set(x, y, z);
    light.current?.position.copy(dir).multiplyScalar(LIGHT_DISTANCE);
    disc.current?.position.copy(dir).multiplyScalar(SUN_DISTANCE);
  });

  return (
    <>
      <primitive object={target} />
      <directionalLight
        ref={light}
        target={target}
        intensity={2.6}
        color="#fff4e0"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-left={-SHADOW_HALF}
        shadow-camera-right={SHADOW_HALF}
        shadow-camera-top={SHADOW_HALF}
        shadow-camera-bottom={-SHADOW_HALF}
        shadow-camera-near={LIGHT_DISTANCE - SHADOW_HALF * 1.5}
        shadow-camera-far={LIGHT_DISTANCE + SHADOW_HALF * 1.5}
      />
      <group ref={disc}>
        <mesh raycast={() => null}>
          <sphereGeometry args={[2.2, 24, 16]} />
          <meshBasicMaterial color="#fff6d8" toneMapped={false} />
        </mesh>
        <sprite scale={[16, 16, 1]} raycast={() => null}>
          <spriteMaterial map={glowTexture} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
        </sprite>
      </group>
    </>
  );
};
