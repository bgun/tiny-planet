// The scene camera, shared with DOM overlays drawn outside the canvas (e.g. settlement labels).
import type * as THREE from 'three';

export const cameraStore: { camera: THREE.Camera | null; width: number; height: number } = { camera: null, width: 1, height: 1 };
