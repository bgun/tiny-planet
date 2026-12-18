import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Stars } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { World } from '../engine/mapgen';
import type { GameState, PlayerId } from '../engine/state';
import { Planet } from './Planet';
import { TerrainProps } from './TerrainProps';
import { Clouds } from './Clouds';
import { Structures } from './Structures';
import { Units } from './Units';
import { UnitMarkers } from './UnitMarkers';
import { TorchFlames } from './TorchFlames';
import { Puffs } from './Puffs';
import { Highlights, type TileMark } from './Highlights';
import { Sun } from './Sun';
import { Torchlight } from './Torches';
import { TorchShadows } from './TorchShadows';
import { Wolves } from './Wolves';
import { Fire } from './Fire';
import { SettlementLabels } from './SettlementLabels';
import { BuildingRings } from './BuildingRings';
import { SpeechBubbles } from './SpeechBubbles';
import { cameraStore } from './cameraStore';
import { PLANET_RADIUS } from './geometry';
import { REEL } from './reel';

const MIN_DIST = PLANET_RADIUS * 1.22;
const MAX_DIST = PLANET_RADIUS * 6;
const START_DIST = PLANET_RADIUS * 3.4;

export interface FocusRequest {
  tile: number;
  /** Bump to re-trigger focusing the same tile. */
  nonce: number;
  /** A new game's opening shot: start from the farthest zoom and glide in to a close-up of the tile. */
  intro?: boolean;
}

/** The opening shot ends this far out: about 7–8 tiles across a phone screen. */
export const INTRO_DIST = PLANET_RADIUS * 2.65;
/** …and takes this long. */
export const INTRO_SECONDS = 4.5;
/** An ordinary fly-to takes this long. */
const FOCUS_SECONDS = 1 / 2.2;

/** Camera tilt (degrees from straight down) when fully zoomed in; it eases back to straight down when zoomed out. */
const MAX_TILT = 38;
/** Fully straight down from this distance out. */
const FLAT_DIST = PLANET_RADIUS * 3.2;

/**
 * OrbitControls drive an invisible "orbit" camera straight above a point on the planet. Each frame the real camera
 * copies it, then swings back and tilts to look at that same point at an angle (more when zoomed in), so the view
 * feels 3D while swiping still orbits as before. Taps use the real camera, so picking matches what you see.
 */
const CameraRig = ({ world, focus }: { world: World; focus: FocusRequest | null }) => {
  const controls = useRef<OrbitControlsImpl>(null);
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  const orbit = useMemo(() => {
    const cam = new THREE.PerspectiveCamera();
    cam.position.copy(camera.position);
    cam.lookAt(0, 0, 0);
    return cam;
  }, [camera]);
  const anim = useRef<{
    from: THREE.Vector3;
    to: THREE.Vector3;
    t: number;
    seconds: number;
    /** Ease in and out (the opening shot) rather than just out. */
    smooth: boolean;
  } | null>(null);

  useEffect(() => {
    if (!focus) return;
    const dir = new THREE.Vector3(...world.tiles[focus.tile].center).normalize();
    if (focus.intro) {
      orbit.position.copy(dir).multiplyScalar(MAX_DIST);
      orbit.lookAt(0, 0, 0);
      controls.current?.update();
      anim.current = { from: orbit.position.clone(), to: dir.multiplyScalar(INTRO_DIST), t: 0, seconds: INTRO_SECONDS, smooth: true };
    } else {
      const dist = orbit.position.length();
      anim.current = { from: orbit.position.clone(), to: dir.multiplyScalar(dist), t: 0, seconds: FOCUS_SECONDS, smooth: false };
    }
    invalidate();
  }, [focus, world, orbit, invalidate]);

  const scratch = useMemo(
    () => ({ up: new THREE.Vector3(), north: new THREE.Vector3(), focus: new THREE.Vector3(), screenUp: new THREE.Vector3() }),
    [],
  );

  useFrame((_, delta) => {
    if (REEL.on) return;
    const a = anim.current;
    if (a) {
      // Capped per frame, so a slow first frame (models loading) doesn't skip half the shot.
      a.t = Math.min(1, a.t + Math.min(delta, 0.05) / a.seconds);
      const k = a.smooth ? (a.t < 0.5 ? 4 * a.t ** 3 : 1 - (-2 * a.t + 2) ** 3 / 2) : 1 - (1 - a.t) ** 3;
      const len = THREE.MathUtils.lerp(a.from.length(), a.to.length(), k);
      orbit.position.copy(a.from.clone().normalize().lerp(a.to.clone().normalize(), k).normalize().multiplyScalar(len));
      orbit.lookAt(0, 0, 0);
      controls.current?.update();
      if (a.t >= 1) anim.current = null;
      invalidate();
    }

    // Place the real camera: behind and above the orbit camera's focus point, tilted toward it.
    const { up, north, focus: target, screenUp } = scratch;
    const dist = orbit.position.length();
    const height = dist - PLANET_RADIUS;
    const tilt = THREE.MathUtils.degToRad(MAX_TILT) * (1 - THREE.MathUtils.smoothstep(dist, MIN_DIST, FLAT_DIST));
    up.copy(orbit.position).normalize();
    screenUp.set(0, 1, 0).applyQuaternion(orbit.quaternion);
    north.copy(screenUp).projectOnPlane(up).normalize();
    target.copy(up).multiplyScalar(PLANET_RADIUS);
    camera.position
      .copy(target)
      .addScaledVector(up, height * Math.cos(tilt))
      .addScaledVector(north, -height * Math.sin(tilt));
    camera.up.copy(screenUp);
    camera.lookAt(target);
  });

  // Rotate slower when zoomed in so a swipe moves roughly the same distance on the surface.
  const onChange = () => {
    const c = controls.current;
    if (!c) return;
    const height = orbit.position.length() - PLANET_RADIUS;
    c.rotateSpeed = THREE.MathUtils.clamp(height / (PLANET_RADIUS * 2), 0.06, 0.9);
    invalidate();
  };

  return (
    <OrbitControls
      ref={controls}
      camera={orbit}
      enablePan={false}
      enableDamping
      dampingFactor={0.12}
      minDistance={MIN_DIST}
      maxDistance={MAX_DIST}
      zoomSpeed={0.8}
      onChange={onChange}
      // Grabbing the view stops any fly-to (including the opening shot).
      onStart={() => (anim.current = null)}
    />
  );
};

export interface SceneProps {
  world: World;
  state: GameState;
  selected: number | null;
  selectedUnits: number[] | null;
  /** The player this device controls. */
  me: PlayerId;
  marks: TileMark[];
  focus: FocusRequest | null;
  onTileTap: (tile: number) => void;
}

/** Reel mode: freeze the clock (flames, water, clouds) and circle the planet around its axis. Runs before other frame hooks. */
const ReelCamera = () => {
  useFrame(({ camera, clock }) => {
    clock.elapsedTime = 5;
    const a = (2 * Math.PI * REEL.t) / REEL.seconds;
    const e = THREE.MathUtils.degToRad(REEL.elevation);
    const d = PLANET_RADIUS * REEL.distance;
    camera.position.set(Math.cos(a) * Math.cos(e) * d, Math.sin(e) * d, Math.sin(a) * Math.cos(e) * d);
    camera.up.set(0, 1, 0);
    camera.lookAt(0, 0, 0);
  }, -1);
  return null;
};

/** Shares the camera and canvas size with DOM overlays outside the canvas. */
const CameraSpy = () => {
  const three = useThree();
  // Dev-only handle for profiling scripts (triangle counts by object, renderer stats).
  if (import.meta.env.DEV) (window as unknown as { __three: unknown }).__three = three;
  useFrame(({ camera, size }) => {
    cameraStore.camera = camera;
    cameraStore.width = size.width;
    cameraStore.height = size.height;
  });
  return null;
};

export const Scene = ({ world, state, selected, selectedUnits, me, marks, focus, onTileTap }: SceneProps) => (
  <div className="absolute inset-0">
    <Canvas
      frameloop="demand"
      dpr={[1, 2]}
      camera={{ position: [0, 0, START_DIST], fov: 50, near: 0.1, far: 200 }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      shadows
      style={{ touchAction: 'none' }}
    >
      <color attach="background" args={['#05070d']} />
      <Stars radius={80} depth={40} count={1500} factor={3} fade />
      {/* Faint blue moonlight so the night side stays readable; the sun does the real lighting. */}
      <hemisphereLight args={['#8fb2ff', '#232338', 0.6]} />
      <ambientLight color="#7f93cf" intensity={0.16} />
      <Sun time={state.time} phase={state.sunPhase} />
      <CameraRig world={world} focus={focus} />
      {REEL.on && <ReelCamera />}
      <Planet world={world} onTileTap={onTileTap} />
      <TerrainProps world={world} state={state} />
      <Structures world={world} state={state} />
      <Units world={world} state={state} selectedUnits={selectedUnits} me={me} />
      <UnitMarkers world={world} state={state} />
      <TorchFlames world={world} state={state} />
      <Torchlight world={world} time={state.time} phase={state.sunPhase} />
      <TorchShadows world={world} state={state} />
      <Wolves world={world} state={state} />
      <Fire world={world} state={state} />
      <CameraSpy />
      <Puffs world={world} state={state} />
      <Highlights world={world} selected={selected} marks={marks} />
      {!REEL.on && <Clouds seed={world.seed} time={state.time} phase={state.sunPhase} />}
    </Canvas>
    <BuildingRings world={world} state={state} me={me} />
    <SettlementLabels world={world} state={state} />
    <SpeechBubbles world={world} state={state} me={me} />
  </div>
);
