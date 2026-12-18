// Feeds the shader torchlight (see torchlight.ts) every frame: sun direction, flicker, and the unit torches and
// building lamps nearest the camera. No real lights, so brightness is the same at every zoom level.
import { useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { World } from '../engine/mapgen';
import { sunDirection } from '../engine/sun';
import { TORCHES } from '../rules';
import { renderTime } from './clock';
import { tileSize } from './geometry';
import { torchUniforms } from './torchlight';
import { torchStore } from './torchStore';

const scratch: THREE.Vector3[] = [];

/** Copy the `max` points nearest the camera into a uniform array; returns how many. */
const nearest = (points: THREE.Vector3[], max: number, camera: THREE.Vector3, into: THREE.Vector3[]) => {
  let list = points;
  if (list.length > max) {
    scratch.length = 0;
    scratch.push(...list);
    scratch.sort((a, b) => a.distanceToSquared(camera) - b.distanceToSquared(camera));
    list = scratch.slice(0, max);
  }
  list.forEach((p, i) => into[i].copy(p));
  return list.length;
};

export const Torchlight = ({ world, time, phase }: { world: World; time: number; phase: number }) => {
  const latest = useRef({ time, phase });
  latest.current = { time, phase };
  useFrame(({ camera, clock }) => {
    const u = torchUniforms;
    u.uTorchSun.value.fromArray(sunDirection(renderTime(latest.current.time), latest.current.phase));
    u.uTorchTime.value = clock.elapsedTime;
    const size = tileSize(world.tiles[0]);
    u.uTorchRadius.value = size * TORCHES.radius;
    u.uLampRadius.value = size * TORCHES.lampRadius;
    u.uTorchCount.value = nearest(torchStore.positions, TORCHES.max, camera.position, u.uTorches.value);
    u.uLampCount.value = nearest(torchStore.lamps, TORCHES.lampMax, camera.position, u.uLamps.value);
  });
  return null;
};
