import { useMemo } from 'react';
import * as THREE from 'three';
import { Line } from '@react-three/drei';
import type { World } from '../engine/mapgen';
import { buildTileOutline } from './geometry';

export interface TileMark {
  tile: number;
  color: string;
}

/** All marked tiles as thin outlines in one line-segments draw call. */
const MarkOutlines = ({ world, marks }: { world: World; marks: TileMark[] }) => {
  const { points, colors } = useMemo(() => {
    const points: THREE.Vector3[] = [];
    const colors: THREE.Color[] = [];
    for (const m of marks) {
      const loop = buildTileOutline(world.tiles[m.tile], 0.02, 0.9);
      const color = new THREE.Color(m.color);
      for (let i = 0; i < loop.length - 1; i++) {
        points.push(loop[i], loop[i + 1]);
        colors.push(color, color);
      }
    }
    return { points, colors };
  }, [world, marks]);
  if (!points.length) return null;
  return <Line points={points} vertexColors={colors} segments lineWidth={2} raycast={() => null} />;
};

export const Highlights = ({ world, selected, marks }: { world: World; selected: number | null; marks: TileMark[] }) => {
  const outline = useMemo(
    () => (selected === null ? null : buildTileOutline(world.tiles[selected], 0.025)),
    [world, selected],
  );
  return (
    <group>
      <MarkOutlines world={world} marks={marks} />
      {outline && <Line points={outline} color="#fde047" lineWidth={3} raycast={() => null} />}
    </group>
  );
};
