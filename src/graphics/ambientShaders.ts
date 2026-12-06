/**
 * Small animated ShaderMaterials for workshop ambience. All of them end with
 * the tone-mapping + colour-space chunks so they look identical whether the
 * frame goes through the bloom composer or straight to the canvas.
 */
import * as THREE from 'three';

// Output stays in linear HDR because EffectComposer + OutputPass applies
// single-pass ACESFilmic tone-mapping & sRGB encoding cleanly across all modes.
const OUTPUT = ``;

const NOISE = /* glsl */ `
  float aHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float aNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(aHash(i), aHash(i + vec2(1.0, 0.0)), u.x), mix(aHash(i + vec2(0.0, 1.0)), aHash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float aFbm(vec2 p) {
    float s = 0.0;
    float a = 0.5;
    for (int i = 0; i < 5; i++) { s += aNoise(p) * a; p *= 2.03; a *= 0.5; }
    return s;
  }
`;

const WORLD_VERTEX = /* glsl */ `
  varying vec3 vWorld;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

/** Sky, drifting clouds, distant hills and wind-swayed foliage seen through the window. */
export function createWindowViewMaterial(center: THREE.Vector3): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uDusk: { value: 0 },
      uCenter: { value: center.clone() },
    },
    vertexShader: WORLD_VERTEX,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uDusk;
      uniform vec3 uCenter;
      varying vec3 vWorld;
      ${NOISE}
      void main() {
        vec2 p = vWorld.xy - uCenter.xy;           // window-local, ~[-0.83,0.83] x [-1.1,1.6]
        float h = clamp((p.y + 1.1) / 2.7, 0.0, 1.0);

        vec3 dayTop = vec3(0.32, 0.56, 0.86);
        vec3 dayHor = vec3(1.55, 1.38, 1.1);
        vec3 nightTop = vec3(0.01, 0.02, 0.06);
        vec3 nightHor = vec3(0.32, 0.17, 0.12);
        vec3 sky = mix(mix(dayHor, dayTop, smoothstep(0.15, 0.95, h)), mix(nightHor, nightTop, smoothstep(0.05, 0.7, h)), uDusk);

        // Sun glow from the upper right
        float sun = exp(-length(p - vec2(0.6, 1.05)) * 2.6);
        sky += vec3(1.6, 1.3, 0.85) * sun * (1.0 - uDusk);

        // Stars at dusk
        float star = step(0.995, aHash(floor(p * 90.0))) * smoothstep(0.35, 0.8, h);
        sky += vec3(star) * uDusk * (0.6 + 0.4 * sin(uTime * 3.0 + p.x * 50.0));

        // Drifting clouds
        vec2 cp = p * vec2(1.3, 2.6) + vec2(uTime * 0.025, 0.0);
        float cl = smoothstep(0.48, 0.78, aFbm(cp + aFbm(cp * 0.7) * 0.6)) * smoothstep(0.25, 0.6, h);
        vec3 cloudCol = mix(vec3(1.45, 1.38, 1.3), vec3(0.18, 0.16, 0.2), uDusk);
        sky = mix(sky, cloudCol, cl * 0.85);

        // Distant hazy hills
        float hill = -0.62 + aFbm(vec2(p.x * 1.6 + 3.0, 0.5)) * 0.32;
        float hillMask = smoothstep(hill + 0.01, hill - 0.01, p.y);
        vec3 hillCol = mix(vec3(0.55, 0.62, 0.5), vec3(0.03, 0.04, 0.06), uDusk);
        sky = mix(sky, hillCol, hillMask);

        // Nearby foliage swaying in the breeze (lower-left corner)
        float sway = sin(uTime * 1.3 + p.y * 2.0) * 0.03 + sin(uTime * 2.7 + p.x * 4.0) * 0.012;
        vec2 lp = p + vec2(sway, 0.0);
        float leaves = aFbm(lp * 5.5 + 11.0);
        float region = smoothstep(0.2, -0.55, lp.x + lp.y * 0.55 + 0.25);
        float foliage = smoothstep(0.42, 0.5, leaves * region + region * 0.25);
        vec3 leafCol = mix(vec3(0.12, 0.26, 0.08), vec3(0.32, 0.5, 0.16), smoothstep(0.5, 0.75, leaves));
        leafCol = mix(leafCol, vec3(0.01, 0.015, 0.01), uDusk);
        sky = mix(sky, leafCol, foliage);

        gl_FragColor = vec4(sky, 1.0);
        ${OUTPUT}
      }
    `,
  });
}

/** Volumetric-looking sunbeam shaft with drifting shimmer and glinting specks. */
export function createSunbeamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color('#ffe2b0') },
      uOpacity: { value: 0.13 },
      uTime: { value: 0 },
      uSeed: { value: 0 },
    },
    vertexShader: WORLD_VERTEX,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      uniform float uSeed;
      varying vec2 vUv;
      ${NOISE}
      void main() {
        float edge = pow(max(0.0, sin(clamp(vUv.x, 0.0, 1.0) * 3.14159265)), 1.8);
        float fade = smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.22, vUv.y);
        float shimmer = 0.65 + 0.35 * aNoise(vec2(vUv.x * 5.0 + uSeed, vUv.y * 1.5 - uTime * 0.08));
        float streak = 0.75 + 0.25 * aNoise(vec2(vUv.x * 18.0 + uSeed * 3.0, uTime * 0.05));
        vec2 sp = vec2(vUv.x * 60.0, vUv.y * 140.0 + uTime * 1.3);
        float speck = step(0.985, aHash(floor(sp))) * smoothstep(0.5, 0.0, length(fract(sp) - 0.5));
        float a = clamp(edge * fade * shimmer * streak * uOpacity + speck * edge * fade * 0.45, 0.0, 1.0);
        if (a < 0.002) discard;
        gl_FragColor = vec4(uColor, a);
        ${OUTPUT}
      }
    `,
  });
}

/** Warm window-shaped light patch (with leaf shadows) projected onto a flat surface. */
export function createLightPatchMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    uniforms: {
      uColor: { value: new THREE.Color('#ffcf8a') },
      uOpacity: { value: 0.22 },
      uTime: { value: 0 },
    },
    vertexShader: WORLD_VERTEX,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      ${NOISE}
      void main() {
        // Window silhouette in patch space: rect 2x3 panes + arched top
        vec2 p = vUv * vec2(1.0, 1.6);
        float soft = 0.03;
        float rect = smoothstep(0.0, soft, p.x) * smoothstep(1.0, 1.0 - soft, p.x) * smoothstep(0.0, soft, p.y) * smoothstep(1.1, 1.1 - soft, p.y);
        float arch = smoothstep(0.5 + soft, 0.5 - soft, length(p - vec2(0.5, 1.1))) * step(1.1, p.y);
        float shape = max(rect, arch);
        float mv = smoothstep(0.02, 0.045, abs(p.x - 0.5));
        float mh = smoothstep(0.02, 0.045, abs(p.y - 0.5)) * smoothstep(0.02, 0.045, abs(p.y - 1.1));
        shape *= mv * mh;
        // Swaying leaf shadows
        vec2 lp = p * 4.0 + vec2(sin(uTime * 1.3) * 0.15, cos(uTime * 1.1) * 0.08);
        float leaves = smoothstep(0.5, 0.62, aFbm(lp + 7.0)) * smoothstep(0.6, 0.0, p.x + p.y * 0.3);
        shape *= 1.0 - leaves * 0.75;
        float flicker = 0.92 + 0.08 * aNoise(vec2(uTime * 0.6, 1.0));
        gl_FragColor = vec4(uColor, shape * uOpacity * flicker);
        ${OUTPUT}
      }
    `,
  });
}

/** GPU-animated floating dust motes: zero per-frame CPU cost. */
export function createDustMotes(count: number): THREE.Points {
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 7.5;
    pos[i * 3 + 1] = Math.random();
    pos[i * 3 + 2] = -3.4 + Math.random() * 4.8;
    seed[i] = Math.random();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color('#fff1c9') },
      uBeamOrigin: { value: new THREE.Vector3(2.4, 2.6, -3.8) },
      uBeamDir: { value: new THREE.Vector3(-0.45, -0.62, 0.64).normalize() },
      uOpacity: { value: 0.75 },
    },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uTime;
      uniform vec3 uBeamOrigin;
      uniform vec3 uBeamDir;
      varying float vA;
      void main() {
        float rise = fract(position.y + uTime * (0.012 + aSeed * 0.02));
        vec3 p = vec3(
          position.x + sin(uTime * 0.31 + aSeed * 40.0) * 0.25,
          -0.3 + rise * 3.9,
          position.z + cos(uTime * 0.27 + aSeed * 31.0) * 0.2
        );
        // Motes glow brightly only while drifting through the sunbeam
        vec3 rel = p - uBeamOrigin;
        float along = dot(rel, uBeamDir);
        float dist = length(rel - uBeamDir * along);
        float inBeam = smoothstep(1.1, 0.25, dist);
        float twinkle = 0.55 + 0.45 * sin(uTime * (1.5 + aSeed * 3.0) + aSeed * 20.0);
        vA = (0.15 + inBeam * 0.85) * twinkle * smoothstep(0.0, 0.1, rise) * smoothstep(1.0, 0.85, rise);
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_PointSize = (0.022 + aSeed * 0.03) * 520.0 / max(0.5, -mv.z);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = smoothstep(1.0, 0.0, d) * vA * uOpacity;
        if (a < 0.01) discard;
        gl_FragColor = vec4(uColor, a);
        ${OUTPUT}
      }
    `,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  return pts;
}
