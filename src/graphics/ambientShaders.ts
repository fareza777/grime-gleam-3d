/**
 * Lightweight animated ShaderMaterials for workshop ambience (Mali-G52 60 FPS friendly).
 */
import * as THREE from 'three';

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
  float aFbm2(vec2 p) {
    return aNoise(p) * 0.65 + aNoise(p * 2.1 + 3.7) * 0.35;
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
        vec2 p = vWorld.xy - uCenter.xy;
        float h = clamp((p.y + 1.1) / 2.7, 0.0, 1.0);

        vec3 dayTop = vec3(0.32, 0.56, 0.86);
        vec3 dayHor = vec3(1.25, 1.15, 0.98);
        vec3 nightTop = vec3(0.01, 0.02, 0.06);
        vec3 nightHor = vec3(0.28, 0.16, 0.12);
        vec3 sky = mix(mix(dayHor, dayTop, smoothstep(0.15, 0.95, h)), mix(nightHor, nightTop, smoothstep(0.05, 0.7, h)), uDusk);

        // Sun glow
        float sun = exp(-length(p - vec2(0.6, 1.05)) * 2.6);
        sky += vec3(1.1, 0.95, 0.65) * sun * (1.0 - uDusk);

        // Drifting clouds (fast 2-octave)
        vec2 cp = p * vec2(1.4, 2.5) + vec2(uTime * 0.022, 0.0);
        float cl = smoothstep(0.50, 0.78, aFbm2(cp)) * smoothstep(0.25, 0.6, h);
        vec3 cloudCol = mix(vec3(1.1, 1.06, 1.0), vec3(0.16, 0.15, 0.2), uDusk);
        sky = mix(sky, cloudCol, cl * 0.82);

        // Distant hills
        float hill = -0.62 + sin(p.x * 2.2 + 1.2) * 0.11 + cos(p.x * 4.5) * 0.04;
        float hillMask = smoothstep(hill + 0.015, hill - 0.015, p.y);
        vec3 hillCol = mix(vec3(0.52, 0.60, 0.48), vec3(0.03, 0.04, 0.06), uDusk);
        sky = mix(sky, hillCol, hillMask);

        // Swaying foliage (fast 2-octave)
        float sway = sin(uTime * 1.3 + p.y * 2.0) * 0.028;
        vec2 lp = p + vec2(sway, 0.0);
        float region = smoothstep(0.2, -0.55, lp.x + lp.y * 0.55 + 0.25);
        if (region > 0.02) {
          float leaves = aFbm2(lp * 5.2 + 11.0);
          float foliage = smoothstep(0.42, 0.5, leaves * region + region * 0.25);
          vec3 leafCol = mix(vec3(0.12, 0.26, 0.08), vec3(0.30, 0.48, 0.15), smoothstep(0.45, 0.75, leaves));
          leafCol = mix(leafCol, vec3(0.01, 0.015, 0.01), uDusk);
          sky = mix(sky, leafCol, foliage);
        }

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
}

/** Pure analytical sunbeam shaft — zero noise, zero discard, ultra-fast on mobile! */
export function createSunbeamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color('#ffe2b0') },
      uOpacity: { value: 0.11 },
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
      void main() {
        float edge = sin(clamp(vUv.x, 0.0, 1.0) * 3.14159265);
        edge *= edge;
        float fade = smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.22, vUv.y);
        float shimmer = 0.85 + 0.15 * sin(vUv.x * 12.0 + uSeed + uTime * 0.4);
        gl_FragColor = vec4(uColor, edge * fade * shimmer * uOpacity);
      }
    `,
  });
}

/** Warm window-shaped light patch projected onto bench/floor (fast analytical panes). */
export function createLightPatchMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    uniforms: {
      uColor: { value: new THREE.Color('#ffcf8a') },
      uOpacity: { value: 0.18 },
      uTime: { value: 0 },
    },
    vertexShader: WORLD_VERTEX,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * vec2(1.0, 1.6);
        float soft = 0.035;
        float rect = smoothstep(0.0, soft, p.x) * smoothstep(1.0, 1.0 - soft, p.x) * smoothstep(0.0, soft, p.y) * smoothstep(1.1, 1.1 - soft, p.y);
        float arch = smoothstep(0.5 + soft, 0.5 - soft, length(p - vec2(0.5, 1.1))) * step(1.1, p.y);
        float shape = max(rect, arch);
        float mv = smoothstep(0.02, 0.045, abs(p.x - 0.5));
        float mh = smoothstep(0.02, 0.045, abs(p.y - 0.5)) * smoothstep(0.02, 0.045, abs(p.y - 1.1));
        shape *= mv * mh;
        gl_FragColor = vec4(uColor, shape * uOpacity);
      }
    `,
  });
}

/** GPU-animated floating dust motes: lightweight count for smooth mobile FPS. */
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
      uOpacity: { value: 0.72 },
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
        vec3 rel = p - uBeamOrigin;
        float along = dot(rel, uBeamDir);
        float dist = length(rel - uBeamDir * along);
        float inBeam = smoothstep(1.1, 0.25, dist);
        float twinkle = 0.55 + 0.45 * sin(uTime * (1.5 + aSeed * 3.0) + aSeed * 20.0);
        vA = (0.15 + inBeam * 0.85) * twinkle * smoothstep(0.0, 0.1, rise) * smoothstep(1.0, 0.85, rise);
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_PointSize = (0.022 + aSeed * 0.03) * 420.0 / max(0.5, -mv.z);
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
        gl_FragColor = vec4(uColor, a);
      }
    `,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  return pts;
}
