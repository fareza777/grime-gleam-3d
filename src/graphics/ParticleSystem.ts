import * as THREE from 'three';

export type ParticleKind = 'water' | 'mud' | 'rust' | 'foam' | 'mist' | 'sparkle' | 'drip' | 'dust';

/** Fragment shading style per particle. */
const SHAPE_DROPLET = 0;
const SHAPE_SPARKLE = 1;
const SHAPE_CHUNK = 2;
const SHAPE_SOFT = 3;

interface ParticleSlot {
  active: boolean;
  age: number;
  life: number;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  drag: number;
  size: number;
  r: number;
  g: number;
  b: number;
  shape: number;
  maxAlpha: number;
}

interface KindSpec {
  shape: number;
  spread: number;
  speed: [number, number];
  life: [number, number];
  gravity: number;
  drag: number;
  size: [number, number];
  color: [number, number, number];
  maxAlpha: number;
}

const KINDS: Record<ParticleKind, KindSpec> = {
  water: { shape: SHAPE_DROPLET, spread: 1.9, speed: [1.9, 4.1], life: [0.24, 0.46], gravity: 6.8, drag: 0.45, size: [0.024, 0.044], color: [0.80, 0.95, 1.0], maxAlpha: 0.72 },
  drip: { shape: SHAPE_DROPLET, spread: 0.06, speed: [0.0, 0.12], life: [0.45, 0.82], gravity: 5.8, drag: 0.1, size: [0.018, 0.030], color: [0.82, 0.96, 1.0], maxAlpha: 0.65 },
  mist: { shape: SHAPE_SOFT, spread: 1.8, speed: [0.45, 1.2], life: [0.34, 0.68], gravity: 0.4, drag: 1.8, size: [0.20, 0.38], color: [0.92, 0.98, 1.0], maxAlpha: 0.24 },
  mud: { shape: SHAPE_CHUNK, spread: 1.9, speed: [1.8, 3.6], life: [0.30, 0.54], gravity: 8.2, drag: 0.3, size: [0.028, 0.056], color: [0.14, 0.085, 0.045], maxAlpha: 0.90 },
  rust: { shape: SHAPE_CHUNK, spread: 1.9, speed: [1.8, 3.4], life: [0.30, 0.52], gravity: 7.8, drag: 0.3, size: [0.026, 0.054], color: [0.45, 0.14, 0.04], maxAlpha: 0.90 },
  foam: { shape: SHAPE_SOFT, spread: 1.35, speed: [0.55, 1.4], life: [0.44, 0.78], gravity: 1.2, drag: 1.3, size: [0.11, 0.22], color: [0.96, 0.99, 1.0], maxAlpha: 0.82 },
  sparkle: { shape: SHAPE_SPARKLE, spread: 1.4, speed: [0.7, 1.7], life: [0.55, 0.90], gravity: -0.30, drag: 1.6, size: [0.18, 0.34], color: [1.55, 1.35, 0.72], maxAlpha: 0.92 },
  dust: { shape: SHAPE_SOFT, spread: 2.5, speed: [0.45, 1.3], life: [0.65, 1.2], gravity: -0.15, drag: 2.4, size: [0.22, 0.44], color: [0.55, 0.46, 0.36], maxAlpha: 0.26 },
};

const MAX_PARTICLES = 700;
const TURNTABLE_RADIUS_SQ = 1.55 * 1.55;
const TURNTABLE_TOP = -0.02;
const BENCH_TOP = -0.18;

const rand = (a: number, b: number): number => a + Math.random() * (b - a);

export class ParticleSystem {
  public readonly points: THREE.Points;
  private slots: ParticleSlot[] = [];
  private positions = new Float32Array(MAX_PARTICLES * 3);
  private velocities = new Float32Array(MAX_PARTICLES * 3);
  private colors = new Float32Array(MAX_PARTICLES * 3);
  private sizes = new Float32Array(MAX_PARTICLES);
  private shapes = new Float32Array(MAX_PARTICLES);
  private alphas = new Float32Array(MAX_PARTICLES);
  private geometry: THREE.BufferGeometry;
  private cursor = 0;
  private activeCount = 0;

  constructor() {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.slots.push({
        active: false, age: 0, life: 1, px: 0, py: -999, pz: 0, vx: 0, vy: 0, vz: 0,
        gravity: 5, drag: 0, size: 0.08, r: 1, g: 1, b: 1, shape: 0, maxAlpha: 1,
      });
      this.positions[i * 3 + 1] = -999;
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('aVel', new THREE.BufferAttribute(this.velocities, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    this.geometry.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    this.geometry.setAttribute('aShape', new THREE.BufferAttribute(this.shapes, 1));
    this.geometry.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));
    for (const name of ['position', 'aVel', 'color', 'aSize', 'aShape', 'aAlpha']) {
      (this.geometry.getAttribute(name) as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    }

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexColors: true,
      uniforms: { uScale: { value: 420 } },
      vertexShader: /* glsl */ `
        attribute vec3 aVel;
        attribute float aSize;
        attribute float aShape;
        attribute float aAlpha;
        varying vec3 vColor;
        varying float vShape;
        varying float vAlpha;
        varying vec2 vDir;
        varying float vStretch;
        uniform float uScale;
        void main() {
          vColor = color;
          vShape = aShape;
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vec4 c0 = projectionMatrix * mv;
          vec4 c1 = projectionMatrix * (modelViewMatrix * vec4(position + aVel * 0.035, 1.0));
          float aspect = projectionMatrix[1][1] / projectionMatrix[0][0];
          vec2 d = (c1.xy / c1.w - c0.xy / c0.w) * vec2(aspect, 1.0);
          float len = length(d);
          vDir = len > 1e-5 ? d / len : vec2(0.0, 1.0);
          // Only droplets & chunks streak; soft puffs and sparkles stay round
          float canStretch = (aShape < 0.5 || abs(aShape - 2.0) < 0.5) ? 1.0 : 0.0;
          vStretch = 1.0 + clamp(len * 22.0, 0.0, 2.2) * canStretch;
          gl_PointSize = max(1.0, aSize * vStretch * (uScale / max(0.5, -mv.z)));
          gl_Position = c0;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vShape;
        varying float vAlpha;
        varying vec2 vDir;
        varying float vStretch;
        float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main() {
          vec2 c = (gl_PointCoord - 0.5) * 2.0;
          c.y = -c.y;
          vec2 local = vec2(dot(c, vDir), dot(c, vec2(-vDir.y, vDir.x)) * vStretch);
          float d = length(local);
          if (d > 1.0) discard;
          vec3 col = vColor;
          float a = 0.0;
          if (vShape < 0.5) {
            // Silky fluid water streak/teardrop (no dark dotty outlines!)
            float soft = smoothstep(1.0, 0.15, d);
            float core = smoothstep(0.65, 0.0, d);
            col = mix(vColor, vec3(1.15, 1.25, 1.32), core * 0.65);
            a = soft * (0.35 + core * 0.52);
          } else if (vShape < 1.5) {
            float ax = abs(c.x);
            float ay = abs(c.y);
            float cross = exp(-ay * 11.5) * exp(-ax * 2.4) + exp(-ax * 11.5) * exp(-ay * 2.4);
            a = clamp(cross + exp(-d * 5.2), 0.0, 1.0);
          } else if (vShape < 2.5) {
            // Crisp dark mud / rust flecks
            float ragged = 0.72 + h(floor(local * 3.0) + vColor.rg * 17.0) * 0.28;
            a = smoothstep(ragged, ragged - 0.14, d);
            col = vColor * (0.8 + smoothstep(0.2, -0.6, local.y - local.x) * 0.45);
          } else {
            a = smoothstep(1.0, 0.12, d) * (0.6 + 0.4 * smoothstep(0.9, 0.5, d));
          }
          a *= vAlpha;
          if (a < 0.01) discard;
          gl_FragColor = vec4(col, min(a, 0.95));
        }
      `,
    });

    this.points = new THREE.Points(this.geometry, mat);
    this.points.frustumCulled = false;
  }

  public spawnBurst(origin: THREE.Vector3, normal: THREE.Vector3, kind: ParticleKind, count: number): void {
    const k = KINDS[kind];
    for (let i = 0; i < count; i++) {
      const slot = this.slots[this.cursor];
      this.cursor = (this.cursor + 1) % MAX_PARTICLES;
      if (!slot.active) this.activeCount++;

      const speed = rand(k.speed[0], k.speed[1]);
      slot.active = true;
      slot.age = 0;
      slot.shape = k.shape;
      slot.life = rand(k.life[0], k.life[1]);
      slot.gravity = k.gravity;
      slot.drag = k.drag;
      slot.size = rand(k.size[0], k.size[1]);
      slot.maxAlpha = k.maxAlpha;
      const tint = 0.88 + Math.random() * 0.24;
      slot.r = k.color[0] * tint;
      slot.g = k.color[1] * tint;
      slot.b = k.color[2] * tint;

      slot.px = origin.x + (Math.random() - 0.5) * 0.08;
      slot.py = origin.y + (Math.random() - 0.5) * 0.08;
      slot.pz = origin.z + (Math.random() - 0.5) * 0.08;
      slot.vx = normal.x * speed + (Math.random() - 0.5) * k.spread;
      slot.vy = normal.y * speed + Math.random() * 1.15 * (kind === 'drip' ? 0 : 1);
      slot.vz = normal.z * speed + (Math.random() - 0.5) * k.spread;
    }
  }

  public spawnCelebrationRing(center: THREE.Vector3, radius: number, count = 52): void {
    const up = new THREE.Vector3(0, 1, 0);
    const p = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * radius;
      p.set(center.x + Math.cos(a) * r, center.y + (Math.random() - 0.5) * radius * 1.15, center.z + Math.sin(a) * r);
      this.spawnBurst(p, up, 'sparkle', 1);
    }
  }

  /** Low dusty puff ring, e.g. when a relic lands on the turntable. */
  public spawnDustRing(center: THREE.Vector3, radius: number, count = 26): void {
    const n = new THREE.Vector3();
    const p = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.2;
      n.set(Math.cos(a), 0.25, Math.sin(a)).normalize();
      p.set(center.x + Math.cos(a) * radius, center.y + 0.04, center.z + Math.sin(a) * radius);
      this.spawnBurst(p, n, 'dust', 1);
    }
  }

  public update(dt: number): void {
    if (this.activeCount === 0) return;
    let active = 0;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const s = this.slots[i];
      if (!s.active) continue;

      s.age += dt;
      if (s.age >= s.life) {
        s.active = false;
        this.positions[i * 3 + 1] = -999;
        this.sizes[i] = 0;
        this.alphas[i] = 0;
        continue;
      }
      active++;

      const damp = Math.max(0, 1 - s.drag * dt);
      s.vx *= damp;
      s.vz *= damp;
      s.vy = s.vy * damp - s.gravity * dt;
      s.px += s.vx * dt;
      s.py += s.vy * dt;
      s.pz += s.vz * dt;

      const floorY = s.px * s.px + s.pz * s.pz < TURNTABLE_RADIUS_SQ ? TURNTABLE_TOP : BENCH_TOP;
      if (s.py < floorY && s.gravity > 1.0) {
        s.py = floorY;
        s.vy *= -0.22;
        s.vx *= 0.55;
        s.vz *= 0.55;
      }

      const t = s.age / s.life;
      const o = i * 3;
      this.positions[o] = s.px;
      this.positions[o + 1] = s.py;
      this.positions[o + 2] = s.pz;
      this.velocities[o] = s.vx;
      this.velocities[o + 1] = s.vy;
      this.velocities[o + 2] = s.vz;
      this.colors[o] = s.r;
      this.colors[o + 1] = s.g;
      this.colors[o + 2] = s.b;
      this.shapes[i] = s.shape;

      if (s.shape === SHAPE_SPARKLE) {
        const tw = Math.sin(t * Math.PI);
        this.sizes[i] = s.size * tw;
        this.alphas[i] = tw;
      } else if (s.shape === SHAPE_SOFT) {
        this.sizes[i] = s.size * (0.6 + t * 0.8);
        this.alphas[i] = s.maxAlpha * Math.sin(Math.min(1, t * 1.4) * Math.PI * 0.5 + Math.PI * 0.5 * t);
      } else {
        this.sizes[i] = s.size * (0.55 + 0.45 * (1 - t));
        this.alphas[i] = Math.min(s.maxAlpha, (1 - t) * 1.6);
      }
    }
    this.activeCount = active;

    for (const name of ['position', 'aVel', 'color', 'aSize', 'aShape', 'aAlpha']) {
      (this.geometry.getAttribute(name) as THREE.BufferAttribute).needsUpdate = true;
    }
  }
}
