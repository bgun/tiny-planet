import { useEffect, useRef } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, Stars } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import type { World } from "../engine/mapgen";
import type { GameState } from "../engine/state";
import { Planet } from "./Planet";
import { TerrainProps } from "./TerrainProps";
import { Clouds } from "./Clouds";
import { Structures } from "./Structures";
import { Units } from "./Units";
import { Puffs } from "./Puffs";
import { Highlights, type TileMark } from "./Highlights";
import { Sun } from "./Sun";
import { Torches } from "./Torches";
import { Wolves } from "./Wolves";
import { Fire } from "./Fire";
import { SettlementLabels } from "./SettlementLabels";
import { cameraStore } from "./cameraStore";
import { PLANET_RADIUS } from "./geometry";

const MIN_DIST = PLANET_RADIUS * 1.22;
const MAX_DIST = PLANET_RADIUS * 6;
const START_DIST = PLANET_RADIUS * 3.4;

export interface FocusRequest {
  tile: number;
  /** Bump to re-trigger focusing the same tile. */
  nonce: number;
}

const CameraRig = ({
  world,
  focus,
}: {
  world: World;
  focus: FocusRequest | null;
}) => {
  const controls = useRef<OrbitControlsImpl>(null);
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  const anim = useRef<{
    from: THREE.Vector3;
    to: THREE.Vector3;
    t: number;
  } | null>(null);

  useEffect(() => {
    if (!focus) return;
    const dir = new THREE.Vector3(...world.tiles[focus.tile].center);
    const dist = camera.position.length();
    anim.current = {
      from: camera.position.clone(),
      to: dir.multiplyScalar(dist),
      t: 0,
    };
    invalidate();
  }, [focus, world, camera, invalidate]);

  useFrame((_, delta) => {
    const a = anim.current;
    if (!a) return;
    a.t = Math.min(1, a.t + delta * 2.2);
    const k = 1 - (1 - a.t) ** 3;
    const len = THREE.MathUtils.lerp(a.from.length(), a.to.length(), k);
    camera.position.copy(
      a.from
        .clone()
        .normalize()
        .lerp(a.to.clone().normalize(), k)
        .normalize()
        .multiplyScalar(len),
    );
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
    c.rotateSpeed = THREE.MathUtils.clamp(
      height / (PLANET_RADIUS * 2),
      0.06,
      0.9,
    );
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

/** Shares the camera and canvas size with DOM overlays outside the canvas. */
const CameraSpy = () => {
  useFrame(({ camera, size }) => {
    cameraStore.camera = camera;
    cameraStore.width = size.width;
    cameraStore.height = size.height;
  });
  return null;
};

export const Scene = ({
  world,
  state,
  selected,
  selectedUnits,
  me,
  marks,
  focus,
  onTileTap,
}: SceneProps) => (
  <div className="absolute inset-0">
    <Canvas
      frameloop="demand"
      dpr={[1, 2]}
      camera={{ position: [0, 0, START_DIST], fov: 50, near: 0.1, far: 200 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      shadows
      style={{ touchAction: "none" }}
    >
      <color attach="background" args={["#05070d"]} />
      <Stars radius={80} depth={40} count={1500} factor={3} fade />
      {/* Faint blue moonlight so the night side stays readable; the sun does the real lighting. */}
      <hemisphereLight args={["#8fb2ff", "#1a1a2a", 0.3]} />
      <ambientLight color="#6f86c9" intensity={0.08} />
      <Sun time={state.time} phase={state.sunPhase} />
      <CameraRig world={world} focus={focus} />
      <Planet
        world={world}
        time={state.time}
        phase={state.sunPhase}
        onTileTap={onTileTap}
      />
      <TerrainProps world={world} />
      <Structures world={world} state={state} />
      <Units
        world={world}
        state={state}
        selectedUnits={selectedUnits}
        me={me}
      />
      <Torches />
      <Wolves world={world} state={state} />
      <Fire world={world} state={state} />
      <CameraSpy />
      <Puffs world={world} state={state} />
      <Highlights world={world} selected={selected} marks={marks} />
      <Clouds seed={world.seed} time={state.time} phase={state.sunPhase} />
    </Canvas>
    <SettlementLabels world={world} state={state} />
  </div>
);
