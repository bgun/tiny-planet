// Villager counts floating over each settlement, with a ring that fills toward the next villager.
// A plain DOM overlay over the canvas, positioned from the scene camera every frame.
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { World } from '../engine/mapgen';
import type { GameState } from '../engine/state';
import { ECONOMY } from '../rules';
import { cameraStore } from './cameraStore';
import { tileSize, tileTop } from './geometry';

const RING = 2 * Math.PI * 9;
const v = new THREE.Vector3();

export const SettlementLabels = ({ world, state }: { world: World; state: GameState }) => {
  const els = useRef(new Map<number, HTMLDivElement>());
  const towns = Object.entries(state.structures).flatMap(([key, s]) => (s.kind === 'settlement' ? [{ tile: Number(key), s }] : []));

  useEffect(() => {
    let frame = 0;
    const place = () => {
      frame = requestAnimationFrame(place);
      const cam = cameraStore.camera;
      if (!cam) return;
      for (const [tileId, el] of els.current) {
        const tile = world.tiles[tileId];
        const facing = tile.center[0] * cam.position.x + tile.center[1] * cam.position.y + tile.center[2] * cam.position.z > 0;
        v.copy(tileTop(tile)).addScaledVector(new THREE.Vector3(...tile.center), tileSize(tile) * 1.4).project(cam);
        const onScreen = facing && v.z < 1 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2;
        el.style.display = onScreen ? 'flex' : 'none';
        if (onScreen) {
          el.style.transform = `translate(-50%, -50%) translate(${((v.x + 1) / 2) * cameraStore.width}px, ${((1 - v.y) / 2) * cameraStore.height}px)`;
        }
      }
    };
    frame = requestAnimationFrame(place);
    return () => cancelAnimationFrame(frame);
  }, [world]);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {towns.map(({ tile, s }) => {
        const full = s.growth >= ECONOMY.growthSeconds - 0.05;
        return (
          <div
            key={tile}
            ref={(el) => {
              if (el) els.current.set(tile, el);
              else els.current.delete(tile);
            }}
            className="absolute left-0 top-0 hidden items-center gap-1 whitespace-nowrap rounded-full bg-slate-950/75 py-0.5 pl-0.5 pr-2 text-xs font-semibold text-white shadow"
          >
            <svg viewBox="0 0 22 22" aria-hidden className="h-[1.375rem] w-[1.375rem]">
              <circle cx="11" cy="11" r="9" fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="3" />
              <circle
                cx="11"
                cy="11"
                r="9"
                fill="none"
                stroke={full ? '#fbbf24' : state.players[s.owner].color}
                strokeWidth="3"
                strokeDasharray={RING}
                strokeDashoffset={RING * (1 - Math.min(1, s.growth / ECONOMY.growthSeconds))}
                transform="rotate(-90 11 11)"
              />
            </svg>
            👥{s.villagers}
          </div>
        );
      })}
    </div>
  );
};
