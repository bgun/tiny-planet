// Walls, built from simple low-poly pieces. Walls are for ringing your holdings: a wall linked to its neighbors runs
// from its hex's center to each shared edge, with a gate in the middle where a road passes and a post otherwise. A
// lone wall on a road is a short wall straight across it, with a gate; any other lone wall is a tower. On a hex with a building or settlement the wall stops short of the middle and any
// tower stands off to one side. Wood is a brown palisade, stone is grey and a bit thicker; towers and posts wear the
// owner's color on top.
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import type { World } from '../engine/mapgen';
import type { GameState, Wall } from '../engine/state';
import { tileSize, tileTop } from './geometry';
import { withTorchlight } from './torchlight';

const LOOK = {
  wood: { color: new THREE.Color('#a8763f'), dark: new THREE.Color('#8a5c2e'), thick: 0.09, height: 0.3 },
  stone: { color: new THREE.Color('#c9c5bd'), dark: new THREE.Color('#aaa49a'), thick: 0.13, height: 0.36 },
};

const box = new THREE.BoxGeometry(1, 1, 1);
const cap = new THREE.ConeGeometry(0.75, 1, 4).rotateY(Math.PI / 4);
const material = withTorchlight(new THREE.MeshStandardMaterial({ roughness: 0.9 }), 'wall');

interface Piece {
  matrix: THREE.Matrix4;
  color: THREE.Color;
}

const v = (c: [number, number, number] | number[]) => new THREE.Vector3(c[0], c[1], c[2]);

/** Midpoint of the edge shared by tiles a and b, on a's surface. */
const edgeMid = (world: World, a: number, b: number) => {
  const cb = world.tiles[b].corners;
  const shared = world.tiles[a].corners.filter((c) => cb.some((d) => Math.abs(c[0] - d[0]) + Math.abs(c[1] - d[1]) + Math.abs(c[2] - d[2]) < 1e-6));
  const dir = shared.length >= 2 ? v(shared[0]).add(v(shared[1])) : v(world.tiles[a].center).add(v(world.tiles[b].center));
  return dir.normalize().multiplyScalar(tileTop(world.tiles[a]).length());
};

const pieces = (world: World, state: GameState) => {
  const blocks: Piece[] = [];
  const caps: Piece[] = [];
  /** A block standing on the ground at `at`: `w` wide (along `along`), `h` tall, `d` deep. */
  const block = (at: THREE.Vector3, along: THREE.Vector3, w: number, h: number, d: number, color: THREE.Color) => {
    const up = at.clone().normalize();
    const x = along.clone().projectOnPlane(up).normalize();
    if (x.lengthSq() < 0.5) x.set(1, 0, 0).projectOnPlane(up).normalize();
    const z = x.clone().cross(up).normalize();
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, up, z));
    blocks.push({ matrix: new THREE.Matrix4().compose(at.clone().addScaledVector(up, h / 2), q, new THREE.Vector3(w, h, d)), color });
    return { up, q };
  };
  /** A tower or post: a block with a cap in the owner's color. */
  const tower = (at: THREE.Vector3, along: THREE.Vector3, size: number, h: number, wall: Wall) => {
    const look = LOOK[wall.material];
    const { up, q } = block(at, along, size, h, size, look.dark);
    caps.push({
      matrix: new THREE.Matrix4().compose(at.clone().addScaledVector(up, h + size * 0.4), q, new THREE.Vector3(size, size * 0.8, size)),
      color: new THREE.Color(state.players[wall.owner].color),
    });
  };

  for (const [key, wall] of Object.entries(state.walls)) {
    const id = Number(key);
    const tile = world.tiles[id];
    const s = tileSize(tile);
    const look = LOOK[wall.material];
    const center = tileTop(tile);
    const here = state.structures[id];
    const occupied = here?.kind === 'building' || here?.kind === 'settlement';
    const links = tile.neighbors.filter((n) => state.walls[n]?.owner === wall.owner);

    // A gate: two posts either side of the road through the middle, `along` the wall, with a lintel across the top.
    const gate = (along: THREE.Vector3) => {
      const side = along.clone().projectOnPlane(center.clone().normalize()).normalize().multiplyScalar(s * 0.17);
      const h = s * look.height * 1.6;
      for (const sign of [-1, 1]) tower(center.clone().addScaledVector(side, sign), along, s * 0.12, h, wall);
      block(center.clone().addScaledVector(center.clone().normalize(), h - s * 0.06), along, s * 0.46, s * 0.07, s * look.thick, look.dark);
    };
    const roads = tile.neighbors.filter((n) => state.structures[n]);

    if (!links.length && here && !occupied && roads.length) {
      // A lone wall on a road: a short wall straight across the road, with a gate where it passes.
      const up = center.clone().normalize();
      const across = edgeMid(world, id, roads[0]).sub(center).cross(up).normalize();
      for (const sign of [-1, 1]) {
        const a = center.clone().addScaledVector(across, sign * s * 0.17);
        const b = center.clone().addScaledVector(across, sign * s * 0.8);
        block(a.clone().lerp(b, 0.5), across, a.distanceTo(b), s * look.height, s * look.thick, look.color);
        tower(b, across, s * 0.16, s * look.height * 1.5, wall);
      }
      gate(across);
      continue;
    }

    if (!links.length) {
      // A lone tower; beside the building or settlement if there is one.
      const at = occupied ? center.clone().lerp(v(tile.corners[0]).normalize().multiplyScalar(center.length()), 0.62) : center;
      tower(at, v(tile.corners[0]).sub(v(tile.center)), s * 0.3, s * (look.height * 2.4), wall);
      continue;
    }

    // Curtain walls toward each linked neighbor, meeting it at the shared edge.
    for (const n of links) {
      const edge = edgeMid(world, id, n);
      const from = occupied ? center.clone().lerp(edge, 0.55) : center;
      const dir = edge.clone().sub(from);
      block(from.clone().lerp(edge, 0.5), dir, dir.length(), s * look.height, s * look.thick, look.color);
      if (occupied) tower(from, dir, s * 0.16, s * look.height * 1.5, wall);
    }
    if (occupied) continue;

    // The middle: a gate if a road runs through, else a post. The gate faces along the wall.
    const along = edgeMid(world, id, links[0]).sub(center);
    if (here) {
      gate(along);
    } else {
      tower(center, along, s * 0.16, s * look.height * 1.5, wall);
    }
  }
  return { blocks, caps };
};

const Instanced = ({ geometry, items }: { geometry: THREE.BufferGeometry; items: Piece[] }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    items.forEach((it, i) => {
      mesh.setMatrixAt(i, it.matrix);
      mesh.setColorAt(i, it.color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    invalidate();
  }, [items, invalidate]);
  if (!items.length) return null;
  return <instancedMesh key={items.length} ref={ref} args={[geometry, material, items.length]} raycast={() => null} castShadow receiveShadow />;
};

export const Walls = ({ world, state }: { world: World; state: GameState }) => {
  // Rebuild only when the walls (or what stands under them) change, not every tick.
  const sig = JSON.stringify(Object.entries(state.walls).map(([k, w]) => [k, w.owner, w.material, state.structures[Number(k)]?.kind ?? '']));
  const { blocks, caps } = useMemo(() => pieces(world, state), [world, sig]);
  return (
    <group>
      <Instanced geometry={box} items={blocks} />
      <Instanced geometry={cap} items={caps} />
    </group>
  );
};
