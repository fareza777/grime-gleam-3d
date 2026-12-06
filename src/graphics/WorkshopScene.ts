import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ToolId } from '../game/types';
import { NozzleRig } from './NozzleRig';
import { getPBRTextures } from './ProceduralTextures';
import { createWaterSurface, WaterSurface } from './WaterSurface';
import { WorkshopDecor } from './WorkshopDecor';

interface ThemeLook {
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  fog: string;
  fogDensity: number;
  sun: number;
  sunColor: string;
  hemi: number;
  lamp: number;
  env: number;
  exposure: number;
}

const THEMES: Record<'light' | 'dusk', ThemeLook> = {
  light: {
    skyTop: '#7cb1d4', skyMid: '#f2e6cf', skyBottom: '#cba979', fog: '#e6d3b2', fogDensity: 0.009,
    sun: 2.55, sunColor: '#ffe2ad', hemi: 0.36, lamp: 1.35, env: 0.68, exposure: 0.98,
  },
  dusk: {
    skyTop: '#0d1626', skyMid: '#1d2d46', skyBottom: '#151210', fog: '#161f2e', fogDensity: 0.028,
    sun: 0.62, sunColor: '#ffba7c', hemi: 0.18, lamp: 7.5, env: 0.36, exposure: 1.04,
  },
};

function makeContactShadowTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  g.addColorStop(0, 'rgba(10, 7, 4, 0.78)');
  g.addColorStop(0.52, 'rgba(10, 7, 4, 0.36)');
  g.addColorStop(1, 'rgba(10, 7, 4, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.needsUpdate = true;
  return t;
}

const PUDDLE_FILL_RATE = 0.35;
const PUDDLE_DRY_RATE = 0.06;

export class WorkshopScene {
  public readonly scene: THREE.Scene;
  public readonly turntableGroup: THREE.Group;
  public readonly nozzleGroup: THREE.Group;

  private readonly decor: WorkshopDecor;
  private readonly nozzle: NozzleRig;
  private readonly puddle: WaterSurface;
  private readonly relicShadow: THREE.Mesh;
  private readonly relicShadowMat: THREE.MeshBasicMaterial;
  private readonly gaugeNeedle: THREE.Mesh;
  private needleAngle = 1.15;
  private needleVel = 0;

  private readonly sunLight: THREE.DirectionalLight;
  private readonly heroSpot: THREE.SpotLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly lampLight: THREE.PointLight;
  private readonly skyMat: THREE.ShaderMaterial;
  private renderer: THREE.WebGLRenderer;

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(THEMES.light.fog, THEMES.light.fogDensity);

    // PMREM studio environment so brass, bronze, chrome & ceramic genuinely gleam
    const pmrem = new THREE.PMREMGenerator(renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.035).texture;
    this.scene.environmentIntensity = THEMES.light.env;
    pmrem.dispose();

    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTopColor: { value: new THREE.Color(THEMES.light.skyTop) },
        uMidColor: { value: new THREE.Color(THEMES.light.skyMid) },
        uBottomColor: { value: new THREE.Color(THEMES.light.skyBottom) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uBottomColor;
        varying vec3 vWorldPos;
        void main() {
          float h = normalize(vWorldPos).y;
          vec3 col = h > 0.0
            ? mix(uMidColor, uTopColor, smoothstep(0.0, 0.62, h))
            : mix(uMidColor, uBottomColor, smoothstep(0.0, -0.45, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(28, 24, 16), this.skyMat));

    // Warm golden-hour key, cool bounce rim, soft sky fill, pendant lamp
    this.hemiLight = new THREE.HemisphereLight('#fff0d6', '#6b4f35', THEMES.light.hemi);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(THEMES.light.sunColor, THEMES.light.sun);
    this.sunLight.position.set(4.8, 7.6, 4.6);
    this.sunLight.castShadow = false;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 20;
    const d = 3.2;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight('#bfe3ff', 0.7);
    this.rimLight.position.set(-4.6, 3.6, -4.4);
    this.scene.add(this.rimLight);

    this.lampLight = new THREE.PointLight('#ffca7a', THEMES.light.lamp, 0, 2); // physical falloff: pools on the bench
    this.lampLight.position.set(0, 3.72, 0.35);
    this.scene.add(this.lampLight);

    // Focused Museum Showcase SpotLight framing the hero relic & oak turntable dramatically!
    this.heroSpot = new THREE.SpotLight('#fff0cf', 14.0, 12, Math.PI * 0.24, 0.65, 1.5);
    this.heroSpot.position.set(-1.6, 4.6, 2.8);
    this.heroSpot.target.position.set(0, 0.9, 0);
    this.scene.add(this.heroSpot, this.heroSpot.target);

    this.decor = new WorkshopDecor(this.scene);

    const { turntableGroup, gaugeNeedle } = this.buildWorkbench();
    this.turntableGroup = turntableGroup;
    this.gaugeNeedle = gaugeNeedle;

    // Soft Ambient-Occlusion contact shadow directly under the hero relic!
    const aoTex = makeContactShadowTex();
    this.relicShadowMat = new THREE.MeshBasicMaterial({
      map: aoTex,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.relicShadow = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 2.0), this.relicShadowMat);
    this.relicShadow.rotation.x = -Math.PI / 2;
    this.relicShadow.position.y = 0.002;
    this.turntableGroup.add(this.relicShadow);

    // Spray water pools on the turntable platter and slowly dries
    this.puddle = createWaterSurface('#22323c', true);
    this.puddle.uniforms.uRadius.value = 1.44;
    const puddleMesh = new THREE.Mesh(new THREE.CircleGeometry(1.44, 36), this.puddle.material);
    puddleMesh.rotation.x = -Math.PI / 2;
    puddleMesh.position.y = 0.004;
    puddleMesh.renderOrder = 1;
    this.turntableGroup.add(puddleMesh);

    // Grounded contact AO shadows for bench props (vise, gauge, bucket)
    const addBenchAO = (x: number, z: number, sx: number, sz: number, opacity = 0.62) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(sx, sz),
        new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, opacity, depthWrite: false })
      );
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, -0.176, z);
      this.scene.add(m);
    };
    addBenchAO(2.45, -1.15, 0.92, 0.78, 0.68);
    addBenchAO(-2.22, 1.25, 0.68, 0.62, 0.58);
    addBenchAO(-2.35, -1.25, 0.88, 0.88, 0.62);
    addBenchAO(-1.98, -0.95, 0.62, 0.36, 0.45);

    this.nozzle = new NozzleRig();
    this.nozzleGroup = this.nozzle.group;
    this.scene.add(this.nozzleGroup);
  }

  private buildWorkbench(): { turntableGroup: THREE.Group; gaugeNeedle: THREE.Mesh } {
    const tex = (style: Parameters<typeof getPBRTextures>[0]) => getPBRTextures(style);
    const bench = tex('benchOak');
    const benchWoodMat = new THREE.MeshStandardMaterial({
      map: bench.map,
      bumpMap: bench.bumpMap,
      bumpScale: 0.04,
      roughnessMap: bench.roughnessMap,
      roughness: 0.72,
      metalness: 0.03,
    });
    const iron = tex('darkIron');
    const darkIronMat = new THREE.MeshStandardMaterial({
      map: iron.map,
      bumpMap: iron.bumpMap,
      bumpScale: 0.022,
      roughnessMap: iron.roughnessMap,
      roughness: 0.55,
      metalness: 0.8,
    });
    const brass = tex('brass');
    const brassMat = new THREE.MeshStandardMaterial({
      map: brass.map,
      bumpMap: brass.bumpMap,
      bumpScale: 0.014,
      roughnessMap: brass.roughnessMap,
      roughness: 0.3,
      metalness: 0.9,
    });
    const steel = tex('turntableSteel');
    const steelMat = new THREE.MeshStandardMaterial({
      map: steel.map,
      bumpMap: steel.bumpMap,
      bumpScale: 0.03,
      roughnessMap: steel.roughnessMap,
      roughness: 0.42,
      metalness: 0.75,
    });

    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, cast = false): THREE.Mesh => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = cast;
      m.receiveShadow = true;
      this.scene.add(m);
      return m;
    };

    // Heavy butcher-block oak top, apron boards, steel front edge with bolts
    add(new THREE.BoxGeometry(6.4, 0.34, 4.0), benchWoodMat, 0, -0.35, 0, true);
    add(new THREE.BoxGeometry(6.1, 0.3, 0.08), benchWoodMat, 0, -0.66, 1.88);
    add(new THREE.BoxGeometry(6.46, 0.14, 0.09), darkIronMat, 0, -0.35, 2.02);
    for (let i = 0; i < 9; i++) {
      const bolt = add(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 6), brassMat, -2.9 + i * 0.725, -0.35, 2.075);
      bolt.rotation.x = Math.PI / 2;
    }

    // Legs, stretchers and a low shelf
    for (const [lx, lz] of [[-2.75, -1.6], [2.75, -1.6], [-2.75, 1.6], [2.75, 1.6]]) {
      add(new THREE.BoxGeometry(0.26, 1.65, 0.26), darkIronMat, lx, -1.32, lz);
      add(new THREE.BoxGeometry(0.32, 0.06, 0.32), darkIronMat, lx, -2.02, lz);
    }
    add(new THREE.BoxGeometry(5.3, 0.08, 3.0), benchWoodMat, 0, -1.7, 0);
    for (const z of [-1.6, 1.6]) add(new THREE.BoxGeometry(5.3, 0.1, 0.08), darkIronMat, 0, -1.45, z);

    // Machined cast-iron & brass bench vise (sculpted swivel base, cylindrical lead screw, T-bar knobs)
    const vise = new THREE.Group();
    vise.position.set(2.45, -0.04, -1.15);
    vise.rotation.y = -0.52;
    const viseParts: Array<[THREE.BufferGeometry, THREE.Material, number, number, number, [number, number, number]?]> = [
      // Heavy round swivel mounting collar
      [new THREE.CylinderGeometry(0.24, 0.27, 0.07, 28), darkIronMat, 0, -0.11, 0],
      // Main rounded vise body & rear anvil pad
      [new THREE.BoxGeometry(0.38, 0.22, 0.28), darkIronMat, 0.02, 0.02, 0],
      [new THREE.CylinderGeometry(0.11, 0.12, 0.28, 18), darkIronMat, 0.18, 0.02, 0, [Math.PI / 2, 0, 0]],
      // Front fixed jaw + moving jaw + brass serrated jaw plates
      [new THREE.BoxGeometry(0.11, 0.32, 0.34), darkIronMat, -0.19, 0.08, 0],
      [new THREE.BoxGeometry(0.10, 0.30, 0.34), darkIronMat, -0.04, 0.07, 0],
      [new THREE.BoxGeometry(0.028, 0.10, 0.32), brassMat, -0.25, 0.18, 0],
      [new THREE.BoxGeometry(0.028, 0.10, 0.32), brassMat, -0.10, 0.17, 0],
      // Horizontal lead screw & brass hub collar
      [new THREE.CylinderGeometry(0.036, 0.036, 0.56, 16), steelMat, 0.05, 0.01, 0, [0, 0, Math.PI / 2]],
      [new THREE.CylinderGeometry(0.055, 0.055, 0.08, 16), brassMat, 0.31, 0.01, 0, [0, 0, Math.PI / 2]],
      // Brass T-handle & spherical end knobs
      [new THREE.CylinderGeometry(0.018, 0.018, 0.46, 12), brassMat, 0.34, 0.01, 0, [Math.PI / 2, 0, 0]],
      [new THREE.SphereGeometry(0.032, 12, 10), brassMat, 0.34, 0.01, 0.23],
      [new THREE.SphereGeometry(0.032, 12, 10), brassMat, 0.34, 0.01, -0.23],
    ];
    for (const [g, m, x, y, z, rot] of viseParts) {
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(x, y, z);
      if (rot) mesh.rotation.set(...rot);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      vise.add(mesh);
    }
    this.scene.add(vise);

    // Drainage basin & brass trim
    add(new THREE.CylinderGeometry(1.66, 1.76, 0.16, 64), darkIronMat, 0, -0.14, 0);
    const trim = add(new THREE.TorusGeometry(1.66, 0.045, 14, 72), brassMat, 0, -0.06, 0);
    trim.rotation.x = Math.PI / 2;

    // Rotating machined steel turntable (y = 0 is top surface)
    const turntableGroup = new THREE.Group();
    const platter = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.54, 0.14, 40), steelMat);
    platter.position.y = -0.07;
    platter.receiveShadow = true;
    platter.castShadow = true;
    turntableGroup.add(platter);
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI * 2) / 12;
      const lug = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.05, 6), brassMat);
      lug.position.set(Math.cos(a) * 1.4, -0.005, Math.sin(a) * 1.4);
      turntableGroup.add(lug);
    }
    this.scene.add(turntableGroup);

    // Live brass PSI gauge with tick ring
    const gaugeGroup = new THREE.Group();
    gaugeGroup.position.set(-2.22, -0.02, 1.25);
    gaugeGroup.rotation.y = 0.46;
    const tilt = -0.36;
    const gaugeBody = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.28, 0.14, 32), brassMat);
    gaugeBody.rotation.x = Math.PI / 2 + tilt;
    gaugeBody.castShadow = true;
    gaugeGroup.add(gaugeBody);
    const face = new THREE.Group();
    face.position.set(0, 0.03, 0.068);
    face.rotation.x = tilt;
    face.add(new THREE.Mesh(new THREE.CircleGeometry(0.21, 32), new THREE.MeshBasicMaterial({ color: '#fff9ec' })));
    const tickMat = new THREE.MeshBasicMaterial({ color: '#3b2f22' });
    const redMat = new THREE.MeshBasicMaterial({ color: '#dc2626' });
    for (let i = 0; i <= 10; i++) {
      const a = -1.15 + (i / 10) * 2.3;
      const tick = new THREE.Mesh(new THREE.PlaneGeometry(0.012, i % 5 === 0 ? 0.05 : 0.03), i >= 8 ? redMat : tickMat);
      tick.position.set(-Math.sin(a) * 0.17, Math.cos(a) * 0.17, 0.002);
      tick.rotation.z = a;
      face.add(tick);
    }
    const gaugeNeedle = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.17, 0.008), redMat);
    gaugeNeedle.geometry.translate(0, 0.06, 0);
    gaugeNeedle.position.z = 0.01;
    face.add(gaugeNeedle);
    const cap = new THREE.Mesh(new THREE.CircleGeometry(0.025, 16), new THREE.MeshBasicMaterial({ color: '#1f2937' }));
    cap.position.z = 0.012;
    face.add(cap);
    const glass = new THREE.Mesh(
      new THREE.CircleGeometry(0.215, 32),
      new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.12, roughness: 0.02, metalness: 0, envMapIntensity: 2 })
    );
    glass.position.z = 0.02;
    face.add(glass);
    gaugeGroup.add(face);
    this.scene.add(gaugeGroup);

    return { turntableGroup, gaugeNeedle };
  }

  public setRelicShadow(radius: number, opacity: number): void {
    const s = Math.max(0.75, radius * 1.18);
    this.relicShadow.scale.set(s, s, 1);
    this.relicShadowMat.opacity = opacity;
  }

  public setTheme(theme: 'light' | 'dusk'): void {
    const t = THEMES[theme];
    this.skyMat.uniforms.uTopColor.value.set(t.skyTop);
    this.skyMat.uniforms.uMidColor.value.set(t.skyMid);
    this.skyMat.uniforms.uBottomColor.value.set(t.skyBottom);
    this.scene.fog = new THREE.FogExp2(t.fog, t.fogDensity);
    this.sunLight.intensity = t.sun;
    this.sunLight.color.set(t.sunColor);
    this.hemiLight.intensity = t.hemi;
    this.lampLight.intensity = t.lamp;
    this.heroSpot.intensity = theme === 'dusk' ? 24.0 : 12.5;
    this.scene.environmentIntensity = t.env;
    this.renderer.toneMappingExposure = t.exposure;
    this.decor.setDusk(theme === 'dusk');
  }

  public setQuality(quality: 'high' | 'balanced', renderer: THREE.WebGLRenderer): void {
    const high = quality === 'high';
    this.sunLight.castShadow = high;
    renderer.shadowMap.enabled = high;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, high ? 1.5 : 1.25));
  }

  public updateEnvironment(dt: number, elapsed: number): void {
    this.decor.update(elapsed);
    // The lamp light rides with the swaying pendant and flickers faintly
    this.lampLight.position.x = Math.sin(this.decor.lampPivot.rotation.z) * -1.48;
    this.lampLight.position.z = 0.35 + Math.sin(this.decor.lampPivot.rotation.x) * 1.48;
    const u = this.puddle.uniforms;
    u.uTime.value = elapsed;
    u.uWet.value = Math.max(0, u.uWet.value - dt * PUDDLE_DRY_RATE);
    u.uRain.value = Math.max(0, u.uRain.value - dt * 1.5);
  }

  public updateNozzle(
    camera: THREE.PerspectiveCamera,
    aimPoint: THREE.Vector3,
    isSpraying: boolean,
    tool: ToolId,
    dt: number,
    elapsed: number,
    surgeActive: boolean
  ): THREE.Vector3 {
    // Water running off the relic pools on the platter while spraying
    if (isSpraying && tool !== 'polish') {
      const u = this.puddle.uniforms;
      u.uWet.value = Math.min(1, u.uWet.value + dt * PUDDLE_FILL_RATE);
      u.uRain.value = 1;
    }

    // Spring-driven PSI needle (overshoots and settles like a real gauge)
    const target = isSpraying
      ? -1.15 + (tool === 'turbo' ? 0.28 : 0) + (surgeActive ? 0.35 : 0) + Math.sin(elapsed * 34) * 0.06
      : 1.15;
    const acc = (target - this.needleAngle) * 160 - this.needleVel * 11;
    this.needleVel += acc * dt;
    this.needleAngle += this.needleVel * dt;
    this.gaugeNeedle.rotation.z = this.needleAngle;

    return this.nozzle.update(camera, aimPoint, isSpraying, tool, dt, elapsed, surgeActive);
  }
}
