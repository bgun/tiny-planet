// Loads the Blender-made models (game/public/models/*.glb, see models/README.md) and draws many copies of
// each with instancing: one draw call per model material, however many copies there are.
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';

const modelUrl = (name: string) => `${import.meta.env.BASE_URL}models/${name}.glb`;

export const MODEL_NAMES = [
  'warrior',
  'archer',
  'swordsman',
  'horseman',
  'settlement_1',
  'settlement_2',
  'settlement_3',
  'settlement_4',
  'wall',
  'farm',
  'granary',
  'lumberCamp',
  'quarry',
  'mine',
  'library',
  'barracks',
  'monument',
] as const;

// Start downloading everything up front so the scene doesn't pop in model by model.
for (const name of MODEL_NAMES) useGLTF.preload(modelUrl(name));

/** Faces using the Blender material named this are recolored per instance (player color). */
const TEAM_MATERIAL = 'team';

export interface Placement {
  matrix: THREE.Matrix4;
  /** Color for the model's "team" parts. */
  team?: THREE.Color;
}

interface Part {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  team: boolean;
}

const PartInstances = ({ part, placements }: { part: Part; placements: Placement[] }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    placements.forEach((p, i) => {
      mesh.setMatrixAt(i, p.matrix);
      if (part.team) mesh.setColorAt(i, p.team ?? WHITE);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    invalidate();
  }, [part, placements, invalidate]);
  return (
    <instancedMesh
      key={placements.length}
      ref={ref}
      args={[part.geometry, part.material, placements.length]}
      raycast={() => null}
      frustumCulled={false}
    />
  );
};

const WHITE = new THREE.Color('#ffffff');

/** Every copy of model `name`, one per placement. Must be inside <Suspense>. */
export const ModelInstances = ({ name, placements }: { name: string; placements: Placement[] }) => {
  const gltf = useGLTF(modelUrl(name));
  const parts = useMemo(() => {
    const out: Part[] = [];
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const source = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
      const material = source.clone();
      const team = source.name === TEAM_MATERIAL;
      // Instance colors multiply the material color, so team parts start white and take the player color.
      if (team) material.color.set('#ffffff');
      material.roughness = 0.9;
      out.push({ geometry: mesh.geometry.clone().applyMatrix4(mesh.matrixWorld), material, team });
    });
    return out;
  }, [gltf]);
  if (!placements.length) return null;
  return (
    <>
      {parts.map((part, i) => (
        <PartInstances key={i} part={part} placements={placements} />
      ))}
    </>
  );
};

/** Group placements by model name and draw each group. */
export const ModelGroups = ({ groups }: { groups: Map<string, Placement[]> }) => (
  <>
    {[...groups].map(([name, placements]) => (
      <ModelInstances key={name} name={name} placements={placements} />
    ))}
  </>
);

export const addPlacement = (groups: Map<string, Placement[]>, name: string, placement: Placement) => {
  const list = groups.get(name);
  if (list) list.push(placement);
  else groups.set(name, [placement]);
};
