import { Suspense, useMemo } from 'react';
import * as THREE from 'three';
import type { World } from '../engine/mapgen';
import type { GameState, Unit } from '../engine/state';
import { unitDef } from '../engine/logic';
import { tileQuaternion, tileSize, tileTop } from './geometry';
import { addPlacement, ModelGroups, type Placement } from './Models';

/** Where up to 6 units stand on a tile (fractions of the tile size). */
const SPOTS: [number, number][] = [
  [0.38, 0.38],
  [-0.4, 0.3],
  [0.35, -0.4],
  [-0.38, -0.35],
  [0.0, 0.55],
  [0.0, -0.55],
];

/** Blender units → world: models are ~1 unit tall; a unit stands about half a tile tall. */
const UNIT_SCALE = 1.1;
const SELECTED_SCALE = 1.35;
const Y_AXIS = new THREE.Vector3(0, 1, 0);

export const Units = ({
  world,
  state,
  selectedUnits,
  me,
}: {
  world: World;
  state: GameState;
  selectedUnits: number[] | null;
  me: number;
}) => {
  const groups = useMemo(() => {
    const out = new Map<string, Placement[]>();
    const byTile = new Map<number, Unit[]>();
    for (const u of state.units) byTile.set(u.tile, [...(byTile.get(u.tile) ?? []), u]);
    for (const [tileId, units] of byTile) {
      const tile = world.tiles[tileId];
      const s = tileSize(tile);
      const q = tileQuaternion(tile);
      // Strongest first, so a big stack shows its best troops.
      const shown = [...units].sort((a, b) => unitDef(b.type).power - unitDef(a.type).power).slice(0, SPOTS.length);
      shown.forEach((u, i) => {
        const [dx, dz] = SPOTS[i];
        const pos = tileTop(tile).add(new THREE.Vector3(dx * s, 0, dz * s).applyQuaternion(q));
        // Face roughly outward from the tile center, a little varied.
        const yaw = Math.atan2(dx, dz) + Math.PI / 2;
        const rot = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(Y_AXIS, yaw));
        const selected = selectedUnits?.includes(u.id);
        const scale = s * UNIT_SCALE * (selected ? SELECTED_SCALE : 1);
        // Units that can still act this turn get a brighter team color.
        const active = u.owner === state.current && u.owner === me && u.movesLeft > 0;
        const team = new THREE.Color(state.players[u.owner].color);
        if (active) team.lerp(new THREE.Color('#ffffff'), 0.3);
        addPlacement(out, u.type, { matrix: new THREE.Matrix4().compose(pos, rot, new THREE.Vector3(scale, scale, scale)), team });
      });
    }
    return out;
  }, [world, state, selectedUnits, me]);

  return (
    <Suspense fallback={null}>
      <ModelGroups groups={groups} />
    </Suspense>
  );
};
