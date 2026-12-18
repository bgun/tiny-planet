// A puff of smoke wherever a building or settlement appears, is upgraded or is disbanded. Purely visual.
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import type { World } from '../engine/mapgen';
import type { GameState, Structure } from '../engine/state';
import { PUFFS } from '../rules';
import { tileHash, tileQuaternion, tileSize, tileTop } from './geometry';
import { puffTexture } from './Clouds';

/** At most this many puffs start at once (e.g. after a long opponent turn). */
const MAX_NEW = 12;

/** What a tile's structure looks like, for spotting changes: '' for nothing or just a road/bridge. */
const signature = (s: Structure | undefined) =>
  s?.kind === 'building' ? `b:${s.building}` : s?.kind === 'settlement' ? `s:${s.level}` : '';

/** Tiles whose building or settlement was created, upgraded or removed between two states. */
const changedTiles = (prev: GameState['structures'], next: GameState['structures']) => {
  const tiles = new Set([...Object.keys(prev), ...Object.keys(next)].map(Number));
  return [...tiles].filter((t) => signature(prev[t]) !== signature(next[t]));
};

interface Puff {
  start: number;
  sprites: { sprite: THREE.Sprite; from: THREE.Vector3; to: THREE.Vector3; size: number }[];
}

export const Puffs = ({ world, state }: { world: World; state: GameState }) => {
  const group = useRef<THREE.Group>(null);
  const puffs = useRef<Puff[]>([]);
  const prev = useRef<{ world: World; structures: GameState['structures'] } | null>(null);
  const pending = useRef<number[]>([]);
  const invalidate = useThree((s) => s.invalidate);
  const material = useMemo(
    () =>
      new THREE.SpriteMaterial({
        map: puffTexture,
        color: PUFFS.color,
        transparent: true,
        depthWrite: false,
        opacity: PUFFS.opacity,
      }),
    [],
  );

  useEffect(() => {
    const last = prev.current;
    prev.current = { world, structures: state.structures };
    // A new game (or the first render) isn't a change worth puffing about.
    if (!last || last.world !== world || last.structures === state.structures) return;
    pending.current.push(...changedTiles(last.structures, state.structures).slice(0, MAX_NEW));
    if (pending.current.length) invalidate();
  }, [world, state.structures, invalidate]);

  useFrame(({ clock }) => {
    const g = group.current;
    if (!g) return;
    const now = clock.elapsedTime;

    for (const tileId of pending.current.splice(0)) {
      const tile = world.tiles[tileId];
      const s = tileSize(tile);
      const q = tileQuaternion(tile);
      const base = tileTop(tile, s * 0.15);
      const sprites = Array.from({ length: PUFFS.sprites }, (_, i) => {
        const a = (i / PUFFS.sprites) * Math.PI * 2 + tileHash(tileId, i) * 0.8;
        const out = s * (0.6 + tileHash(tileId, i + 50) * 0.45);
        const up = s * (0.25 + tileHash(tileId, i + 90) * 0.45);
        const sprite = new THREE.Sprite(material.clone());
        sprite.renderOrder = 4;
        sprite.raycast = () => {};
        g.add(sprite);
        return {
          sprite,
          from: base.clone(),
          to: base.clone().add(new THREE.Vector3(Math.cos(a) * out, up, Math.sin(a) * out).applyQuaternion(q)),
          size: s * (0.8 + tileHash(tileId, i + 130) * 0.5),
        };
      });
      puffs.current.push({ start: now, sprites });
    }

    puffs.current = puffs.current.filter((p) => {
      const t = (now - p.start) / PUFFS.duration;
      if (t >= 1) {
        for (const { sprite } of p.sprites) {
          g.remove(sprite);
          sprite.material.dispose();
        }
        return false;
      }
      const burst = 1 - (1 - t) ** 3; // fast out, slow settle
      for (const { sprite, from, to, size } of p.sprites) {
        sprite.position.lerpVectors(from, to, burst);
        sprite.scale.setScalar(size * (0.5 + burst));
        sprite.material.opacity = PUFFS.opacity * Math.min(1, (1 - t) * 1.6);
      }
      return true;
    });

    if (puffs.current.length) invalidate();
  });

  return <group ref={group} />;
};
