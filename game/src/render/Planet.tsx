import { useMemo } from 'react';
import * as THREE from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import type { World } from '../engine/mapgen';
import { buildPlanetGeometry, PLANET_RADIUS, WATER_LEVEL } from './geometry';

/** Pixels the pointer may travel and still count as a tap (vs a rotate swipe). */
const TAP_SLOP = 8;

export const Planet = ({ world, onTileTap }: { world: World; onTileTap: (tile: number) => void }) => {
  const { geometry, faceToTile } = useMemo(() => buildPlanetGeometry(world), [world]);

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > TAP_SLOP || e.faceIndex == null) return;
    e.stopPropagation();
    onTileTap(faceToTile[e.faceIndex]);
  };

  return (
    <group>
      <mesh geometry={geometry} onClick={handleClick}>
        <meshStandardMaterial vertexColors flatShading roughness={0.85} metalness={0} />
      </mesh>
      {/* Translucent sea surface; ignores taps so the tile underneath is picked. */}
      <mesh raycast={() => null}>
        <sphereGeometry args={[PLANET_RADIUS * WATER_LEVEL, 64, 48]} />
        <meshStandardMaterial color="#3d8fd9" transparent opacity={0.55} roughness={0.25} metalness={0.1} depthWrite={false} />
      </mesh>
      {/* Dark core fills the gaps between tiles. */}
      <mesh raycast={() => null}>
        <sphereGeometry args={[PLANET_RADIUS * 0.99, 48, 32]} />
        <meshBasicMaterial color={new THREE.Color('#14202e')} />
      </mesh>
    </group>
  );
};
