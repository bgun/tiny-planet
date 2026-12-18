// Night markers for troops: a ring in the player's color on the ground under each unit, so units stand out from
// buildings (and friend from foe) in the dark. They fade out in daylight. (Their torches are in TorchFlames.)
import { useMemo } from 'react';
import * as THREE from 'three';
import type { World } from '../engine/mapgen';
import { sunHeight } from '../engine/sun';
import type { GameState, Unit } from '../engine/state';
import { unitDef } from '../engine/logic';
import { tileQuaternion, tileSize } from './geometry';
import { SPOTS, unitPosition } from './Units';

/** Fully shown once the sun is this far below the horizon (sun-height units); gone above `NIGHT_END`. */
const NIGHT_FULL = -0.12;
const NIGHT_END = 0.2;

const ring = new THREE.RingGeometry(0.2, 0.32, 28).rotateX(-Math.PI / 2);

interface Marker {
  ground: THREE.Vector3;
  quat: THREE.Quaternion;
  size: number;
  color: THREE.Color;
  night: number;
}

export const UnitMarkers = ({ world, state }: { world: World; state: GameState }) => {
  const markers = useMemo(() => {
    const out: Marker[] = [];
    const byTile = new Map<number, Unit[]>();
    for (const u of state.units) byTile.set(u.tile, [...(byTile.get(u.tile) ?? []), u]);
    for (const [tileId, units] of byTile) {
      const tile = world.tiles[tileId];
      const night = THREE.MathUtils.clamp((NIGHT_END - sunHeight(tile, state.time, state.sunPhase)) / (NIGHT_END - NIGHT_FULL), 0, 1);
      if (night <= 0) continue;
      const s = tileSize(tile);
      const up = new THREE.Vector3(...tile.center).normalize();
      const quat = tileQuaternion(tile);
      // Same order and spots as the unit models (strongest first).
      const shown = [...units].sort((a, b) => unitDef(b.type).power - unitDef(a.type).power).slice(0, SPOTS.length);
      shown.forEach((u, i) => {
        const { pos } = unitPosition(world, u, SPOTS[i]);
        out.push({
          ground: pos.clone().addScaledVector(up, s * 0.02),
          quat,
          size: s,
          color: new THREE.Color(state.players[u.owner].color),
          night,
        });
      });
    }
    return out;
  }, [world, state]);

  return (
    <group>
      {markers.map((m, i) => (
        <group key={i}>
          <mesh geometry={ring} position={m.ground} quaternion={m.quat} scale={m.size} renderOrder={4} raycast={() => null}>
            <meshBasicMaterial color={m.color} transparent opacity={0.9 * m.night} depthWrite={false} toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
};
