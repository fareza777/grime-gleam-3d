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
 * Lightweight glossy water film for mobile GPUs (2-ripple fast shimmer, zero heavy loops).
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
    roughness: 0.06,
    metalness: 0.05,
    transparent: true,
    opacity: puddle ? 0.5 : 0.82,
    depthWrite: !puddle,
    polygonOffset: puddle,
    polygonOffsetFactor: -1,
    envMapIntensity: 1.5,
  });
  material.customProgramCacheKey = () => (puddle ? 'water_puddle_mobile_v2' : 'water_surface_mobile_v2');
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
        uniform float uRadius;`
      )
      .replace(
        '#include <alphamap_fragment>',
        /* glsl */ `#include <alphamap_fragment>
        float wRad = length(vWaterXY) / max(0.01, uRadius);
        float wWave = 0.5 + 0.5 * sin(vWaterXY.x * 4.2 + sin(vWaterXY.y * 3.8)) * cos(vWaterXY.y * 4.5);
        float wEdge = 1.0 - smoothstep(0.68, 0.98, wRad);
        float wCover = ${puddle ? 'smoothstep(0.85 - uWet * 0.85, 1.0 - uWet * 0.72, wWave * 0.45 + 0.48) * wEdge * uWet' : '1.0'};
        diffuseColor.a *= wCover;`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `#include <roughnessmap_fragment>
        float wShimmer = 0.5 + 0.5 * sin(length(vWaterXY) * 26.0 - uTime * 6.5) * uRain;
        roughnessFactor = mix(0.05, 0.14, wShimmer * 0.5);`
      );
  };
  return { material, uniforms };
}
