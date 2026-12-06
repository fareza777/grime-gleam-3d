import * as THREE from 'three';

export interface WaterSurface {
  material: THREE.MeshStandardMaterial;
  uniforms: {
    uTime: { value: number };
    uWet: { value: number };
    uRain: { value: number };
    uRadius: { value: number };
  };
}

/**
 * Glossy water film with procedural rain-drop ripple rings, built on
 * MeshStandardMaterial so it picks up real environment reflections.
 * `puddle` mode breaks the film into irregular patches that grow with uWet.
 */
export function createWaterSurface(color: string, puddle: boolean): WaterSurface {
  const uniforms = {
    uTime: { value: 0 },
    uWet: { value: puddle ? 0 : 1 },
    uRain: { value: puddle ? 0 : 0.25 },
    uRadius: { value: 1 },
  };
  const material = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.04,
    metalness: 0.0,
    transparent: true,
    opacity: puddle ? 0.55 : 0.82,
    depthWrite: !puddle,
    polygonOffset: puddle,
    polygonOffsetFactor: -1,
    envMapIntensity: 1.6,
  });
  material.customProgramCacheKey = () => (puddle ? 'water_puddle_v1' : 'water_surface_v1');
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWaterXY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWaterXY = position.xy;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        varying vec2 vWaterXY;
        uniform float uTime;
        uniform float uWet;
        uniform float uRain;
        uniform float uRadius;
        float wHash(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }
        float wNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(wHash(i), wHash(i + vec2(1.0, 0.0)), u.x), mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), u.x), u.y);
        }
        float wRipples(vec2 p) {
          float h = 0.0;
          for (int k = 0; k < 6; k++) {
            float fk = float(k);
            float clock = uTime * (0.9 + fk * 0.13) + fk * 0.37;
            float cell = floor(clock);
            float age = fract(clock);
            vec2 c = (vec2(wHash(vec2(cell, fk)), wHash(vec2(fk, cell + 4.1))) * 2.0 - 1.0) * uRadius * 0.85;
            float r = length(p - c);
            float front = age * 0.55 * uRadius;
            h += sin((r - front) * 70.0 / uRadius) * exp(-abs(r - front) * 22.0 / uRadius) * (1.0 - age);
          }
          return h;
        }`
      )
      .replace(
        '#include <alphamap_fragment>',
        /* glsl */ `#include <alphamap_fragment>
        float wPatch = wNoise(vWaterXY * 2.2 / uRadius + 3.0) * 0.6 + wNoise(vWaterXY * 5.0 / uRadius) * 0.4;
        float wCover = ${puddle ? 'smoothstep(1.0 - uWet * 0.95, 1.05 - uWet * 0.9, wPatch + 0.15)' : '1.0'};
        diffuseColor.a *= wCover;
        if (diffuseColor.a < 0.004) discard;`
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
        float wH = (wRipples(vWaterXY) * uRain * 0.015 + (wNoise(vWaterXY * 9.0 / uRadius + uTime * 0.3) - 0.5) * 0.004) * uRadius;
        vec3 wDx = dFdx(vViewPosition);
        vec3 wDy = dFdy(vViewPosition);
        vec3 wGrad = cross(wDy, normal) * dFdx(wH) + cross(normal, wDx) * dFdy(wH);
        float wDet = 1.0 / max(1e-5, abs(dot(wDx, cross(wDy, normal))));
        normal = normalize(normal - wGrad * wDet);`
      );
  };
  return { material, uniforms };
}
