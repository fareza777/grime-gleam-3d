/**
 * Shader chunks injected into MeshStandardMaterial for cleanable relic parts.
 * Mask channels: R = mud, G = rust/moss/verdigris/tar, B = active foam, A = polish.
 * A second low-res mask (uWetMask.r) drives water sheen, beading and drips.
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
  // x = distance to cell border (F2 - F1), y = F1
  vec2 grimeCells(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    float f1 = 8.0;
    float f2 = 8.0;
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec2 g = vec2(float(x), float(y));
        vec2 o = vec2(grimeHash(i + g), grimeHash(i + g + 19.7));
        vec2 r = g + o - f;
        float d = dot(r, r);
        if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) { f2 = d; }
      }
    }
    return vec2(sqrt(f2) - sqrt(f1), sqrt(f1));
  }
`;

export const DIRT_MAP_FRAGMENT = /* glsl */ `
  #include <map_fragment>
  vec4 ggMask = texture2D(uDirtMask, vMapUv);
  float ggWet = texture2D(uWetMask, vMapUv).r;
  float ggN1 = grimeNoise(vMapUv * 36.0);
  float ggN2 = grimeNoise(vMapUv * 88.0);
  float ggN3 = grimeNoise(vMapUv * 150.0);
  float ggCrumb = ggN1 * 0.54 + ggN2 * 0.32 + ggN3 * 0.14;
  vec3 ggBase = diffuseColor.rgb;

  // ---- Mud: thin stain film -> thick dusty crust with dry cracks
  float ggMudRaw = ggMask.r + (ggCrumb - 0.5) * 0.24 * step(0.01, ggMask.r);
  float ggMud = smoothstep(0.02, 0.26, ggMudRaw);
  float ggThick = smoothstep(0.34, 0.78, ggMudRaw);
  vec2 ggCell = grimeCells(vMapUv * 24.0 + ggN1 * 0.6);
  float ggCrack = (1.0 - smoothstep(0.0, 0.06 + ggN2 * 0.04, ggCell.x)) * ggThick * (1.0 - ggWet);
  vec3 ggDry = mix(uMudColor * 0.7, uMudColor * 1.35, ggCrumb);
  ggDry *= 0.88 + smoothstep(0.0, 0.5, ggCell.y) * 0.18; // domed crust flakes
  vec3 ggWetMud = uMudDark * (0.75 + ggCrumb * 0.55);
  vec3 ggStain = mix(ggBase * 0.5, uMudDark * 1.6, 0.85);
  vec3 ggMudCol = mix(ggStain, ggDry, ggThick);
  ggMudCol = mix(ggMudCol, ggWetMud, ggWet * 0.85);
  ggMudCol *= 1.0 - ggCrack * 0.7;

  // ---- Rust / moss / verdigris / tar: pitted multi-tone crust + bleed halo
  float ggRustRaw = ggMask.g + (ggCrumb - 0.5) * 0.28 * step(0.01, ggMask.g);
  float ggRust = smoothstep(0.08, 0.45, ggRustRaw);
  float ggHalo = smoothstep(0.0, 0.12, ggMask.g) * (1.0 - ggRust);
  float ggFlake = smoothstep(0.55, 0.8, grimeNoise(vMapUv * 70.0 + 3.1));
  vec3 ggRustCol = mix(uRustColor * 0.38, uRustColor * 1.55, ggCrumb);
  ggRustCol = mix(ggRustCol, uRustColor * vec3(1.5, 1.25, 0.8), ggFlake * 0.45);
  ggRustCol *= 0.8 + ggN3 * 0.35;

  // ---- Active foam: dense bubble cells that slowly pop & drift
  float ggFoam = smoothstep(0.05, 0.55, ggMask.b);
  vec2 ggBub = grimeCells(vMapUv * 75.0 + vec2(0.0, uTime * 0.12));
  float ggBubbleRim = smoothstep(0.02, 0.12, ggBub.x) * (1.0 - smoothstep(0.12, 0.3, ggBub.x));
  float ggBubbleDome = 1.0 - smoothstep(0.0, 0.55, ggBub.y);
  vec3 ggFoamCol = vec3(0.92, 0.96, 1.0) * (0.86 + ggBubbleDome * 0.16);
  ggFoamCol = mix(ggFoamCol, ggRustCol * 1.6 + 0.25, ggRust * 0.3);
  ggFoamCol = mix(ggFoamCol, uMudColor * 1.6 + 0.2, ggMud * 0.22);

  // ---- Compose
  float ggPolish = ggMask.a;
  diffuseColor.rgb *= 1.0 + ggPolish * 0.16;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * mix(vec3(1.0), uRustColor * 2.2, 0.55), ggHalo * 0.6);
  diffuseColor.rgb = mix(diffuseColor.rgb, ggRustCol, ggRust);
  diffuseColor.rgb = mix(diffuseColor.rgb, ggMudCol, ggMud);
  // Wet darkening of porous surfaces
  diffuseColor.rgb *= 1.0 - ggWet * (0.12 + uPorosity * 0.28) * (1.0 - ggMud);
  diffuseColor.rgb = mix(diffuseColor.rgb, ggFoamCol, ggFoam * 0.94);

  // ---- Smooth glossy water sheen & gentle vertical sheet-flow (zero noisy pixel speckles!)
  float ggFlow = grimeNoise(vec2(vMapUv.x * 26.0, vMapUv.y * 6.0 + uTime * 0.55));
  float ggSheen = ggWet * (0.72 + ggFlow * 0.28) * (1.0 - ggFoam);
`;

export const DIRT_ROUGHNESS_FRAGMENT = /* glsl */ `
  #include <roughnessmap_fragment>
  float ggDirtTotal = clamp(ggMud + ggRust, 0.0, 1.0);
  roughnessFactor = mix(roughnessFactor, mix(0.96, 0.42, uRustGloss), ggRust);
  roughnessFactor = mix(roughnessFactor, mix(0.96, 0.34, ggWet), ggMud);
  roughnessFactor *= mix(1.0, 0.48, ggPolish * (1.0 - ggDirtTotal));
  // Silky smooth wet clearcoat gloss on freshly washed metal/glass/ceramic
  roughnessFactor = mix(roughnessFactor, 0.10, ggSheen * (1.0 - ggDirtTotal * 0.7) * 0.85);
  roughnessFactor = mix(roughnessFactor, 0.24, ggFoam);
`;

export const DIRT_METALNESS_FRAGMENT = /* glsl */ `
  #include <metalnessmap_fragment>
  float ggCover = clamp(smoothstep(0.0, 0.6, ggMud) + ggRust * 1.1 + ggFoam * 0.95, 0.0, 1.0);
  metalnessFactor *= (1.0 - ggCover);
`;

export const DIRT_NORMAL_FRAGMENT = /* glsl */ `
  #include <normal_fragment_maps>
  // Smooth organic relief for mud, rust & foam only — keep clean wet brass razor-smooth!
  float ggReliefH = ggMud * (0.22 + ggThick * (0.45 + ggCrumb * 0.7)) - ggCrack * 0.45
    + ggRust * (0.4 + ggCrumb * 0.8 + ggFlake * 0.32)
    + ggFoam * (0.26 + ggBubbleDome * 0.48);
  if (ggMud + ggRust + ggFoam > 0.02) {
    vec3 ggDPosX = dFdx(vViewPosition);
    vec3 ggDPosY = dFdy(vViewPosition);
    float ggDHX = dFdx(ggReliefH);
    float ggDHY = dFdy(ggReliefH);
    vec3 ggSurfGrad = cross(ggDPosY, normal) * ggDHX + cross(normal, ggDPosX) * ggDHY;
    float ggInvDet = 1.0 / max(1e-5, abs(dot(ggDPosX, cross(ggDPosY, normal))));
    normal = normalize(normal - ggSurfGrad * ggInvDet * 0.055);
  }
`;

export const DIRT_EMISSIVE_FRAGMENT = /* glsl */ `
  #include <emissivemap_fragment>
  float ggAnyDirt = smoothstep(0.04, 0.24, max(ggMask.r, ggMask.g));
  float ggWave = 0.52 + 0.48 * sin(uTime * 9.0 + vMapUv.y * 24.0);
  totalEmissiveRadiance += vec3(1.65, 0.58, 0.06) * uRadarPulse * ggAnyDirt * ggWave;
  if (uCleanSweep > 0.001) {
    float sweepPos = (1.0 - uCleanSweep) * 2.4 - 0.2;
    float band = exp(-pow((vLocalY - sweepPos) * 4.5, 2.0));
    totalEmissiveRadiance += vec3(1.5, 1.35, 0.85) * band * sin(uCleanSweep * 3.14159);
  }
`;
