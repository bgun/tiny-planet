import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import type { World } from '../engine/mapgen';
import { CLOUDS, GRASS, WATER } from '../rules';
import { buildPlanetGeometry, PLANET_RADIUS, SURFACE, WATER_LEVEL } from './geometry';

/** Pixels the pointer may travel and still count as a tap (vs a rotate swipe). */
const TAP_SLOP = 8;

const NOISE_GLSL = /* glsl */ `
float tpHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float tpNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(tpHash(i), tpHash(i + vec3(1, 0, 0)), f.x), mix(tpHash(i + vec3(0, 1, 0)), tpHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(tpHash(i + vec3(0, 0, 1)), tpHash(i + vec3(1, 0, 1)), f.x), mix(tpHash(i + vec3(0, 1, 1)), tpHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
// Sum of crossing sine waves over the sphere: a soft, endlessly shifting ripple height.
float tpRipple(vec3 p, float t) {
  return sin(dot(p, vec3(0.8, 0.3, 0.5)) * 1.0 + t * 1.3)
       + sin(dot(p, vec3(-0.4, 0.9, 0.2)) * 1.37 - t * 1.1)
       + sin(dot(p, vec3(0.3, -0.5, 0.8)) * 1.91 + t * 1.7) * 0.7
       + sin(dot(p, vec3(-0.7, -0.2, -0.6)) * 2.63 - t * 2.1) * 0.5;
}
`;

/** Planet ground: vertex colors plus a grassy texture on plains and drifting light on the sea floor. */
const makeGroundMaterial = (time: { value: number }) => {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float surface;\nvarying float vSurface;\nvarying vec3 vPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurface = surface;\nvPos = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform float uTime;\nvarying float vSurface;\nvarying vec3 vPos;\n${NOISE_GLSL}`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        if (abs(vSurface - ${SURFACE.grass.toFixed(1)}) < 0.5) {
          vec3 gp = vPos * ${GRASS.detail.toFixed(1)};
          // Fade the fine speckle out when it gets smaller than a pixel, so far-away grass doesn't shimmer.
          float detailFade = 1.0 - smoothstep(0.5, 1.5, length(fwidth(gp)));
          float blades = (tpNoise(gp) + tpNoise(gp * 2.3)) * 0.5 - 0.5;
          float patches = tpNoise(vPos * 2.2) - 0.5;
          float wind = sin(dot(vPos, vec3(0.9, 0.2, 0.4)) * 3.0 - uTime * 1.2);
          diffuseColor.rgb *= 1.0 + blades * ${(GRASS.speckle * 2).toFixed(3)} * detailFade
                                  + patches * ${(GRASS.patches * 2).toFixed(3)}
                                  + wind * ${GRASS.wind.toFixed(3)};
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.12, 1.06, 0.78), max(patches, 0.0) * 0.8);
        } else if (abs(vSurface - ${SURFACE.seabed.toFixed(1)}) < 0.5) {
          float c = tpRipple(vPos * ${(WATER.rippleScale * 2.2).toFixed(2)}, uTime * ${(WATER.rippleSpeed * 1.4).toFixed(2)});
          diffuseColor.rgb *= 1.0 + pow(max(c * 0.25, 0.0), 2.0) * ${(WATER.caustics * 4).toFixed(3)};
        }`,
      );
  };
  material.customProgramCacheKey = () => 'tp-ground';
  return material;
};

/** Translucent sea surface with ripples that run continuously across all water tiles. */
const makeWaterMaterial = (time: { value: number }) => {
  const material = new THREE.MeshStandardMaterial({
    color: WATER.color,
    transparent: true,
    opacity: WATER.opacity,
    roughness: 0.18,
    metalness: 0.1,
    depthWrite: false,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPos = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;\nvarying vec3 vPos;\n${NOISE_GLSL}`)
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
        {
          float s = ${WATER.rippleScale.toFixed(2)};
          float t = uTime * ${WATER.rippleSpeed.toFixed(2)};
          vec3 p = vPos * s;
          float e = 0.02;
          float h = tpRipple(p, t) + tpNoise(p * 1.7 + t * 0.3) * 1.2;
          vec3 g = vec3(
            tpRipple(p + vec3(e, 0, 0), t) + tpNoise((p + vec3(e, 0, 0)) * 1.7 + t * 0.3) * 1.2 - h,
            tpRipple(p + vec3(0, e, 0), t) + tpNoise((p + vec3(0, e, 0)) * 1.7 + t * 0.3) * 1.2 - h,
            tpRipple(p + vec3(0, 0, e), t) + tpNoise((p + vec3(0, 0, e)) * 1.7 + t * 0.3) * 1.2 - h) / e;
          vec3 up = normalize(vPos);
          g -= dot(g, up) * up; // keep only the slope along the surface
          // The planet sits at the origin unrotated, so object space = world space.
          vec3 bent = normalize(up - g * ${(WATER.rippleStrength * 0.1).toFixed(4)});
          normal = normalize((viewMatrix * vec4(bent, 0.0)).xyz);
          diffuseColor.rgb *= 1.0 + h * 0.025;
        }`,
      );
  };
  material.customProgramCacheKey = () => 'tp-water';
  return material;
};

export const Planet = ({ world, onTileTap }: { world: World; onTileTap: (tile: number) => void }) => {
  const { geometry, faceToTile } = useMemo(() => buildPlanetGeometry(world), [world]);
  const time = useMemo(() => ({ value: 0 }), []);
  const ground = useMemo(() => makeGroundMaterial(time), [time]);
  const water = useMemo(() => makeWaterMaterial(time), [time]);
  const invalidate = useThree((s) => s.invalidate);

  // The canvas renders on demand; keep ticking so the water and grass stay alive while nothing else moves.
  useEffect(() => {
    const id = window.setInterval(() => invalidate(), 1000 / CLOUDS.fps);
    return () => window.clearInterval(id);
  }, [invalidate]);
  useFrame(({ clock }) => {
    time.value = clock.elapsedTime;
  });

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > TAP_SLOP || e.faceIndex == null) return;
    e.stopPropagation();
    onTileTap(faceToTile[e.faceIndex]);
  };

  return (
    <group>
      <mesh geometry={geometry} material={ground} onClick={handleClick} />
      {/* One sea surface over every water tile; ignores taps so the tile underneath is picked. */}
      <mesh raycast={() => null} material={water}>
        <sphereGeometry args={[PLANET_RADIUS * WATER_LEVEL, 96, 64]} />
      </mesh>
      {/* Dark core, in case anything peeks through below the sea floor. */}
      <mesh raycast={() => null}>
        <sphereGeometry args={[PLANET_RADIUS * 0.99, 48, 32]} />
        <meshBasicMaterial color={new THREE.Color('#14202e')} />
      </mesh>
    </group>
  );
};
