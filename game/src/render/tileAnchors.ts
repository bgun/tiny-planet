// Pin DOM overlays (labels, rings, speech bubbles) to tiles: each frame, place every registered element at its tile's
// spot on screen, lifted `lift` tile sizes off the ground, and hide it when that tile faces away or is off screen.
// Something walking between tiles can be followed too: pass the tile it's heading to and how far along it is.
import { useCallback, useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { World } from '../engine/mapgen';
import { cameraStore } from './cameraStore';
import { tileSize, tileTop } from './geometry';

const v = new THREE.Vector3();
const up = new THREE.Vector3();
const to = new THREE.Vector3();

/** Returns `anchor(key, tile, next?, t?)`: a ref callback pinning an element (one per key) over `tile`, or `t` of the way to `next`. */
export const useTileAnchors = (world: World, lift: number, display = 'flex') => {
  const els = useRef(new Map<string, { el: HTMLElement; tile: number; next?: number; t: number }>());

  useEffect(() => {
    let frame = 0;
    const place = () => {
      frame = requestAnimationFrame(place);
      const cam = cameraStore.camera;
      if (!cam) return;
      for (const { el, tile: id, next, t } of els.current.values()) {
        const tile = world.tiles[id];
        v.copy(tileTop(tile));
        if (next !== undefined && t > 0) v.lerp(to.copy(tileTop(world.tiles[next])), Math.min(1, t));
        const facing = tile.center[0] * cam.position.x + tile.center[1] * cam.position.y + tile.center[2] * cam.position.z > 0;
        v.addScaledVector(up.set(...tile.center), tileSize(tile) * lift).project(cam);
        const onScreen = facing && v.z < 1 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2;
        el.style.display = onScreen ? display : 'none';
        if (onScreen) el.style.translate = `${((v.x + 1) / 2) * cameraStore.width}px ${((1 - v.y) / 2) * cameraStore.height}px`;
      }
    };
    frame = requestAnimationFrame(place);
    return () => cancelAnimationFrame(frame);
  }, [world, lift, display]);

  return useCallback(
    (key: string, tile: number, next?: number, t = 0) => (el: HTMLElement | null) => {
      if (el) els.current.set(key, { el, tile, next, t });
      else els.current.delete(key);
    },
    [],
  );
};
