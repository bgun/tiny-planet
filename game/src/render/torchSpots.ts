// Where torches are and whether they're burning. Units carry one beside them; every standing building and settlement
// has one planted next to it (beside the building, so on a mountain it lights the quarry, not the peak).
// Torches are lit at twilight (as the sun sets) and put out at sunrise.
import * as THREE from 'three';
import type { Tile, World } from '../engine/mapgen';
import { sunHeight } from '../engine/sun';
import type { GameState, Unit } from '../engine/state';
import { tileQuaternion, tileSize, tileTop } from './geometry';
import { unitPosition } from './Units';
import { wallTorches } from './Walls';

/** Sun height (dot with the surface normal) at which torches are lit in the evening… */
const LIGHT_AT = 0.12;
/** …and put out in the morning (the sun clearing the horizon). */
const OUT_AT = 0;
/** Over this much sun height a torch flares up or dies down. */
const FADE = 0.04;

/** 0–1: how lit a torch on `tile` is right now. Lit early in the evening, out once the sun is up. */
export const torchLit = (tile: Pick<Tile, 'center'>, time: number, phase: number) => {
  const h = sunHeight(tile, time, phase);
  // Is the sun setting here (lower a moment later) or rising?
  const setting = sunHeight(tile, time + 1, phase) < h;
  const at = setting ? LIGHT_AT : OUT_AT;
  return THREE.MathUtils.clamp((at - h) / FADE + (setting ? 0 : 1), 0, 1);
};

export interface Torch {
  /** Foot of the stick, the surface normal there, the stick's length and the flame's size (world units). */
  base: THREE.Vector3;
  up: THREE.Vector3;
  stick: number;
  flame: number;
  lit: number;
  /** For a little variety in the flicker. */
  seed: number;
}

/** Where the shader light sits for a torch: well above the flame, so its glow spreads over the ground around it. */
export const lightPoint = (t: Torch, lift: number) => t.base.clone().addScaledVector(t.up, lift);

/** Building torches stand at this spot (tile sizes, tile frame): off to the side, or in front of a mountain building. */
const BUILDING_SPOT = new THREE.Vector3(0.42, 0, 0.3);
const MOUNTAIN_SPOT = new THREE.Vector3(-0.2, 0, 0.66);

/** Torches at wall gatehouses and lone towers (flames only: they don't add lamps). */
export const wallTorchList = (world: World, state: GameState): Torch[] => {
  const out: Torch[] = [];
  for (const w of wallTorches(world, state)) {
    const lit = torchLit(world.tiles[w.tile], state.time, state.sunPhase);
    if (lit > 0) out.push({ base: w.base, up: w.up, stick: w.size * 0.42, flame: w.size * 0.3, lit, seed: w.seed });
  }
  return out;
};

export const structureTorches = (world: World, state: GameState): Torch[] => {
  const out: Torch[] = [];
  for (const [key, st] of Object.entries(state.structures)) {
    if (st.kind !== 'settlement' && (st.kind !== 'building' || st.burned || st.site)) continue;
    const tile = world.tiles[Number(key)];
    const lit = torchLit(tile, state.time, state.sunPhase);
    if (lit <= 0) continue;
    const s = tileSize(tile);
    const spot = st.kind === 'building' && tile.terrain === 'mountain' ? MOUNTAIN_SPOT : BUILDING_SPOT;
    out.push({
      base: tileTop(tile).add(spot.clone().multiplyScalar(s).applyQuaternion(tileQuaternion(tile))),
      up: new THREE.Vector3(...tile.center).normalize(),
      stick: s * 0.42,
      flame: s * 0.3,
      lit,
      seed: Number(key) * 0.37,
    });
  }
  return out;
};

/** A unit's torch: held at its side, a little above its hand. */
export const unitTorch = (world: World, state: GameState, u: Unit, spot: [number, number]): Torch | null => {
  const tile = world.tiles[u.tile];
  const lit = torchLit(tile, state.time, state.sunPhase);
  if (lit <= 0) return null;
  const s = tileSize(tile);
  const up = new THREE.Vector3(...tile.center).normalize();
  const { pos, facing } = unitPosition(world, u, spot);
  const fwd = (facing ?? pos.clone().sub(tileTop(tile))).projectOnPlane(up);
  if (fwd.lengthSq() < 1e-10) fwd.set(1, 0, 0).projectOnPlane(up);
  const side = new THREE.Vector3().crossVectors(up, fwd.normalize());
  return {
    base: pos.clone().addScaledVector(side, s * 0.14).addScaledVector(up, s * 0.28),
    up,
    stick: s * 0.2,
    flame: s * 0.24,
    lit,
    seed: u.id * 1.7,
  };
};
