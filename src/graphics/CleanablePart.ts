import * as THREE from 'three';
import { SurfaceType, ToolId } from '../game/types';
import {
  DIRT_EMISSIVE_FRAGMENT,
  DIRT_FRAGMENT_COMMON,
  DIRT_MAP_FRAGMENT,
  DIRT_METALNESS_FRAGMENT,
  DIRT_NORMAL_FRAGMENT,
  DIRT_ROUGHNESS_FRAGMENT,
  DIRT_VERTEX_BEGIN,
  DIRT_VERTEX_COMMON,
} from './dirtShader';
import { getPBRTextures, MaterialStyle } from './ProceduralTextures';

export interface CleanablePartConfig {
  id: string;
  name: string;
  geometry: THREE.BufferGeometry;
  materialStyle: MaterialStyle;
  surfaceType: SurfaceType;
  metalness: number;
  roughness: number;
  mudIntensity: number;
  rustIntensity: number;
  rustType: 'rust' | 'moss' | 'verdigris' | 'tar';
  opacity?: number;
  transparent?: boolean;
  bumpScale?: number;
  seedOffset?: number;
}

interface CustomUniforms {
  uDirtMask: { value: THREE.DataTexture };
  uWetMask: { value: THREE.DataTexture };
  uRustGloss: { value: number };
  uPorosity: { value: number };
  uMudColor: { value: THREE.Color };
  uMudDark: { value: THREE.Color };
  uRustColor: { value: THREE.Color };
  uRadarPulse: { value: number };
  uCleanSweep: { value: number };
  uTime: { value: number };
}

const GRID_RES = 256; // Ultra-crisp 256x256 non-premultiplied RGBA DataTexture!
const WET_RES = 64; // Low-res wetness film (sheen, beads, drips) that dries over time
const WET_DRY_RATE = 0.2; // full wet -> dry in ~5s

const RUST_HEX: Record<'rust' | 'moss' | 'verdigris' | 'tar', number> = {
  rust: 0x9c3610,
  moss: 0x3a6a1f,
  verdigris: 0x2a8a73,
  tar: 0x141216,
};

const POROUS_SURFACES: ReadonlySet<SurfaceType> = new Set(['wood', 'stone', 'ceramic', 'rubber']);

function valueNoise2D(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;

  const hash = (ix: number, iy: number) => {
    const n = Math.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453;
    return n - Math.floor(n);
  };

  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);

  const a = hash(xi, yi);
  const b = hash(xi + 1, yi);
  const c = hash(xi, yi + 1);
  const d = hash(xi + 1, yi + 1);

  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm2D(x: number, y: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 3; i++) {
    sum += valueNoise2D(x * freq, y * freq, seed + i * 19.3) * amp;
    freq *= 2.15;
    amp *= 0.5;
  }
  return sum;
}

export class CleanablePart {
  public readonly id: string;
  public readonly name: string;
  public readonly surfaceType: SurfaceType;
  public readonly mesh: THREE.Mesh;
  public readonly material: THREE.MeshPhysicalMaterial;

  // Per-cell channels in [0..1] + real 3D surface-area weights per texel!
  private mud: Float32Array;
  private rust: Float32Array;
  private foam: Float32Array;
  private polish: Float32Array;
  private areaWeight: Float32Array;
  private initialDirtSum = 0;
  private currentDirtSum = 0;
  private totalAreaWeight = 0;
  private polishSum = 0;
  private dirtyVisual = false;
  private hasActiveFoam = false;

  public cleaned = false;
  public cleanProgress = 0;
  public polishProgress = 0;
  private cleanSweepTimer = 0; // 0 -> 1 sweep animation when snapped clean
  private popScaleTimer = 0;

  private maskBytes: Uint8Array;
  private maskTexture: THREE.DataTexture;
  private wet = new Float32Array(WET_RES * WET_RES);
  private wetBytes = new Uint8Array(WET_RES * WET_RES);
  private wetTexture: THREE.DataTexture;
  private anyWet = false;
  private wetSyncAccum = 0;
  private uniforms: CustomUniforms;
  private uvScaleFactor = 1.0;

  constructor(config: CleanablePartConfig) {
    this.id = config.id;
    this.name = config.name;
    this.surfaceType = config.surfaceType;

    const total = GRID_RES * GRID_RES;
    this.mud = new Float32Array(total);
    this.rust = new Float32Array(total);
    this.foam = new Float32Array(total);
    this.polish = new Float32Array(total);
    this.areaWeight = new Float32Array(total);
    this.maskBytes = new Uint8Array(total * 4);

    // Compute real 3D surface-area weight per UV texel so large visible faces dominate %
    // and unused UV atlas padding / tiny rivets never falsely drag progress down!
    this.computeAreaWeights(config.geometry);

    // Normalize UV brush radius by physical mesh span
    config.geometry.computeBoundingBox();
    const bb = config.geometry.boundingBox!;
    const dims = new THREE.Vector3();
    bb.getSize(dims);
    const approxSpan = Math.max(
      0.45,
      Math.cbrt(Math.max(0.08, dims.x * dims.y + dims.y * dims.z + dims.x * dims.z))
    );
    this.uvScaleFactor = Math.min(1.75, Math.max(0.75, 1.25 / approxSpan));

    // Seed organic multi-scale mud clumps & crusty rust pockets
    const seed = (config.seedOffset ?? 1) * 37.3 + config.id.length * 11.7;
    let initSum = 0;
    for (let y = 0; y < GRID_RES; y++) {
      for (let x = 0; x < GRID_RES; x++) {
        const idx = y * GRID_RES + x;
        const nx = (x / GRID_RES) * 7.0;
        const ny = (y / GRID_RES) * 7.0;
        const n1 = fbm2D(nx, ny, seed);
        const n2 = fbm2D(nx * 1.7 + 9.2, ny * 1.7 + 3.7, seed + 51);

        // Full-coverage grime: thin stained film everywhere, thick crusty clumps on top
        const thickness = Math.min(1, Math.max(0.42, 0.42 + (n1 - 0.32) * 1.8));
        const mVal = config.mudIntensity > 0.01 ? Math.min(1, config.mudIntensity * thickness) : 0;

        let rVal = 0;
        if (config.rustIntensity > 0.01) {
          const rRaw = config.rustIntensity * Math.min(1, Math.max(0, (n2 - 0.20) * 1.95));
          rVal = rRaw > 0.12 ? Math.min(1, rRaw) : 0;
        }

        this.mud[idx] = mVal;
        this.rust[idx] = rVal;
        initSum += (mVal + rVal * 1.35) * this.areaWeight[idx];
      }
    }

    if (initSum < 0.001) {
      initSum = 0;
      for (let i = 0; i < total; i++) {
        this.mud[i] = Math.max(this.mud[i], 0.8);
        initSum += this.mud[i] * this.areaWeight[i];
      }
    }

    this.initialDirtSum = Math.max(0.001, initSum);
    this.currentDirtSum = this.initialDirtSum;

    this.maskTexture = new THREE.DataTexture(
      this.maskBytes,
      GRID_RES,
      GRID_RES,
      THREE.RGBAFormat,
      THREE.UnsignedByteType
    );
    this.maskTexture.minFilter = THREE.LinearFilter;
    this.maskTexture.magFilter = THREE.LinearFilter;
    this.maskTexture.wrapS = THREE.ClampToEdgeWrapping;
    this.maskTexture.wrapT = THREE.ClampToEdgeWrapping;
    this.maskTexture.flipY = false;
    this.maskTexture.premultiplyAlpha = false;
    this.maskTexture.generateMipmaps = false;

    this.wetTexture = new THREE.DataTexture(
      this.wetBytes,
      WET_RES,
      WET_RES,
      THREE.RedFormat,
      THREE.UnsignedByteType
    );
    this.wetTexture.minFilter = THREE.LinearFilter;
    this.wetTexture.magFilter = THREE.LinearFilter;
    this.wetTexture.generateMipmaps = false;
    this.wetTexture.unpackAlignment = 1;
    this.wetTexture.needsUpdate = true;

    this.uniforms = {
      uDirtMask: { value: this.maskTexture },
      uWetMask: { value: this.wetTexture },
      uRustGloss: { value: config.rustType === 'tar' ? 1 : 0 },
      uPorosity: { value: POROUS_SURFACES.has(config.surfaceType) ? 1 : 0 },
      uMudColor: { value: new THREE.Color(0x5f5546) },
      uMudDark: { value: new THREE.Color(0x211810) },
      uRustColor: { value: new THREE.Color(RUST_HEX[config.rustType]) },
      uRadarPulse: { value: 0 },
      uCleanSweep: { value: 0 },
      uTime: { value: 0 },
    };

    const pbr = getPBRTextures(config.materialStyle);
    this.material = new THREE.MeshPhysicalMaterial({
      map: pbr.map,
      bumpMap: pbr.bumpMap,
      bumpScale: config.bumpScale ?? 0.018,
      roughnessMap: pbr.roughnessMap,
      metalness: config.metalness,
      roughness: config.roughness,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      transparent: config.transparent ?? false,
      opacity: config.opacity ?? 1.0,
      envMapIntensity: 1.85, // rich studio reflections on clean metal & glazed ceramic
    });

    this.material.customProgramCacheKey = () => 'grime_gleam_clearcoat_v5';

    this.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', DIRT_VERTEX_COMMON)
        .replace('#include <begin_vertex>', DIRT_VERTEX_BEGIN);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', DIRT_FRAGMENT_COMMON)
        .replace('#include <map_fragment>', DIRT_MAP_FRAGMENT)
        .replace('#include <roughnessmap_fragment>', DIRT_ROUGHNESS_FRAGMENT)
        .replace('#include <metalnessmap_fragment>', DIRT_METALNESS_FRAGMENT)
        .replace('#include <normal_fragment_maps>', DIRT_NORMAL_FRAGMENT)
        .replace(
          '#include <lights_physical_fragment>',
          `#include <lights_physical_fragment>
          #ifdef USE_CLEARCOAT
            material.clearcoat = clamp((1.0 - ggDirtTotal * 0.92) * (0.28 + ggSheen * 0.72 + ggPolish * 0.55) * (1.0 - ggFoam * 0.85), 0.0, 1.0);
            material.clearcoatRoughness = mix(0.24, 0.04, clamp(ggSheen * 0.9 + ggPolish * 0.6, 0.0, 1.0));
          #endif`
        )
        .replace('#include <emissivemap_fragment>', DIRT_EMISSIVE_FRAGMENT);
    };

    this.mesh = new THREE.Mesh(config.geometry, this.material);
    this.mesh.name = config.id;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.userData.cleanablePart = this;

    this.syncTexture();
  }

  public applyTool(
    uv: THREE.Vector2,
    tool: ToolId,
    dt: number,
    radiusMult: number,
    powerMult: number,
    foamMult: number,
    surgeActive: boolean
  ): { dirtRemoved: number; rustHit: boolean; justCleaned: boolean; polishedAmt: number } {
    const cx = uv.x * GRID_RES;
    const cy = uv.y * GRID_RES;

    const surgeMult = surgeActive ? 1.9 : 1.0;
    let baseRadius = 46.0;
    if (tool === 'foam') baseRadius = 54.0;
    else if (tool === 'turbo') baseRadius = 40.0;
    else if (tool === 'polish') baseRadius = 50.0;

    const r = baseRadius * radiusMult * this.uvScaleFactor * (surgeActive ? 1.2 : 1.0);
    const rSq = r * r;

    const minX = Math.max(0, Math.floor(cx - r));
    const maxX = Math.min(GRID_RES - 1, Math.ceil(cx + r));
    const minY = Math.max(0, Math.floor(cy - r));
    const maxY = Math.min(GRID_RES - 1, Math.ceil(cy + r));

    let dirtRemoved = 0;
    let rustHit = false;
    let polishedAmt = 0;
    const bytes = this.maskBytes;

    for (let y = minY; y <= maxY; y++) {
      const dy = y - cy;
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        const d2 = dx * dx + dy * dy;
        if (d2 > rSq) continue;

        const falloff = 1 - Math.sqrt(d2) / r;
        const strength = falloff * falloff * dt * surgeMult;
        const idx = y * GRID_RES + x;
        const w = this.areaWeight[idx];

        const prevMud = this.mud[idx];
        const prevRust = this.rust[idx];
        const prevFoam = this.foam[idx];

        if (tool === 'water') {
          const mudCut = strength * 30.0 * powerMult;
          const newMud = Math.max(0, prevMud - mudCut);

          // Foam gives a huge 4x rust-melt bonus, while Water alone can still finish light rust without soft-locking!
          const rustFactor = prevFoam > 0.12 ? 18.0 * foamMult : 4.8;
          const rustCut = strength * rustFactor * powerMult;
          const newRust = Math.max(0, prevRust - rustCut);
          const newFoam = Math.max(0, prevFoam - strength * 9.0 * powerMult);

          if (prevRust > 0.15 && prevFoam <= 0.12) rustHit = true;

          const deltaM = prevMud - newMud;
          const deltaR = prevRust - newRust;
          if (deltaM > 0 || deltaR > 0 || prevFoam !== newFoam) {
            this.mud[idx] = newMud;
            this.rust[idx] = newRust;
            this.foam[idx] = newFoam;
            const o = idx * 4;
            bytes[o] = (newMud * 255) | 0;
            bytes[o + 1] = (newRust * 255) | 0;
            bytes[o + 2] = (newFoam * 255) | 0;
            const dSum = (deltaM + deltaR * 1.35) * w;
            this.currentDirtSum = Math.max(0, this.currentDirtSum - dSum);
            dirtRemoved += deltaM + deltaR * 1.35;
            this.dirtyVisual = true;
          }
        } else if (tool === 'foam') {
          const newFoam = Math.min(1, prevFoam + strength * 9.5 * foamMult);
          const rustDissolve = strength * 3.4 * foamMult;
          const mudSoften = strength * 2.6 * foamMult;
          const newRust = Math.max(0, prevRust - rustDissolve);
          const newMud = Math.max(0, prevMud - mudSoften);
          if (newFoam > 0.01) this.hasActiveFoam = true;

          const deltaM = prevMud - newMud;
          const deltaR = prevRust - newRust;
          if (deltaM > 0 || deltaR > 0 || newFoam !== prevFoam) {
            this.mud[idx] = newMud;
            this.rust[idx] = newRust;
            this.foam[idx] = newFoam;
            const o = idx * 4;
            bytes[o] = (newMud * 255) | 0;
            bytes[o + 1] = (newRust * 255) | 0;
            bytes[o + 2] = (newFoam * 255) | 0;
            const dSum = (deltaM + deltaR * 1.35) * w;
            this.currentDirtSum = Math.max(0, this.currentDirtSum - dSum);
            dirtRemoved += deltaM + deltaR * 1.35;
            this.dirtyVisual = true;
          }
        } else if (tool === 'turbo') {
          const mudCut = strength * 32.0 * powerMult;
          const rustCut = strength * 19.0 * powerMult * (prevFoam > 0.1 ? 1.5 : 1.0);
          const newMud = Math.max(0, prevMud - mudCut);
          const newRust = Math.max(0, prevRust - rustCut);
          const newFoam = Math.max(0, prevFoam - strength * 9.5);

          const deltaM = prevMud - newMud;
          const deltaR = prevRust - newRust;
          if (deltaM > 0 || deltaR > 0 || prevFoam !== newFoam) {
            this.mud[idx] = newMud;
            this.rust[idx] = newRust;
            this.foam[idx] = newFoam;
            const o = idx * 4;
            bytes[o] = (newMud * 255) | 0;
            bytes[o + 1] = (newRust * 255) | 0;
            bytes[o + 2] = (newFoam * 255) | 0;
            const dSum = (deltaM + deltaR * 1.35) * w;
            this.currentDirtSum = Math.max(0, this.currentDirtSum - dSum);
            dirtRemoved += deltaM + deltaR * 1.35;
            this.dirtyVisual = true;
          }
        } else if (tool === 'polish') {
          if (prevMud < 0.25 && prevRust < 0.25) {
            const newMud = Math.max(0, prevMud - strength * 4.5);
            const newRust = Math.max(0, prevRust - strength * 3.5);
            const dRaw = (prevMud - newMud) + (prevRust - newRust) * 1.35;
            if (dRaw > 0) {
              this.mud[idx] = newMud;
              this.rust[idx] = newRust;
              const o = idx * 4;
              bytes[o] = (newMud * 255) | 0;
              bytes[o + 1] = (newRust * 255) | 0;
              this.currentDirtSum = Math.max(0, this.currentDirtSum - dRaw * w);
              dirtRemoved += dRaw;
            }
            const prevP = this.polish[idx];
            const newP = Math.min(1, prevP + strength * 7.2);
            if (newP > prevP) {
              this.polish[idx] = newP;
              bytes[idx * 4 + 3] = (newP * 255) | 0;
              this.polishSum += (newP - prevP) * w;
              polishedAmt += newP - prevP;
              this.dirtyVisual = true;
            }
          }
        }
      }
    }

    this.applyWetness(uv, r / GRID_RES, tool, dt);

    let justCleaned = false;
    if (!this.cleaned) {
      this.cleanProgress = Math.min(1, 1 - this.currentDirtSum / this.initialDirtSum);
      // Generous 85% reachable-surface auto-snap eliminates hidden crevice frustration completely!
      if (this.cleanProgress >= 0.85) {
        this.snapClean();
        justCleaned = true;
      }
    }

    this.polishProgress = Math.min(1, this.polishSum / Math.max(0.001, this.totalAreaWeight * 0.45));
    return { dirtRemoved, rustHit, justCleaned, polishedAmt };
  }

  /** Water & foam soak the surface (glossy sheen, beads, drips); the buffer pad dries it. */
  private applyWetness(uv: THREE.Vector2, radiusUv: number, tool: ToolId, dt: number): void {
    const cx = uv.x * WET_RES;
    const cy = uv.y * WET_RES;
    const r = Math.max(1.5, radiusUv * WET_RES * 1.35);
    const minX = Math.max(0, Math.floor(cx - r));
    const maxX = Math.min(WET_RES - 1, Math.ceil(cx + r));
    const minY = Math.max(0, Math.floor(cy - r));
    const maxY = Math.min(WET_RES - 1, Math.ceil(cy + r));
    const soak = tool === 'polish' ? -dt * 2.5 : dt * 9;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const d = Math.sqrt(dx * dx + dy * dy) / r;
        if (d > 1) continue;
        const i = y * WET_RES + x;
        this.wet[i] = Math.min(1, Math.max(0, this.wet[i] + soak * (1 - d * d)));
      }
    }
    this.anyWet = true;
  }

  private updateWetness(dt: number): void {
    if (!this.anyWet) return;
    this.wetSyncAccum += dt;
    if (this.wetSyncAccum < 0.05) return; // 20Hz smooth drying saves 3x texture upload on mobile
    const stepDt = this.wetSyncAccum;
    this.wetSyncAccum = 0;
    let still = false;
    const decay = stepDt * WET_DRY_RATE;
    for (let i = 0; i < this.wet.length; i++) {
      const w = this.wet[i];
      if (w <= 0) {
        this.wetBytes[i] = 0;
        continue;
      }
      const nw = Math.max(0, w - decay);
      this.wet[i] = nw;
      this.wetBytes[i] = (nw * 255) | 0;
      if (nw > 0) still = true;
    }
    this.anyWet = still;
    this.wetTexture.needsUpdate = true;
  }

  public snapClean(): void {
    this.cleaned = true;
    this.cleanProgress = 1;
    this.currentDirtSum = 0;
    this.mud.fill(0);
    this.rust.fill(0);
    this.foam.fill(0);
    this.hasActiveFoam = false;
    this.cleanSweepTimer = 1.0;
    this.popScaleTimer = 1.0;
    this.dirtyVisual = true;
    this.syncTexture();
  }

  public update(dt: number, elapsed: number, radarPulse: number): void {
    this.updateWetness(dt);
    // Only scan foam cells when foam actually exists on this part (0ms idle cost!)
    if (this.hasActiveFoam) {
      let anyLeft = false;
      const total = GRID_RES * GRID_RES;
      const bytes = this.maskBytes;
      for (let i = 0; i < total; i++) {
        const f = this.foam[i];
        if (f > 0.005) {
          if (this.rust[i] > 0.01) {
            const dissolve = Math.min(this.rust[i], f * dt * 0.16);
            this.rust[i] -= dissolve;
            this.currentDirtSum = Math.max(0, this.currentDirtSum - dissolve * 1.35 * this.areaWeight[i]);
          }
          const nf = Math.max(0, f - dt * 0.05);
          this.foam[i] = nf;
          const o = i * 4;
          bytes[o + 1] = (this.rust[i] * 255) | 0;
          bytes[o + 2] = (nf * 255) | 0;
          if (nf > 0.005) anyLeft = true;
          this.dirtyVisual = true;
        }
      }
      this.hasActiveFoam = anyLeft;
      if (!this.cleaned) {
        this.cleanProgress = Math.min(1, 1 - this.currentDirtSum / this.initialDirtSum);
        if (this.cleanProgress >= 0.85) {
          this.snapClean();
        }
      }
    }

    if (this.cleanSweepTimer > 0) {
      this.cleanSweepTimer = Math.max(0, this.cleanSweepTimer - dt * 1.35);
    }

    // Subtle juicy elastic scale pop when a part snaps spotless!
    if (this.popScaleTimer > 0) {
      this.popScaleTimer = Math.max(0, this.popScaleTimer - dt * 3.0);
      const bump = 1 + Math.sin(this.popScaleTimer * Math.PI) * 0.045;
      this.mesh.scale.setScalar(bump);
    } else if (this.mesh.scale.x !== 1) {
      this.mesh.scale.setScalar(1);
    }

    this.uniforms.uRadarPulse.value = this.cleaned ? 0 : radarPulse;
    this.uniforms.uCleanSweep.value = this.cleanSweepTimer;
    this.uniforms.uTime.value = elapsed;

    if (this.dirtyVisual) {
      this.maskTexture.needsUpdate = true;
      this.dirtyVisual = false;
    }
  }

  private syncTexture(): void {
    const bytes = this.maskBytes;
    const total = GRID_RES * GRID_RES;
    for (let i = 0; i < total; i++) {
      const o = i * 4;
      bytes[o] = Math.min(255, Math.round(this.mud[i] * 255));
      bytes[o + 1] = Math.min(255, Math.round(this.rust[i] * 255));
      bytes[o + 2] = Math.min(255, Math.round(this.foam[i] * 255));
      bytes[o + 3] = Math.min(255, Math.round(this.polish[i] * 255));
    }
    this.maskTexture.needsUpdate = true;
  }

  /**
   * Distributes each mesh triangle's real 3D world surface area across its UV bounding box
   * in the dirt grid. Unused UV padding gets weight 0, tiny rivets get tiny weight, and big
   * visible surfaces reflect exact visual progress!
   */
  private computeAreaWeights(geom: THREE.BufferGeometry): void {
    const pos = geom.getAttribute('position');
    const uv = geom.getAttribute('uv');
    if (!pos || !uv) {
      this.areaWeight.fill(1);
      this.totalAreaWeight = this.areaWeight.length;
      return;
    }

    const index = geom.getIndex();
    const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();

    let totalW = 0;
    for (let t = 0; t < triCount; t++) {
      const i0 = index ? index.getX(t * 3) : t * 3;
      const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;

      a.fromBufferAttribute(pos, i0);
      b.fromBufferAttribute(pos, i1);
      c.fromBufferAttribute(pos, i2);
      e1.subVectors(b, a);
      e2.subVectors(c, a);
      const crossVec = e1.cross(e2);
      const area = crossVec.length() * 0.5;
      if (area < 1e-7) continue;

      // Exclude unreachable downward undersides (e.g. bottom of kettle, trivet feet, carriage bottom resting on table!)
      const ny = crossVec.y / (area * 2);
      const cy = (a.y + b.y + c.y) / 3;
      if (ny < -0.52 || (cy < 0.08 && ny < -0.15)) continue;

      const u0 = uv.getX(i0), v0 = uv.getY(i0);
      const u1 = uv.getX(i1), v1 = uv.getY(i1);
      const u2 = uv.getX(i2), v2 = uv.getY(i2);

      const minX = Math.max(0, Math.min(GRID_RES - 1, Math.floor(Math.min(u0, u1, u2) * GRID_RES)));
      const maxX = Math.max(0, Math.min(GRID_RES - 1, Math.floor(Math.max(u0, u1, u2) * GRID_RES)));
      const minY = Math.max(0, Math.min(GRID_RES - 1, Math.floor(Math.min(v0, v1, v2) * GRID_RES)));
      const maxY = Math.max(0, Math.min(GRID_RES - 1, Math.floor(Math.max(v0, v1, v2) * GRID_RES)));

      const cellCount = (maxX - minX + 1) * (maxY - minY + 1);
      const perCell = area / cellCount;
      for (let y = minY; y <= maxY; y++) {
        const row = y * GRID_RES;
        for (let x = minX; x <= maxX; x++) {
          this.areaWeight[row + x] += perCell;
        }
      }
      totalW += area;
    }

    if (totalW < 1e-5) {
      this.areaWeight.fill(1);
      totalW = this.areaWeight.length;
    }
    this.totalAreaWeight = totalW;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.maskTexture.dispose();
    this.wetTexture.dispose();
  }
}
