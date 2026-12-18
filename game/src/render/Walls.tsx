// Walls, built from simple low-poly pieces. Walls are for ringing your holdings: a wall linked to its neighbors runs
// from its hex's center to each shared edge, with a gatehouse in the middle where a road passes and a post otherwise. A
// lone wall on a road is a short wall straight across it with a gatehouse; any other lone wall is a tower. On a hex with
// a building or settlement the wall stops short of the middle and any tower stands off to one side. Towers and posts are
// hexagonal, with a roof in the owner's color; gatehouses have open doors, a lintel and a torch each side.
// Wood is a brown palisade, stone is grey and a bit thicker.
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import type { World } from '../engine/mapgen';
import type { GameState, Wall } from '../engine/state';
import { tileSize, tileTop } from './geometry';
import { withTorchlight } from './torchlight';

const LOOK = {
  wood: { color: new THREE.Color('#a8763f'), dark: new THREE.Color('#8a5c2e'), trim: new THREE.Color('#5e3d1e'), thick: 0.09, height: 0.3 },
  stone: { color: new THREE.Color('#c9c5bd'), dark: new THREE.Color('#aaa49a'), trim: new THREE.Color('#7f7a72'), thick: 0.13, height: 0.36 },
};
const GATE_DOOR = new THREE.Color('#6b4524');

const box = new THREE.BoxGeometry(1, 1, 1);
/** A hexagonal prism, 1 across and 1 tall, slightly wider at the foot. */
const hex = new THREE.CylinderGeometry(0.5, 0.56, 1, 6);
/** A hexagonal roof, 1 across at the eaves and 1 tall, standing on y = 0. */
const roof = new THREE.ConeGeometry(0.5, 1, 6).translate(0, 0.5, 0);
const material = withTorchlight(new THREE.MeshStandardMaterial({ roughness: 0.9 }), 'wall');

interface Piece {
  matrix: THREE.Matrix4;
  color: THREE.Color;
}

/** Where a wall's torch stands (on the ground) and how big its tile is. */
export interface WallTorch {
  base: THREE.Vector3;
  up: THREE.Vector3;
  tile: number;
  size: number;
  seed: number;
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
  const hexes: Piece[] = [];
  const roofs: Piece[] = [];
  const torches: WallTorch[] = [];
  const frame = (at: THREE.Vector3, along: THREE.Vector3) => {
    const up = at.clone().normalize();
    const x = along.clone().projectOnPlane(up).normalize();
    if (x.lengthSq() < 0.5) x.set(1, 0, 0).projectOnPlane(up).normalize();
    const z = x.clone().cross(up).normalize();
    return { up, x, z, q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, up, z)) };
  };
  const put = (list: Piece[], at: THREE.Vector3, q: THREE.Quaternion, scale: THREE.Vector3, color: THREE.Color) =>
    list.push({ matrix: new THREE.Matrix4().compose(at, q, scale), color });
  /** A block standing on the ground at `at` (raised by `lift`): `w` wide along `along`, `h` tall, `d` deep. */
  const block = (at: THREE.Vector3, along: THREE.Vector3, w: number, h: number, d: number, color: THREE.Color, lift = 0) => {
    const { up, q } = frame(at, along);
    put(blocks, at.clone().addScaledVector(up, lift + h / 2), q, new THREE.Vector3(w, h, d), color);
  };
  /** A hexagonal tower or post `size` across and `h` tall: a trim band under a roof in the owner's color. */
  const tower = (at: THREE.Vector3, along: THREE.Vector3, size: number, h: number, wall: Wall) => {
    const look = LOOK[wall.material];
    const { up, q } = frame(at, along);
    put(hexes, at.clone().addScaledVector(up, h / 2), q, new THREE.Vector3(size, h, size), look.dark);
    const band = size * 0.16;
    put(hexes, at.clone().addScaledVector(up, h + band / 2), q, new THREE.Vector3(size * 1.2, band, size * 1.2), look.trim);
    put(roofs, at.clone().addScaledVector(up, h + band), q, new THREE.Vector3(size * 1.45, size * 0.95, size * 1.45), new THREE.Color(state.players[wall.owner].color));
  };
  const torch = (tile: number, base: THREE.Vector3, s: number, seed: number) => torches.push({ base, up: base.clone().normalize(), tile, size: s, seed });

  for (const [key, wall] of Object.entries(state.walls)) {
    const id = Number(key);
    const tile = world.tiles[id];
    const s = tileSize(tile);
    const look = LOOK[wall.material];
    const center = tileTop(tile);
    const here = state.structures[id];
    const occupied = here?.kind === 'building' || here?.kind === 'settlement';
    const links = tile.neighbors.filter((n) => state.walls[n]?.owner === wall.owner);
    const wallH = s * look.height;

    /** Half the width of a gatehouse, from the road's middle to each gate tower. */
    const GATE = s * 0.27;
    // A gatehouse across the road: two towers either side, the gate's doors swung open, a lintel across the top and a
    // torch at each tower.
    const gate = (along: THREE.Vector3) => {
      const { x, z } = frame(center, along);
      const size = s * 0.2;
      const h = wallH * 2.3;
      for (const sign of [-1, 1]) {
        const at = center.clone().addScaledVector(x, sign * GATE);
        tower(at, along, size, h, wall);
        // A door leaf hinged at the tower's inner side, swung open toward the road.
        const hinge = center.clone().addScaledVector(x, sign * (GATE - size / 2));
        const leaf = s * 0.16;
        const dir = z.clone().multiplyScalar(0.85).addScaledVector(x, -sign * 0.5).normalize();
        block(hinge.clone().addScaledVector(dir, leaf / 2), dir, leaf, h * 0.55, s * 0.025, GATE_DOOR);
        torch(id, at.clone().addScaledVector(z, size * 0.85), s, id * 0.37 + sign);
      }
      const span = GATE * 2 + size;
      block(center, along, span, s * 0.09, s * look.thick * 1.3, look.trim, h * 0.78);
    };
    const roads = tile.neighbors.filter((n) => state.structures[n]);

    if (!links.length && here && !occupied && roads.length) {
      // A lone wall on a road: a short wall straight across the road, with a gatehouse where it passes.
      const up = center.clone().normalize();
      const across = edgeMid(world, id, roads[0]).sub(center).cross(up).normalize();
      for (const sign of [-1, 1]) {
        const a = center.clone().addScaledVector(across, sign * GATE);
        const b = center.clone().addScaledVector(across, sign * s * 0.8);
        block(a.clone().lerp(b, 0.5), across, a.distanceTo(b), wallH, s * look.thick, look.color);
        tower(b, across, s * 0.22, wallH * 1.8, wall);
      }
      gate(across);
      continue;
    }

    if (!links.length) {
      // A lone tower; beside the building or settlement if there is one.
      const at = occupied ? center.clone().lerp(v(tile.corners[0]).normalize().multiplyScalar(center.length()), 0.6) : center;
      const along = v(tile.corners[0]).sub(v(tile.center));
      const size = s * 0.44;
      tower(at, along, size, wallH * 3, wall);
      torch(id, at.clone().addScaledVector(frame(at, along).z, size * 0.75), s, id * 0.37);
      continue;
    }

    // The middle: a gatehouse if a road runs through, else a post. The gate faces along the wall.
    const along = edgeMid(world, id, links[0]).sub(center);
    const gated = !occupied && !!here;
    // Curtain walls toward each linked neighbor, meeting it at the shared edge (and stopping at a gatehouse's towers).
    for (const n of links) {
      const edge = edgeMid(world, id, n);
      const start = occupied ? 0.55 : gated ? GATE / center.distanceTo(edge) : 0;
      const from = center.clone().lerp(edge, start);
      const dir = edge.clone().sub(from);
      block(from.clone().lerp(edge, 0.5), dir, dir.length(), wallH, s * look.thick, look.color);
      if (occupied) tower(from, dir, s * 0.22, wallH * 1.8, wall);
    }
    if (occupied) continue;
    if (gated) gate(along);
    else tower(center, along, s * 0.24, wallH * 1.8, wall);
  }
  return { blocks, hexes, roofs, torches };
};

/** The walls' torches (at gatehouses and lone towers), cached while the walls stay the same. */
let cached: { sig: string; torches: WallTorch[] } | null = null;
const signature = (state: GameState) =>
  JSON.stringify(Object.entries(state.walls).map(([k, w]) => [k, w.owner, w.material, state.structures[Number(k)]?.kind ?? '']));
export const wallTorches = (world: World, state: GameState) => {
  const sig = signature(state);
  if (cached?.sig !== sig) cached = { sig, torches: pieces(world, state).torches };
  return cached.torches;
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
  const sig = signature(state);
  const { blocks, hexes, roofs } = useMemo(() => pieces(world, state), [world, sig]);
  return (
    <group>
      <Instanced geometry={box} items={blocks} />
      <Instanced geometry={hex} items={hexes} />
      <Instanced geometry={roof} items={roofs} />
    </group>
  );
};
