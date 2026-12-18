import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Stars } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { World } from '../engine/mapgen';
import type { GameState } from '../engine/state';
import { Planet } from './Planet';
import { TerrainProps } from './TerrainProps';
import { Clouds } from './Clouds';
import { Structures } from './Structures';
import { Units } from './Units';
import { Puffs } from './Puffs';
import { Highlights, type TileMark } from './Highlights';
import { PLANET_RADIUS } from './geometry';

const MIN_DIST = PLANET_RADIUS * 1.22;
const MAX_DIST = PLANET_RADIUS * 6;
const START_DIST = PLANET_RADIUS * 3.4;

export interface FocusRequest {
  tile: number;
  /** Bump to re-trigger focusing the same tile. */
  nonce: number;
}

/** Light that follows the camera so the side you're looking at is always lit. */
const CameraLight = () => {
  const light = useRef<THREE.DirectionalLight>(null);
  const offset = useRef(new THREE.Vector3(4, 6, 2));
  useFrame(({ camera }) => {
    if (!light.current) return;
    light.current.position.copy(camera.localToWorld(offset.current.clone()));
  });
  return <directionalLight ref={light} intensity={2.2} color="#fff7e8" />;
};

const CameraRig = ({ world, focus }: { world: World; focus: FocusRequest | null }) => {
  const controls = useRef<OrbitControlsImpl>(null);
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  const anim = useRef<{ from: THREE.Vector3; to: THREE.Vector3; t: number } | null>(null);

  useEffect(() => {
    if (!focus) return;
    const dir = new THREE.Vector3(...world.tiles[focus.tile].center);
    const dist = camera.position.length();
    anim.current = { from: camera.position.clone(), to: dir.multiplyScalar(dist), t: 0 };
    invalidate();
  }, [focus, world, camera, invalidate]);

  useFrame((_, delta) => {
    const a = anim.current;
    if (!a) return;
    a.t = Math.min(1, a.t + delta * 2.2);
    const k = 1 - (1 - a.t) ** 3;
    const len = THREE.MathUtils.lerp(a.from.length(), a.to.length(), k);
    camera.position.copy(a.from.clone().normalize().lerp(a.to.clone().normalize(), k).normalize().multiplyScalar(len));
    camera.lookAt(0, 0, 0);
    controls.current?.update();
    if (a.t >= 1) anim.current = null;
    invalidate();
  });

  // Rotate slower when zoomed in so a swipe moves roughly the same distance on the surface.
  const onChange = () => {
    const c = controls.current;
    if (!c) return;
    const height = camera.position.length() - PLANET_RADIUS;
    c.rotateSpeed = THREE.MathUtils.clamp(height / (PLANET_RADIUS * 2), 0.06, 0.9);
  };

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enablePan={false}
      enableDamping
      dampingFactor={0.12}
      minDistance={MIN_DIST}
      maxDistance={MAX_DIST}
      zoomSpeed={0.8}
      onChange={onChange}
    />
  );
};

export interface SceneProps {
  world: World;
  state: GameState;
  selected: number | null;
  selectedUnits: number[] | null;
  /** The player this device controls. */
  me: number;
  marks: TileMark[];
  focus: FocusRequest | null;
  onTileTap: (tile: number) => void;
}

export const Scene = ({ world, state, selected, selectedUnits, me, marks, focus, onTileTap }: SceneProps) => (
  <Canvas
    frameloop="demand"
    dpr={[1, 2]}
    camera={{ position: [0, 0, START_DIST], fov: 50, near: 0.1, far: 200 }}
    gl={{ antialias: true, powerPreference: 'high-performance' }}
    style={{ touchAction: 'none' }}
  >
    <color attach="background" args={['#05070d']} />
    <Stars radius={80} depth={40} count={1500} factor={3} fade />
    <hemisphereLight args={['#cfe8ff', '#2a2116', 0.9]} />
    <CameraLight />
    <CameraRig world={world} focus={focus} />
    <Planet world={world} onTileTap={onTileTap} />
    <TerrainProps world={world} />
    <Structures world={world} state={state} />
    <Units world={world} state={state} selectedUnits={selectedUnits} me={me} />
    <Puffs world={world} state={state} />
    <Highlights world={world} selected={selected} marks={marks} />
    <Clouds seed={world.seed} />
  </Canvas>
);
