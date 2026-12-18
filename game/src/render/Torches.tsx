// Real shadow-casting torchlight for the few units nearest the middle of the screen, when zoomed in.
// (Every torch also lights the ground cheaply in the planet shader; these add proper shadows close up.)
import { useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { TORCHES } from '../rules';
import { PLANET_RADIUS } from './geometry';
import { torchStore } from './torchStore';

const ndc = new THREE.Vector3();
/** Phones get fewer shadow-casting torches (each one is six extra shadow passes). */
const COUNT =
  typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches ? TORCHES.shadowsTouch : TORCHES.shadows;
const picks: { p: THREE.Vector3; d: number }[] = [];

export const Torches = () => {
  const lights = useRef<(THREE.PointLight | null)[]>([]);
  useFrame(({ camera, clock }) => {
    const near = camera.position.length() < PLANET_RADIUS * TORCHES.shadowZoom;
    // Facing us and closest to the screen center.
    picks.length = 0;
    if (near) {
      for (const p of torchStore.positions) {
        if (p.dot(camera.position) > 0) picks.push({ p, d: ndc.copy(p).project(camera).lengthSq() });
      }
      picks.sort((a, b) => a.d - b.d);
    }
    // Lights stay "visible" so materials never recompile; unused ones go dark and stop drawing shadow maps.
    lights.current.forEach((light, i) => {
      if (!light) return;
      const pick = picks[i];
      light.shadow.autoUpdate = !!pick;
      if (!pick) {
        light.intensity = 0;
        return;
      }
      light.position.copy(pick.p);
      light.intensity = 0.9 + 0.12 * Math.sin(clock.elapsedTime * 11 + i * 2.1) * Math.sin(clock.elapsedTime * 6.7 + i);
    });
  });
  return (
    <>
      {Array.from({ length: COUNT }, (_, i) => (
        <pointLight
          key={i}
          ref={(l) => {
            lights.current[i] = l;
          }}
          intensity={0}
          color="#ffb057"
          distance={1.4}
          decay={1.6}
          castShadow
          shadow-autoUpdate={false}
          shadow-mapSize={[256, 256]}
          shadow-bias={-0.002}
          shadow-camera-near={0.02}
          shadow-camera-far={1.4}
        />
      ))}
    </>
  );
};
