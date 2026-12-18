import { Suspense, useMemo } from 'react';
import * as THREE from 'three';
import type { World } from '../engine/mapgen';
import type { GameState, Unit } from '../engine/state';
import { unitDef } from '../engine/logic';
import { tileQuaternion, tileSize, tileTop } from './geometry';
import { addPlacement, ModelGroups, type Placement } from './Models';
import { torchStore } from './torchStore';
import { torchLit } from './torchSpots';

/** Where up to 6 units stand on a tile (fractions of the tile size). */
export const SPOTS: [number, number][] = [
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
/** Villagers on their way to build are drawn smaller than troops, in a paler team color. */
const VILLAGER_SCALE = 0.7;
/** Torchlight sits this high above a unit (tile sizes), above the treetops so forests don't hide it. */
const TORCH_HEIGHT = 1.6;
const Y_AXIS = new THREE.Vector3(0, 1, 0);

/** A unit's position: on its tile, or part-way to the next one while walking. */
export const unitPosition = (world: World, u: Unit, spot: [number, number]) => {
  const tile = world.tiles[u.tile];
  const s = tileSize(tile);
  const from = tileTop(tile).add(new THREE.Vector3(spot[0] * s, 0, spot[1] * s).applyQuaternion(tileQuaternion(tile)));
  if (!u.path.length || u.progress <= 0) return { pos: from, facing: null as THREE.Vector3 | null };
  const next = world.tiles[u.path[0]];
  const to = tileTop(next);
  return { pos: from.lerp(to, Math.min(1, u.progress)), facing: to.clone().sub(tileTop(tile)) };
};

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
    const torches: THREE.Vector3[] = [];
    const byTile = new Map<number, Unit[]>();
    for (const u of state.units) byTile.set(u.tile, [...(byTile.get(u.tile) ?? []), u]);
    for (const [tileId, units] of byTile) {
      const tile = world.tiles[tileId];
      const s = tileSize(tile);
      const q = tileQuaternion(tile);
      const up = new THREE.Vector3(...tile.center);
      // Strongest first, so a big stack shows its best troops.
      const shown = [...units].sort((a, b) => unitDef(b.type).power - unitDef(a.type).power).slice(0, SPOTS.length);
      shown.forEach((u, i) => {
        const { pos, facing } = unitPosition(world, u, SPOTS[i]);
        // Walking units face where they're going; standing ones face outward from the tile center.
        let rot: THREE.Quaternion;
        if (facing) {
          const fwd = facing.projectOnPlane(up).normalize();
          rot = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, fwd), up, fwd));
        } else {
          const yaw = Math.atan2(SPOTS[i][0], SPOTS[i][1]) + Math.PI / 2;
          rot = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(Y_AXIS, yaw));
        }
        const selected = selectedUnits?.includes(u.id);
        const scale = s * UNIT_SCALE * (selected ? SELECTED_SCALE : 1);
        // Your units on the move get a brighter team color.
        const team = new THREE.Color(state.players[u.owner].color);
        if (u.owner === me && u.path.length) team.lerp(new THREE.Color('#ffffff'), 0.3);
        addPlacement(out, u.type, { matrix: new THREE.Matrix4().compose(pos, rot, new THREE.Vector3(scale, scale, scale)), team });
        // Its torch lights the ground around it while lit (twilight to sunrise).
        if (torchLit(tile, state.time, state.sunPhase) > 0) torches.push(pos.clone().addScaledVector(up, s * TORCH_HEIGHT));
      });
    }
    // Villagers walking out to build: small figures in team colors (no torches; they don't scare wolves).
    for (const w of state.workers) {
      const tile = world.tiles[w.tile];
      const s = tileSize(tile);
      const up = new THREE.Vector3(...tile.center);
      const from = tileTop(tile);
      const to = w.path.length ? tileTop(world.tiles[w.path[0]]) : from;
      const pos = from.clone().lerp(to, Math.min(1, w.progress));
      const fwd = to.clone().sub(from).projectOnPlane(up);
      if (fwd.lengthSq() < 1e-8) fwd.set(1, 0, 0).projectOnPlane(up);
      fwd.normalize();
      const rot = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, fwd), up, fwd));
      const scale = s * UNIT_SCALE * VILLAGER_SCALE;
      const team = new THREE.Color(state.players[w.owner].color).lerp(new THREE.Color('#f5e6c8'), 0.55);
      addPlacement(out, 'warrior', { matrix: new THREE.Matrix4().compose(pos, rot, new THREE.Vector3(scale, scale, scale)), team });
    }
    torchStore.positions = torches;
    return out;
  }, [world, state, selectedUnits, me]);

  return (
    <Suspense fallback={null}>
      <ModelGroups groups={groups} />
    </Suspense>
  );
};
