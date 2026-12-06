import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  createDustMotes,
  createLightPatchMaterial,
  createSunbeamMaterial,
  createWindowViewMaterial,
} from './ambientShaders';
import { getPBRTextures, MaterialStyle } from './ProceduralTextures';
import { createWaterSurface, WaterSurface } from './WaterSurface';

type V3 = [number, number, number];

/** Collects static geometry per material and merges it into one mesh each. */
class StaticBatch {
  private buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();

  public add(geo: THREE.BufferGeometry, mat: THREE.Material, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scl: V3 = [1, 1, 1]): void {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(...pos),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
      new THREE.Vector3(...scl)
    );
    const g = (geo.index ? geo.toNonIndexed() : geo).applyMatrix4(m);
    if (g !== geo) geo.dispose();
    const list = this.buckets.get(mat) ?? [];
    list.push(g);
    this.buckets.set(mat, list);
  }

  public flush(parent: THREE.Object3D, castShadow: boolean): void {
    for (const [mat, geos] of this.buckets) {
      const merged = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      parent.add(mesh);
    }
    this.buckets.clear();
  }
}

function pbrMaterial(style: MaterialStyle, bumpScale: number, roughness: number, metalness: number): THREE.MeshStandardMaterial {
  const t = getPBRTextures(style);
  return new THREE.MeshStandardMaterial({
    map: t.map,
    bumpMap: t.bumpMap,
    bumpScale,
    roughnessMap: t.roughnessMap,
    roughness,
    metalness,
  });
}

function pegboardTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#8a6a48';
  ctx.fillRect(0, 0, 32, 32);
  ctx.fillStyle = '#2b1d10';
  ctx.beginPath();
  ctx.arc(16, 16, 4.5, 0, Math.PI * 2);
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 12);
  tex.anisotropy = 4;
  return tex;
}

/** Wind sway in the vertex shader for foliage (stronger towards leaf tips). */
function addWindSway(mat: THREE.MeshStandardMaterial, uTime: { value: number }): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float swayH = max(0.0, position.y);
        transformed.x += sin(uTime * 1.7 + position.z * 6.0) * 0.035 * swayH * swayH * 4.0;
        transformed.z += sin(uTime * 1.3 + position.x * 5.0) * 0.025 * swayH * swayH * 4.0;`
      );
  };
}

export class WorkshopDecor {
  public readonly windowGlowMat: THREE.ShaderMaterial;
  public readonly sunbeams: THREE.Mesh[] = [];
  public readonly lightPatches: THREE.Mesh[] = [];
  public readonly lampPivot = new THREE.Group();
  public readonly lampBulbMat: THREE.MeshStandardMaterial;

  private readonly beamMats: THREE.ShaderMaterial[] = [];
  private readonly patchMat: THREE.ShaderMaterial;
  private readonly dust: THREE.Points;
  private readonly bucketWater: WaterSurface;
  private readonly windTime = { value: 0 };

  constructor(scene: THREE.Scene) {
    const near = new StaticBatch();
    const far = new StaticBatch();

    const plaster = pbrMaterial('courtyardPlaster', 0.03, 0.95, 0.02);
    const stone = pbrMaterial('stoneTile', 0.035, 0.9, 0.04);
    const wood = pbrMaterial('oakWood', 0.026, 0.7, 0.04);
    const iron = pbrMaterial('darkIron', 0.02, 0.55, 0.8);
    const copper = pbrMaterial('copper', 0.01, 0.32, 0.9);
    const brass = pbrMaterial('brass', 0.012, 0.3, 0.9);
    const steel = pbrMaterial('chrome', 0.01, 0.42, 0.85);
    const redPaint = new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.45, metalness: 0.2 });
    const rubber = new THREE.MeshStandardMaterial({ color: '#1f5130', roughness: 0.7, metalness: 0.05 });
    const terracotta = new THREE.MeshStandardMaterial({ color: '#b8653d', roughness: 0.92, metalness: 0 });
    const paper = new THREE.MeshStandardMaterial({ color: '#efe3c6', roughness: 0.95, metalness: 0 });
    const bristle = new THREE.MeshStandardMaterial({ color: '#d4a85a', roughness: 0.95, metalness: 0 });

    // ---- Floor, back wall, wainscot, rail
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), stone);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -2.05;
    floor.receiveShadow = true;
    scene.add(floor);

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(18, 9, 0.4), plaster);
    backWall.position.set(0, 2.0, -4.4);
    backWall.receiveShadow = true;
    scene.add(backWall);

    far.add(new THREE.BoxGeometry(16, 1.3, 0.12), wood, [0, -1.2, -4.16]);
    far.add(new THREE.BoxGeometry(16, 0.16, 0.22), wood, [0, -0.5, -4.12]);
    far.add(new THREE.BoxGeometry(16, 0.1, 0.16), wood, [0, -1.84, -4.1]); // skirting
    // Vertical wainscot battens
    for (let x = -7.5; x <= 7.5; x += 0.75) far.add(new THREE.BoxGeometry(0.05, 1.22, 0.03), wood, [x, -1.2, -4.09]);

    // ---- Arched window with animated outdoor view
    const winPos = new THREE.Vector3(2.35, 1.65, -4.12);
    this.windowGlowMat = createWindowViewMaterial(winPos);
    const paneRect = new THREE.Mesh(new THREE.PlaneGeometry(1.65, 1.85), this.windowGlowMat);
    paneRect.position.set(winPos.x, winPos.y - 0.15, winPos.z);
    const paneArch = new THREE.Mesh(new THREE.CircleGeometry(0.825, 32, 0, Math.PI), this.windowGlowMat);
    paneArch.position.set(winPos.x, winPos.y + 0.775, winPos.z);
    scene.add(paneRect, paneArch);

    const w = (x: number, y: number, z: number): V3 => [winPos.x + x, winPos.y + y, winPos.z + z];
    far.add(new THREE.BoxGeometry(0.14, 1.95, 0.18), wood, w(-0.84, -0.15, 0.04));
    far.add(new THREE.BoxGeometry(0.14, 1.95, 0.18), wood, w(0.84, -0.15, 0.04));
    far.add(new THREE.BoxGeometry(2.1, 0.12, 0.34), wood, w(0, -1.12, 0.1));
    far.add(new THREE.BoxGeometry(1.9, 0.06, 0.2), wood, w(0, -1.2, 0.06));
    far.add(new THREE.TorusGeometry(0.84, 0.08, 10, 32, Math.PI), wood, w(0, 0.78, 0.04));
    far.add(new THREE.BoxGeometry(0.06, 2.65, 0.1), wood, w(0, 0.24, 0.05));
    far.add(new THREE.BoxGeometry(1.65, 0.06, 0.1), wood, w(0, 0.76, 0.05));
    far.add(new THREE.BoxGeometry(1.65, 0.06, 0.1), wood, w(0, -0.16, 0.05));
    // Iron casement latch & hinges
    far.add(new THREE.BoxGeometry(0.05, 0.14, 0.05), iron, w(0.07, 0.3, 0.12));
    for (const hy of [-0.85, 0.5]) far.add(new THREE.BoxGeometry(0.1, 0.05, 0.05), iron, w(-0.8, hy, 0.13));

    // Potted plant on the sill (wind-swayed leaves)
    const pot = new THREE.LatheGeometry(
      [[0.001, 0], [0.13, 0], [0.15, 0.04], [0.17, 0.24], [0.19, 0.26], [0.19, 0.3], [0.16, 0.3]].map(([r, y]) => new THREE.Vector2(r, y)),
      20
    );
    far.add(pot, terracotta, w(-0.48, -1.06, 0.12));
    const leafMat = new THREE.MeshStandardMaterial({ color: '#3f7a2a', roughness: 0.6, metalness: 0, side: THREE.DoubleSide, emissive: '#0d2006', emissiveIntensity: 0.4 });
    addWindSway(leafMat, this.windTime);
    const leafGeos: THREE.BufferGeometry[] = [];
    const leafShape = new THREE.Shape();
    leafShape.moveTo(0, 0);
    leafShape.quadraticCurveTo(0.06, 0.12, 0, 0.32);
    leafShape.quadraticCurveTo(-0.06, 0.12, 0, 0);
    for (let i = 0; i < 11; i++) {
      const g = new THREE.ShapeGeometry(leafShape, 4);
      const a = (i / 11) * Math.PI * 2;
      const tilt = 0.25 + (i % 3) * 0.2;
      g.applyMatrix4(new THREE.Matrix4().makeRotationX(-tilt));
      g.applyMatrix4(new THREE.Matrix4().makeRotationY(a));
      g.scale(1, 0.8 + (i % 4) * 0.12, 1);
      leafGeos.push(g);
    }
    const leaves = new THREE.Mesh(mergeGeometries(leafGeos, false)!, leafMat);
    leaves.position.set(...w(-0.48, -0.78, 0.12));
    leaves.castShadow = true;
    scene.add(leaves);

    // ---- Sunbeams + projected window light patches
    for (let i = 0; i < 3; i++) {
      const mat = createSunbeamMaterial();
      mat.uniforms.uSeed.value = i * 3.7;
      mat.uniforms.uOpacity.value = i === 1 ? 0.15 : 0.09;
      const beam = new THREE.Mesh(new THREE.PlaneGeometry(i === 1 ? 2.3 : 1.3, 6.4), mat);
      beam.position.set(1.25 + i * 0.45, 1.35, -1.85 + i * 0.4);
      beam.rotation.set(0.22, -0.32, 0.46);
      scene.add(beam);
      this.sunbeams.push(beam);
      this.beamMats.push(mat);
    }
    this.patchMat = createLightPatchMaterial();
    const patchFloor = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 2.6), this.patchMat);
    patchFloor.rotation.set(-Math.PI / 2, 0, 0.5);
    patchFloor.position.set(0.9, -2.04, -1.1);
    const patchBench = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.7), this.patchMat);
    patchBench.rotation.set(-Math.PI / 2, 0, 0.45);
    patchBench.position.set(-1.9, -0.175, 0.6);
    scene.add(patchFloor, patchBench);
    this.lightPatches.push(patchFloor, patchBench);

    // ---- Shelf with labelled bottles & brass oil can
    near.add(new THREE.BoxGeometry(2.65, 0.12, 0.5), wood, [-2.45, 1.55, -3.92]);
    for (const bx of [-3.35, -1.55]) {
      far.add(new THREE.BoxGeometry(0.09, 0.34, 0.06), iron, [bx, 1.32, -4.16]);
      far.add(new THREE.BoxGeometry(0.09, 0.06, 0.42), iron, [bx, 1.46, -3.98]);
      far.add(new THREE.CylinderGeometry(0.014, 0.014, 0.44, 6), iron, [bx, 1.3, -3.98], [0.68, 0, 0]);
    }
    // Rich translucent artisan apothecary bottles (amber, deep emerald, cobalt, frosted glass) with corks!
    const corkMat = new THREE.MeshStandardMaterial({ color: '#8f653b', roughness: 0.92, metalness: 0 });
    const bottleSpecs = [
      { x: -3.28, r: 0.145, h: 0.44, color: '#135d78', opacity: 0.88 },
      { x: -2.84, r: 0.125, h: 0.52, color: '#1b5e36', opacity: 0.86 },
      { x: -1.96, r: 0.135, h: 0.46, color: '#7c3f18', opacity: 0.88 },
      { x: -1.56, r: 0.14, h: 0.34, color: '#b8c4cf', opacity: 0.92 },
    ];
    for (const p of bottleSpecs) {
      const glass = new THREE.MeshPhysicalMaterial({
        color: p.color,
        roughness: 0.10,
        metalness: 0.04,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        transparent: true,
        opacity: p.opacity,
        envMapIntensity: 2.1,
      });
      const profile: Array<[number, number]> = [
        [0.002, 0],
        [p.r * 0.95, 0],
        [p.r, p.h * 0.06],
        [p.r * 0.98, p.h * 0.62],
        [p.r * 0.84, p.h * 0.76],
        [p.r * 0.42, p.h * 0.86],
        [p.r * 0.40, p.h * 1.02],
        [p.r * 0.48, p.h * 1.06],
        [p.r * 0.44, p.h * 1.12],
      ];
      const lathe = new THREE.LatheGeometry(profile.map(([rr, yy]) => new THREE.Vector2(rr, yy)), 24);
      near.add(lathe, glass, [p.x, 1.61, -3.9]);
      near.add(new THREE.CylinderGeometry(p.r * 1.005, p.r * 1.005, p.h * 0.34, 24), paper, [p.x, 1.61 + p.h * 0.36, -3.9]);
      near.add(new THREE.CylinderGeometry(p.r * 0.33, p.r * 0.30, 0.075, 14), corkMat, [p.x, 1.61 + p.h * 1.13, -3.9]);
    }

    // Soft wall drop-shadow decals behind shelf & pegboard for photographic architectural depth!
    const wallAoCanvas = document.createElement('canvas');
    wallAoCanvas.width = 64;
    wallAoCanvas.height = 64;
    const wCtx = wallAoCanvas.getContext('2d')!;
    const wg = wCtx.createRadialGradient(32, 32, 6, 32, 32, 32);
    wg.addColorStop(0, 'rgba(18, 12, 6, 0.45)');
    wg.addColorStop(1, 'rgba(18, 12, 6, 0.0)');
    wCtx.fillStyle = wg;
    wCtx.fillRect(0, 0, 64, 64);
    const wallAoMat = new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(wallAoCanvas),
      transparent: true,
      depthWrite: false,
    });
    const pegShadow = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 1.8), wallAoMat);
    pegShadow.position.set(-2.45, 0.50, -4.19);
    const shelfShadow = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.7), wallAoMat);
    shelfShadow.position.set(-2.45, 1.38, -4.19);
    const winShadow = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.6), wallAoMat);
    winShadow.position.set(2.35, 0.44, -4.19);
    scene.add(pegShadow, shelfShadow, winShadow);
    // Oil can with long spout
    near.add(new THREE.CylinderGeometry(0.15, 0.17, 0.26, 18), brass, [-2.42, 1.74, -3.9]);
    near.add(new THREE.ConeGeometry(0.15, 0.1, 18), brass, [-2.42, 1.92, -3.9]);
    near.add(new THREE.CylinderGeometry(0.012, 0.025, 0.42, 8), brass, [-2.28, 2.0, -3.9], [0, 0, -1.0]);

    // ---- Pegboard with hanging tools (left wall, below the shelf)
    const pegMat = new THREE.MeshStandardMaterial({ map: pegboardTexture(), roughness: 0.85, metalness: 0 });
    const peg = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.15, 0.04), pegMat);
    peg.position.set(-2.45, 0.55, -4.17);
    peg.receiveShadow = true;
    scene.add(peg);
    far.add(new THREE.BoxGeometry(2.5, 0.06, 0.06), wood, [-2.45, 1.14, -4.15]);
    far.add(new THREE.BoxGeometry(2.5, 0.06, 0.06), wood, [-2.45, -0.04, -4.15]);
    // Wrench
    far.add(new THREE.BoxGeometry(0.05, 0.5, 0.02), steel, [-3.3, 0.55, -4.12], [0, 0, 0.12]);
    far.add(new THREE.TorusGeometry(0.06, 0.022, 6, 14, Math.PI * 1.6), steel, [-3.27, 0.82, -4.12], [0, 0, 0.6]);
    // Scrub brushes
    for (const [bx, rz] of [[-2.85, -0.08], [-2.55, 0.06]] as const) {
      far.add(new THREE.BoxGeometry(0.1, 0.36, 0.05), wood, [bx, 0.5, -4.11], [0, 0, rz]);
      far.add(new THREE.BoxGeometry(0.12, 0.2, 0.08), bristle, [bx, 0.25, -4.1], [0, 0, rz]);
    }
    // Coiled green hose
    for (let i = 0; i < 4; i++) far.add(new THREE.TorusGeometry(0.24, 0.025, 8, 28), rubber, [-1.9 + i * 0.015, 0.52 - i * 0.02, -4.1 + i * 0.012]);
    far.add(new THREE.CylinderGeometry(0.03, 0.03, 0.1, 8), iron, [-1.9, 0.78, -4.1], [Math.PI / 2, 0, 0]);
    // Spray bottle
    far.add(new THREE.CylinderGeometry(0.06, 0.07, 0.26, 14), new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.35 }), [-1.5, 0.45, -4.08]);
    far.add(new THREE.BoxGeometry(0.06, 0.08, 0.1), iron, [-1.5, 0.62, -4.08]);

    // ---- Copper pipe run, valve wheel and pressure gauge (right of window)
    const pipe = (len: number, pos: V3, rot: V3): void => far.add(new THREE.CylinderGeometry(0.045, 0.045, len, 12), copper, pos, rot);
    pipe(9.0, [0.2, 3.05, -4.1], [0, 0, Math.PI / 2]);
    pipe(3.2, [3.75, 1.45, -4.1], [0, 0, 0]);
    for (const x of [-3.6, -1.2, 1.2]) far.add(new THREE.BoxGeometry(0.08, 0.14, 0.12), iron, [x, 3.05, -4.16]);
    far.add(new THREE.SphereGeometry(0.07, 12, 8), copper, [3.75, 3.05, -4.1]);
    far.add(new THREE.CylinderGeometry(0.07, 0.07, 0.16, 12), brass, [3.75, 0.95, -4.05]);
    far.add(new THREE.TorusGeometry(0.15, 0.022, 8, 24), redPaint, [3.75, 0.95, -3.92]);
    for (let i = 0; i < 4; i++) far.add(new THREE.BoxGeometry(0.28, 0.018, 0.018), redPaint, [3.75, 0.95, -3.92], [0, 0, (i * Math.PI) / 4]);
    far.add(new THREE.CylinderGeometry(0.13, 0.13, 0.06, 20), brass, [3.75, 2.2, -4.04], [Math.PI / 2, 0, 0]);
    far.add(new THREE.CircleGeometry(0.105, 20), paper, [3.75, 2.2, -4.0]);

    // ---- Rustic oak barrel in the left-rear corner
    near.add(new THREE.CylinderGeometry(0.54, 0.48, 1.38, 24), wood, [-3.35, -1.35, -2.85]);
    for (const hy of [-1.72, -1.35, -0.96]) near.add(new THREE.TorusGeometry(0.52, 0.026, 8, 28), iron, [-3.35, hy, -2.85], [Math.PI / 2, 0, 0]);

    // ---- Galvanised bucket of rinse water on the back-left of the bench
    const bucketX = -2.35;
    const bucketZ = -1.25;
    const bucketShell = new THREE.LatheGeometry(
      [[0.001, 0], [0.2, 0], [0.26, 0.34], [0.275, 0.35], [0.265, 0.36], [0.245, 0.02]].map(([r, y]) => new THREE.Vector2(r, y)),
      28
    );
    near.add(bucketShell, steel, [bucketX, -0.18, bucketZ]);
    near.add(new THREE.TorusGeometry(0.27, 0.008, 6, 28, Math.PI), steel, [bucketX, 0.17, bucketZ], [0, 0.4, 0]);
    this.bucketWater = createWaterSurface('#2b4a57', false);
    this.bucketWater.uniforms.uRadius.value = 0.25;
    const water = new THREE.Mesh(new THREE.CircleGeometry(0.255, 28), this.bucketWater.material);
    water.rotation.x = -Math.PI / 2;
    water.position.set(bucketX, 0.11, bucketZ);
    scene.add(water);
    // Brush resting against it
    near.add(new THREE.BoxGeometry(0.42, 0.05, 0.12), wood, [bucketX + 0.35, -0.13, bucketZ + 0.3], [0, 0.5, 0.15]);
    near.add(new THREE.BoxGeometry(0.38, 0.06, 0.1), bristle, [bucketX + 0.35, -0.17, bucketZ + 0.3], [0, 0.5, 0.15]);

    // ---- Pendant lamp hanging above the turntable (sways gently)
    this.lampPivot.position.set(0, 5.2, 0.35);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.3, 6), iron);
    cord.position.y = -0.65;
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.32, 28, 1, true), brass);
    shade.material = brass.clone();
    (shade.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    shade.position.y = -1.36;
    this.lampBulbMat = new THREE.MeshStandardMaterial({ color: '#fff4d6', emissive: '#ffcf7a', emissiveIntensity: 2.2 });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), this.lampBulbMat);
    bulb.position.y = -1.48;
    this.lampPivot.add(cord, shade, bulb);
    scene.add(this.lampPivot);

    near.flush(scene, true);
    far.flush(scene, false);

    this.dust = createDustMotes(110);
    scene.add(this.dust);
  }

  public setDusk(dusk: boolean): void {
    this.windowGlowMat.uniforms.uDusk.value = dusk ? 1 : 0;
    for (const b of this.sunbeams) b.visible = !dusk;
    for (const p of this.lightPatches) p.visible = !dusk;
    (this.dust.material as THREE.ShaderMaterial).uniforms.uOpacity.value = dusk ? 0.3 : 0.75;
    this.lampBulbMat.emissiveIntensity = dusk ? 4.5 : 1.6;
  }

  public update(elapsed: number): void {
    this.windTime.value = elapsed;
    this.windowGlowMat.uniforms.uTime.value = elapsed;
    for (const m of this.beamMats) m.uniforms.uTime.value = elapsed;
    this.patchMat.uniforms.uTime.value = elapsed;
    (this.dust.material as THREE.ShaderMaterial).uniforms.uTime.value = elapsed;
    this.bucketWater.uniforms.uTime.value = elapsed;
    // Lamp sways like a pendulum on its cord
    this.lampPivot.rotation.z = Math.sin(elapsed * 0.9) * 0.035;
    this.lampPivot.rotation.x = Math.sin(elapsed * 0.7 + 1.3) * 0.025;
  }
}
