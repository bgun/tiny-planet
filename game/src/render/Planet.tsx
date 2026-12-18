import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import type { World } from '../engine/mapgen';
import { GRASS, TORCHES, WATER } from '../rules';
import { sunDirection } from '../engine/sun';
import { renderTime } from './clock';
import { torchStore } from './torchStore';
import { useTicker } from './useTicker';
import { buildPlanetGeometry, PLANET_RADIUS, SURFACE, tileSize, WATER_LEVEL } from './geometry';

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

interface GroundUniforms {
  uTime: { value: number };
  uSunDir: { value: THREE.Vector3 };
  uTorches: { value: THREE.Vector3[] };
  uTorchCount: { value: number };
  uTorchRadius: { value: number };
}

const makeGroundUniforms = (time: { value: number }): GroundUniforms => ({
  uTime: time,
  uSunDir: { value: new THREE.Vector3(1, 0, 0) },
  uTorches: { value: Array.from({ length: TORCHES.max }, () => new THREE.Vector3()) },
  uTorchCount: { value: 0 },
  uTorchRadius: { value: 0.5 },
});

/**
 * Planet ground: vertex colors plus a grassy texture on plains, drifting light on the sea floor, and warm torchlight
 * around units on the night side.
 */
const makeGroundMaterial = (uniforms: GroundUniforms) => {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float surface;\nvarying float vSurface;\nvarying vec3 vPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurface = surface;\nvPos = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform float uTime;\nuniform vec3 uSunDir;\nuniform vec3 uTorches[${TORCHES.max}];\nuniform int uTorchCount;\nuniform float uTorchRadius;\nvarying float vSurface;\nvarying vec3 vPos;\n${NOISE_GLSL}`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        {
          float torch = 0.0;
          for (int i = 0; i < ${TORCHES.max}; i++) {
            if (i >= uTorchCount) break;
            float k = 1.0 - smoothstep(0.0, uTorchRadius, distance(vPos, uTorches[i]));
            torch += k * k;
          }
          float night = 1.0 - smoothstep(-0.12, 0.2, dot(normalize(vPos), uSunDir));
          float flicker = 0.92 + 0.08 * sin(uTime * 13.0 + vPos.x * 9.0) * sin(uTime * 7.3 + vPos.z * 7.0);
          // Warm light: partly the lit surface's own color, partly plain firelight (so grass doesn't glow green).
          totalEmissiveRadiance += vec3(1.0, 0.6, 0.28) * min(torch, 1.3) * night * flicker * (0.22 + diffuseColor.rgb * 0.9);
        }`,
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
  material.customProgramCacheKey = () => 'tp-ground-torch';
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

export const Planet = ({
  world,
  time: gameTime,
  phase,
  onTileTap,
}: {
  world: World;
  time: number;
  phase: number;
  onTileTap: (tile: number) => void;
}) => {
  const { geometry, faceToTile } = useMemo(() => buildPlanetGeometry(world), [world]);
  const time = useMemo(() => ({ value: 0 }), []);
  const uniforms = useMemo(() => makeGroundUniforms(time), [time]);
  const ground = useMemo(() => makeGroundMaterial(uniforms), [uniforms]);
  const latest = useRef({ gameTime, phase });
  latest.current = { gameTime, phase };
  const tileWorld = useMemo(() => tileSize(world.tiles[0]), [world]);
  const water = useMemo(() => makeWaterMaterial(time), [time]);
  useTicker();
  useFrame(({ clock, camera }) => {
    time.value = clock.elapsedTime;
    uniforms.uSunDir.value.fromArray(sunDirection(renderTime(latest.current.gameTime), latest.current.phase));
    uniforms.uTorchRadius.value = tileWorld * TORCHES.radius;
    // Nearest torches to the camera, if there are more than the shader takes.
    const all = torchStore.positions;
    const list = all.length <= TORCHES.max ? all : [...all].sort((a, b) => a.distanceToSquared(camera.position) - b.distanceToSquared(camera.position)).slice(0, TORCHES.max);
    list.forEach((p, i) => uniforms.uTorches.value[i].copy(p));
    uniforms.uTorchCount.value = list.length;
  });

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > TAP_SLOP || e.faceIndex == null) return;
    e.stopPropagation();
    onTileTap(faceToTile[e.faceIndex]);
  };

  return (
    <group>
      <mesh geometry={geometry} material={ground} onClick={handleClick} receiveShadow castShadow />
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
