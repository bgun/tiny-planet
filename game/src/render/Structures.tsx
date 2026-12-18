import { Suspense, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import type { World } from '../engine/mapgen';
import type { GameState, Structure } from '../engine/state';
import { ECONOMY, FORTIFICATIONS, TERRAIN } from '../rules';
import { buildingDef } from '../engine/logic';
import { PLANET_RADIUS, tileHash, tileQuaternion, tileRadius, tileSize, tileTop } from './geometry';
import { addPlacement, BURNED, ModelGroups, type Placement } from './Models';
import { torchStore } from './torchStore';
import { withTorchlight } from './torchlight';

/** Roads and bridges take torchlight like everything else. */
const roadMaterial = withTorchlight(new THREE.MeshStandardMaterial({ roughness: 0.95 }), 'road');

const ROAD_LIFT = 0.012;
/** Bridge decks sit a little above land height, so they read as raised spans over the water. */
const DECK_RADIUS = PLANET_RADIUS * (1 + TERRAIN.plains.height) + 0.05;
const BRIDGE_DECK = new THREE.Color('#b5afa6');
const BRIDGE_PIER = new THREE.Color('#8d867c');
/** Roads belong to nobody, so they all look the same. */
const ROAD_COLOR = new THREE.Color('#cdbf9b');

/** Everything links up visually: buildings work as roads too. */
const connects = (s?: Structure) => !!s;

// --- Roads: one instanced mesh of thin boxes between connected tile centers ----------

const roadBox = new THREE.BoxGeometry(1, 1, 1);

const RoadNetwork = ({ world, state }: { world: World; state: GameState }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  const invalidate = useThree((s) => s.invalidate);

  const segments = useMemo(() => {
    const out: { matrix: THREE.Matrix4; color: THREE.Color }[] = [];
    const m = new THREE.Matrix4();
    const at = (tile: World['tiles'][number], radius: number) =>
      new THREE.Vector3(tile.center[0], tile.center[1], tile.center[2]).multiplyScalar(radius);
    /** A box from `from` to `to`, `width` wide and `height` tall, with its top face at the given points. */
    const span = (from: THREE.Vector3, to: THREE.Vector3, width: number, height: number, color: THREE.Color) => {
      const mid = from.clone().add(to).multiplyScalar(0.5);
      const up = mid.clone().normalize();
      m.lookAt(from, to, up);
      const q = new THREE.Quaternion().setFromRotationMatrix(m);
      out.push({
        matrix: new THREE.Matrix4().compose(mid.addScaledVector(up, -height / 2), q, new THREE.Vector3(width, height, from.distanceTo(to))),
        color,
      });
    };

    for (const [key, s] of Object.entries(state.structures)) {
      const a = Number(key);
      if (!connects(s)) continue;
      const tileA = world.tiles[a];
      const size = tileSize(tileA);

      if (s.kind === 'bridge') {
        // Stone pier from the water up to the deck, topped by a deck slab.
        const base = tileRadius(tileA);
        const pierH = DECK_RADIUS - base;
        out.push({
          matrix: new THREE.Matrix4().compose(at(tileA, base + pierH / 2), tileQuaternion(tileA), new THREE.Vector3(size * 0.3, pierH, size * 0.3)),
          color: BRIDGE_PIER,
        });
        out.push({
          matrix: new THREE.Matrix4().compose(at(tileA, DECK_RADIUS - size * 0.06), tileQuaternion(tileA), new THREE.Vector3(size * 0.46, size * 0.12, size * 0.46)),
          color: BRIDGE_DECK,
        });
      } else {
        // A small pad so a lone road tile is visible.
        const width = size * 0.2;
        out.push({
          matrix: new THREE.Matrix4().compose(tileTop(tileA, ROAD_LIFT), tileQuaternion(tileA), new THREE.Vector3(width * 1.6, width * 0.25, width * 1.6)),
          color: ROAD_COLOR,
        });
      }

      for (const b of tileA.neighbors) {
        const sb = state.structures[b];
        if (!connects(sb) || b < a) continue; // draw each pair once
        const tileB = world.tiles[b];
        if (s.kind === 'bridge' || sb?.kind === 'bridge') {
          // Deck span at a level height between the two tiles.
          span(at(tileA, DECK_RADIUS), at(tileB, DECK_RADIUS), size * 0.34, size * 0.12, BRIDGE_DECK);
        } else {
          const width = size * 0.2;
          span(tileTop(tileA, ROAD_LIFT + width * 0.125), tileTop(tileB, ROAD_LIFT + width * 0.125), width, width * 0.25, ROAD_COLOR);
        }
      }
    }
    return out;
  }, [world, state]);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    segments.forEach((seg, i) => {
      mesh.setMatrixAt(i, seg.matrix);
      mesh.setColorAt(i, seg.color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    invalidate();
  }, [segments, invalidate]);

  if (!segments.length) return null;
  return (
    <instancedMesh
      key={segments.length}
      ref={ref}
      args={[roadBox, roadMaterial, segments.length]}
      raycast={() => null}
      castShadow
      receiveShadow
    />
  );
};

// --- Settlements, buildings & walls: Blender models (see models/README.md) -----------------------

/** Blender units → tile sizes. Settlements nearly fill their hex; buildings are smaller. */
const SETTLEMENT_SCALE = 1.15;
const BUILDING_SCALE = 1.5;
const MOUNTAIN_BUILDING_SCALE = 1.1;
const WALL_HEIGHT = 0.9;
const Y_AXIS = new THREE.Vector3(0, 1, 0);

const placeOnTile = (world: World, tile: number, scale: number, offset = new THREE.Vector3()) => {
  const t = world.tiles[tile];
  const s = tileSize(t);
  const q = tileQuaternion(t);
  const rot = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(Y_AXIS, tileHash(tile, 7) * Math.PI * 2));
  const pos = tileTop(t).add(offset.clone().multiplyScalar(s).applyQuaternion(q));
  return new THREE.Matrix4().compose(pos, rot, new THREE.Vector3(s * scale, s * scale, s * scale));
};

/** The two corners an adjacent pair of tiles share (their common edge). */
const sharedEdge = (world: World, a: number, b: number): [THREE.Vector3, THREE.Vector3] | null => {
  const cb = world.tiles[b].corners;
  const shared = world.tiles[a].corners.filter((c) => cb.some((d) => Math.abs(c[0] - d[0]) + Math.abs(c[1] - d[1]) + Math.abs(c[2] - d[2]) < 1e-6));
  if (shared.length < 2) return null;
  return [new THREE.Vector3(...shared[0]), new THREE.Vector3(...shared[1])];
};

/** Wall segments along the outer edge of each player's fortified area (fortified hexes + the settlements they touch). */
const wallPlacements = (world: World, state: GameState): Placement[] => {
  const out: Placement[] = [];
  for (const [key, owner] of Object.entries(state.forts)) {
    const tile = Number(key);
    const inRegion = (t: number) => {
      const st = state.structures[t];
      return state.forts[t] === owner || (st?.kind === 'settlement' && st.owner === owner);
    };
    const t = world.tiles[tile];
    const r = tileRadius(t);
    const s = tileSize(t);
    for (const nb of t.neighbors) {
      if (inRegion(nb)) continue;
      const edge = sharedEdge(world, tile, nb);
      if (!edge) continue;
      // Pull the wall slightly inside the fortified hex so it sits on its edge, not over the neighbor.
      const center = new THREE.Vector3(...t.center);
      const [a, b] = edge.map((c) => c.lerp(center, 0.06).normalize().multiplyScalar(r));
      const mid = a.clone().add(b).multiplyScalar(0.5);
      const xAxis = b.clone().sub(a).normalize();
      const yAxis = mid.clone().normalize();
      const zAxis = xAxis.clone().cross(yAxis).normalize();
      const rot = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis));
      out.push({ matrix: new THREE.Matrix4().compose(mid, rot, new THREE.Vector3(a.distanceTo(b), s * WALL_HEIGHT, s * WALL_HEIGHT)) });
    }
  }
  return out;
};

const StructureModels = ({ world, state }: { world: World; state: GameState }) => {
  const groups = useMemo(() => {
    const out = new Map<string, Placement[]>();
    for (const [key, st] of Object.entries(state.structures)) {
      const tile = Number(key);
      if (st.kind === 'settlement') {
        const team = new THREE.Color(state.players[st.owner].color);
        addPlacement(out, FORTIFICATIONS[st.level - 1].model, { matrix: placeOnTile(world, tile, SETTLEMENT_SCALE), team });
      } else if (st.kind === 'building') {
        const team = new THREE.Color(state.players[st.owner].color);
        // On mountains, tuck the building beside the peak.
        const mountain = world.tiles[tile].terrain === 'mountain';
        // A building site grows from a small frame to full size while its villager works on it.
        const grow = st.site ? (st.site.arrived ? 0.45 + 0.55 * (1 - st.site.left / ECONOMY.buildSeconds) : 0.4) : 1;
        const matrix = mountain
          ? placeOnTile(world, tile, MOUNTAIN_BUILDING_SCALE * grow, new THREE.Vector3(-0.45, 0, 0.45))
          : placeOnTile(world, tile, BUILDING_SCALE * grow);
        const model = buildingDef(st.building).model ?? st.building;
        // Burned buildings use a blackened copy of the model.
        addPlacement(out, st.burned ? `${model}${BURNED}` : model, { matrix, team });
      }
    }
    // Every standing building and settlement glows a little at night (burned ones are dark).
    torchStore.lamps = Object.entries(state.structures)
      .filter(([, st]) => st.kind === 'settlement' || (st.kind === 'building' && !st.burned && !st.site))
      .map(([key]) => {
        const t = world.tiles[Number(key)];
        return tileTop(t).addScaledVector(new THREE.Vector3(...t.center), tileSize(t) * 0.6);
      });
    const walls = wallPlacements(world, state);
    if (walls.length) out.set('wall', walls);
    return out;
  }, [world, state]);
  return <ModelGroups groups={groups} />;
};

export const Structures = ({ world, state }: { world: World; state: GameState }) => (
  <group>
    <RoadNetwork world={world} state={state} />
    <Suspense fallback={null}>
      <StructureModels world={world} state={state} />
    </Suspense>
  </group>
);
