// Unit torchlight for any material: warm light around every unit on the night side, added in the shader (no real
// lights), so ground, trees, units and buildings near a torch all glow. Uniforms are shared and updated once a frame.
import * as THREE from 'three';
import { TORCHES } from '../rules';
import { PLANET_RADIUS } from './geometry';

export const torchUniforms = {
  uTorchSun: { value: new THREE.Vector3(1, 0, 0) },
  uTorches: { value: Array.from({ length: TORCHES.max }, () => new THREE.Vector3()) },
  uTorchCount: { value: 0 },
  uTorchRadius: { value: 0.5 },
  uTorchTime: { value: 0 },
  uLamps: { value: Array.from({ length: TORCHES.lampMax }, () => new THREE.Vector3()) },
  uLampCount: { value: 0 },
  uLampRadius: { value: 0.4 },
};

const PARS = /* glsl */ `
uniform vec3 uTorchSun;
uniform vec3 uTorches[${TORCHES.max}];
uniform int uTorchCount;
uniform float uTorchRadius;
uniform float uTorchTime;
uniform vec3 uLamps[${TORCHES.lampMax}];
uniform int uLampCount;
uniform float uLampRadius;
varying vec3 vTorchWorld;
`;

const FRAGMENT = /* glsl */ `
{
  // Reach is measured along the planet's surface (by direction from the center), so a torch held high lights the
  // ground below it, the treetops and the unit alike. Brightness also depends on which way a surface faces the torch,
  // so buildings keep their shape instead of glowing flat.
  vec3 here = normalize(vTorchWorld) * ${PLANET_RADIUS.toFixed(1)};
  vec3 worldNormal = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
  float torch = 0.0;
  for (int i = 0; i < ${TORCHES.max}; i++) {
    if (i >= uTorchCount) break;
    float k = 1.0 - smoothstep(0.0, uTorchRadius, distance(here, normalize(uTorches[i]) * ${PLANET_RADIUS.toFixed(1)}));
    if (k <= 0.0) continue;
    float facing = max(dot(worldNormal, normalize(uTorches[i] - vTorchWorld)), 0.0);
    torch += k * k * (0.25 + 0.75 * facing);
  }
  // Buildings' and settlements' own glow: dimmer and shorter-reaching than torches.
  for (int i = 0; i < ${TORCHES.lampMax}; i++) {
    if (i >= uLampCount) break;
    float k = 1.0 - smoothstep(0.0, uLampRadius, distance(here, normalize(uLamps[i]) * ${PLANET_RADIUS.toFixed(1)}));
    if (k <= 0.0) continue;
    float facing = max(dot(worldNormal, normalize(uLamps[i] - vTorchWorld)), 0.0);
    torch += k * k * (0.3 + 0.7 * facing) * ${TORCHES.lampStrength.toFixed(2)};
  }
  // Torches matter at night; the planet sits at the origin, so the surface "up" is the world position's direction.
  float night = 1.0 - smoothstep(-0.12, 0.2, dot(normalize(vTorchWorld), uTorchSun));
  float flicker = 0.9 + 0.1 * sin(uTorchTime * 13.0 + vTorchWorld.x * 9.0) * sin(uTorchTime * 7.3 + vTorchWorld.z * 7.0);
  // Warm light, mostly lighting the surface's own color (a little plain firelight so grass doesn't glow green).
  totalEmissiveRadiance += vec3(1.0, 0.62, 0.3) * min(torch, 1.4) * night * flicker * (0.15 + diffuseColor.rgb * 1.5);
}
`;

/** Player-colored parts glow softly at night so you can tell whose units and buildings are whose in the dark. */
const TEAM_GLOW = /* glsl */ `
{
  float teamNight = 1.0 - smoothstep(-0.12, 0.2, dot(normalize(vTorchWorld), uTorchSun));
  totalEmissiveRadiance += diffuseColor.rgb * teamNight * ${TORCHES.teamGlow.toFixed(2)};
}
`;

/**
 * Add torchlight to a lit material (keeps any onBeforeCompile it already has). `key` names its shader program.
 * `teamGlow`: the material is a player-colored part, which also glows in its own color at night.
 */
export const withTorchlight = <M extends THREE.Material>(material: M, key: string, teamGlow = false): M => {
  const previous = material.onBeforeCompile.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    previous(shader, renderer);
    Object.assign(shader.uniforms, torchUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vTorchWorld;`)
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        {
          vec4 tw = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            tw = instanceMatrix * tw;
          #endif
          vTorchWorld = (modelMatrix * tw).xyz;
        }`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${PARS}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${FRAGMENT}${teamGlow ? TEAM_GLOW : ''}`);
  };
  const previousKey = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${previousKey()}|torch-${key}${teamGlow ? '-team' : ''}`;
  return material;
};
