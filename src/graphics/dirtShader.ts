/**
 * Mobile-optimized shader chunks injected into MeshStandardMaterial for cleanable relic parts.
 * Mask channels: R = mud, G = rust/moss/verdigris/tar, B = active foam, A = polish.
 * Zero nested Voronoi loops — delivers organic mud cracks, pitted rust, active foam & wet sheen at 60 FPS on Mali-G52!
 */
export const DIRT_VERTEX_COMMON = /* glsl */ `
  #include <common>
  varying float vLocalY;
`;

export const DIRT_VERTEX_BEGIN = /* glsl */ `
  #include <begin_vertex>
  vLocalY = position.y;
`;

export const DIRT_FRAGMENT_COMMON = /* glsl */ `
  #include <common>
  varying float vLocalY;
  uniform sampler2D uDirtMask;
  uniform sampler2D uWetMask;
  uniform vec3 uMudColor;
  uniform vec3 uMudDark;
  uniform vec3 uRustColor;
  uniform float uRustGloss;
  uniform float uPorosity;
  uniform float uRadarPulse;
  uniform float uCleanSweep;
  uniform float uTime;

  float grimeHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float grimeNoise(vec2 uv) {
    vec2 i = floor(uv);
    vec2 f = fract(uv);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(grimeHash(i), grimeHash(i + vec2(1.0, 0.0)), u.x),
      mix(grimeHash(i + vec2(0.0, 1.0)), grimeHash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }
`;

export const DIRT_MAP_FRAGMENT = /* glsl */ `
  #include <map_fragment>
  vec4 ggMask = texture2D(uDirtMask, vMapUv);
  float ggWet = texture2D(uWetMask, vMapUv).r;
  float ggMud = 0.0;
  float ggThick = 0.0;
  float ggCrack = 0.0;
  float ggRust = 0.0;
  float ggFoam = 0.0;
  float ggCrumb = 0.5;
  float ggBubbleDome = 0.0;

  // Skip all procedural grime math completely on spotless metal/ceramic!
  if (ggMask.r + ggMask.g + ggMask.b > 0.008) {
    float ggN1 = grimeNoise(vMapUv * 32.0);
    float ggN2 = grimeNoise(vMapUv * 78.0);
    ggCrumb = ggN1 * 0.62 + ggN2 * 0.38;
    vec3 ggBase = diffuseColor.rgb;

    // ---- Mud: thin stain film -> thick dusty crust with lightweight dry cracks
    if (ggMask.r > 0.008) {
      float ggMudRaw = ggMask.r + (ggCrumb - 0.5) * 0.24;
      ggMud = smoothstep(0.02, 0.26, ggMudRaw);
      ggThick = smoothstep(0.34, 0.78, ggMudRaw);
      ggCrack = (1.0 - smoothstep(0.0, 0.075, abs(ggN2 - 0.5))) * ggThick * (1.0 - ggWet);
      vec3 ggDry = mix(uMudColor * 0.72, uMudColor * 1.32, ggCrumb);
      vec3 ggWetMud = uMudDark * (0.78 + ggCrumb * 0.48);
      vec3 ggStain = mix(ggBase * 0.52, uMudDark * 1.55, 0.82);
      vec3 ggMudCol = mix(ggStain, ggDry, ggThick);
      ggMudCol = mix(ggMudCol, ggWetMud, ggWet * 0.85);
      ggMudCol *= 1.0 - ggCrack * 0.55;
      diffuseColor.rgb = mix(diffuseColor.rgb, ggMudCol, ggMud);
    }

    // ---- Rust / moss / verdigris / tar: pitted multi-tone crust
    if (ggMask.g > 0.008) {
      float ggRustRaw = ggMask.g + (ggCrumb - 0.5) * 0.26;
      ggRust = smoothstep(0.08, 0.44, ggRustRaw);
      float ggHalo = smoothstep(0.0, 0.12, ggMask.g) * (1.0 - ggRust);
      vec3 ggRustCol = mix(uRustColor * 0.42, uRustColor * 1.48, ggCrumb);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * mix(vec3(1.0), uRustColor * 2.1, 0.5), ggHalo * 0.55);
      diffuseColor.rgb = mix(diffuseColor.rgb, ggRustCol, ggRust);
    }

    // ---- Active foam: analytic sparkling bubble sheen (zero Voronoi loops!)
    if (ggMask.b > 0.02) {
      ggFoam = smoothstep(0.05, 0.55, ggMask.b);
      ggBubbleDome = 0.5 + 0.5 * sin(vMapUv.x * 180.0 + ggN1 * 4.0) * sin(vMapUv.y * 180.0 + uTime * 2.4);
      vec3 ggFoamCol = vec3(0.92, 0.96, 1.0) * (0.88 + ggBubbleDome * 0.14);
      diffuseColor.rgb = mix(diffuseColor.rgb, ggFoamCol, ggFoam * 0.92);
    }
  }

  float ggPolish = ggMask.a;
  diffuseColor.rgb *= 1.0 + ggPolish * 0.16;
  diffuseColor.rgb *= 1.0 - ggWet * (0.10 + uPorosity * 0.24) * (1.0 - ggMud);
  float ggSheen = ggWet * (1.0 - ggFoam);
`;

export const DIRT_ROUGHNESS_FRAGMENT = /* glsl */ `
  #include <roughnessmap_fragment>
  float ggDirtTotal = clamp(ggMud + ggRust, 0.0, 1.0);
  roughnessFactor = mix(roughnessFactor, mix(0.95, 0.42, uRustGloss), ggRust);
  roughnessFactor = mix(roughnessFactor, mix(0.95, 0.34, ggWet), ggMud);
  roughnessFactor *= mix(1.0, 0.45, ggPolish * (1.0 - ggDirtTotal));
  roughnessFactor = mix(roughnessFactor, 0.08, ggSheen * (1.0 - ggDirtTotal * 0.7) * 0.88);
  roughnessFactor = mix(roughnessFactor, 0.24, ggFoam);
`;

export const DIRT_METALNESS_FRAGMENT = /* glsl */ `
  #include <metalnessmap_fragment>
  float ggCover = clamp(smoothstep(0.0, 0.6, ggMud) + ggRust * 1.1 + ggFoam * 0.95, 0.0, 1.0);
  metalnessFactor *= (1.0 - ggCover);
`;

export const DIRT_NORMAL_FRAGMENT = /* glsl */ `
  #include <normal_fragment_maps>
  if (ggMud + ggRust + ggFoam > 0.04) {
    float ggReliefH = ggMud * (0.20 + ggThick * (0.42 + ggCrumb * 0.6)) - ggCrack * 0.38
      + ggRust * (0.36 + ggCrumb * 0.68)
      + ggFoam * (0.22 + ggBubbleDome * 0.36);
    vec3 ggDPosX = dFdx(vViewPosition);
    vec3 ggDPosY = dFdy(vViewPosition);
    vec3 ggSurfGrad = cross(ggDPosY, normal) * dFdx(ggReliefH) + cross(normal, ggDPosX) * dFdy(ggReliefH);
    float ggDet = abs(dot(ggDPosX, cross(ggDPosY, normal)));
    if (ggDet > 1e-4) {
      vec3 ggPerturbed = normal - clamp(ggSurfGrad * (0.045 / ggDet), vec3(-0.65), vec3(0.65));
      float ggLen = length(ggPerturbed);
      if (ggLen > 1e-4) {
        normal = ggPerturbed / ggLen;
      }
    }
  }
`;

export const DIRT_EMISSIVE_FRAGMENT = /* glsl */ `
  #include <emissivemap_fragment>
  if (uRadarPulse > 0.01) {
    float ggAnyDirt = smoothstep(0.04, 0.24, max(ggMask.r, ggMask.g));
    float ggWave = 0.52 + 0.48 * sin(uTime * 9.0 + vMapUv.y * 24.0);
    totalEmissiveRadiance += vec3(1.65, 0.58, 0.06) * uRadarPulse * ggAnyDirt * ggWave;
  }
  if (uCleanSweep > 0.001) {
    float sweepPos = (1.0 - uCleanSweep) * 2.4 - 0.2;
    float band = exp(-pow((vLocalY - sweepPos) * 4.5, 2.0));
    totalEmissiveRadiance += vec3(1.5, 1.35, 0.85) * band * sin(uCleanSweep * 3.14159);
  }
`;
