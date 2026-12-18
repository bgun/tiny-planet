// Where unit torches are this frame (world positions), written by Units and read by the ground shader and Torches.
import * as THREE from 'three';

export const torchStore: { positions: THREE.Vector3[]; lamps: THREE.Vector3[] } = { positions: [], lamps: [] };
