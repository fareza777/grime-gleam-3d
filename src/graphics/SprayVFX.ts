import * as THREE from 'three';
import { ToolId } from '../game/types';

const STREAM_DROPS = 44;

const JET_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalV;
  varying vec3 vViewDir;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vNormalV = normalize(normalMatrix * normal);
    vViewDir = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const JET_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uOpacity;
  uniform float uSpiral;
  uniform float uBreakup;
  varying vec2 vUv;
  varying vec3 vNormalV;
  varying vec3 vViewDir;

  float hash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }

  void main() {
    // vUv.y: 0 = nozzle, 1 = impact.  Streaks rush toward the target.
    float around = vUv.x * 12.0 + vUv.y * uSpiral * 9.0;
    float flow1 = noise(vec2(around, vUv.y * 6.0 - uTime * 17.0));
    float flow2 = noise(vec2(around * 2.3 + 3.7, vUv.y * 13.0 - uTime * 27.0));
    float flow3 = noise(vec2(around * 4.7 + 9.1, vUv.y * 22.0 - uTime * 39.0));
    float streaks = smoothstep(0.3, 0.9, flow1 * 0.5 + flow2 * 0.35 + flow3 * 0.25);

    // The jet tears apart into droplets further from the nozzle
    float tear = noise(vec2(around * 3.0, vUv.y * 30.0 - uTime * 32.0));
    float breakMask = mix(1.0, smoothstep(0.35, 0.65, tear), smoothstep(0.25, 1.0, vUv.y) * uBreakup);

    vec3 n = normalize(vNormalV);
    float facing = abs(dot(n, normalize(vViewDir)));
    float fresnel = pow(max(0.0, facing), 0.7);
    float rim = pow(max(0.0, 1.0 - facing), 3.0);
    // Fake sun glint running down the stream
    vec3 l = normalize(vec3(0.4, 0.8, 0.45));
    float glint = pow(max(0.0, dot(reflect(-normalize(vViewDir), n), l)), 24.0);

    float tipFade = smoothstep(0.0, 0.05, vUv.y) * smoothstep(1.0, 0.78, vUv.y);
    vec3 col = mix(uColorA, uColorB, streaks) + glint * 1.1 + rim * 0.2;
    float alpha = (0.28 + streaks * 0.62) * fresnel * tipFade * breakMask * uOpacity + glint * 0.32 * tipFade;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col, min(alpha, 0.92));
  }
`;

const IMPACT_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    float ang = atan(p.y, p.x);

    // Smooth silky mist ring + delicate fluid ripple waves (zero noisy spokes!)
    float wave = 0.72 + 0.28 * sin(ang * 6.0 + uTime * 11.0) * cos(ang * 4.0 - uTime * 8.0);
    float mistRing = exp(-pow((r - 0.52) * 3.6, 2.0)) * wave * 0.42;

    float ripples = 0.0;
    for (int k = 0; k < 2; k++) {
      float ph = fract(uTime * 2.0 + float(k) * 0.5);
      float rr = 0.20 + ph * 0.74;
      ripples += exp(-pow((r - rr) * 18.0, 2.0)) * (1.0 - ph) * 0.36;
    }

    float edge = smoothstep(1.0, 0.55, r);
    float alpha = (mistRing + ripples) * edge * uOpacity;
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(uColor, min(alpha, 0.58));
  }
`;

const CROWN_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;

  void main() {
    // Smooth flowing radial water mist veil (zero choppy flickering hash blades!)
    float ang = vUv.x * 6.2831853;
    float flow = 0.65 + 0.35 * sin(ang * 8.0 + uTime * 9.0) * sin(vUv.y * 12.0 - uTime * 24.0);
    float veil = smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.22, vUv.y);
    float alpha = veil * flow * uOpacity * 0.36;
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

const DROP_VERTEX = /* glsl */ `
  attribute float aSeed;
  uniform vec3 uTip;
  uniform vec3 uImpact;
  uniform vec3 uSide;
  uniform vec3 uUp;
  uniform float uTime;
  uniform float uSpread;
  uniform float uScale;
  varying float vFade;
  void main() {
    float speed = 3.2 + fract(aSeed * 13.37) * 1.8;
    float t = fract(aSeed * 7.13 + uTime * speed);
    float ang = aSeed * 61.7;
    vec2 off = vec2(cos(ang), sin(ang)) * (0.15 + fract(aSeed * 3.1) * 0.65) * uSpread * t;
    vec3 p = mix(uTip, uImpact, t) + uSide * off.x + uUp * off.y;
    vFade = smoothstep(0.0, 0.14, t) * smoothstep(1.0, 0.78, t);
    vec4 mv = viewMatrix * vec4(p, 1.0);
    gl_PointSize = (0.009 + fract(aSeed * 5.3) * 0.011) * uScale / max(0.3, -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`;

const DROP_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vFade;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c) * 2.0;
    if (d > 1.0) discard;
    float a = smoothstep(1.0, 0.25, d) * vFade * uOpacity * 0.55;
    gl_FragColor = vec4(uColor, a);
  }
`;

interface ToolLook {
  a: string;
  b: string;
  mistA: string;
  mistB: string;
  impact: string;
  spiral: number;
  mistSpiral: number;
  width: number;
  breakup: number;
}

const LOOKS: Record<Exclude<ToolId, 'polish'>, ToolLook> = {
  water: { a: '#38b6f0', b: '#f2fbff', mistA: '#9ad9fb', mistB: '#ffffff', impact: '#e6f8ff', spiral: 0.08, mistSpiral: 0.05, width: 1.1, breakup: 0.55 },
  foam: { a: '#cbe9fb', b: '#ffffff', mistA: '#eef8ff', mistB: '#ffffff', impact: '#ffffff', spiral: 0.15, mistSpiral: 0.15, width: 1.45, breakup: 0.9 },
  turbo: { a: '#f59e0b', b: '#fff7cc', mistA: '#7dd3fc', mistB: '#ffffff', impact: '#fff2a8', spiral: 1.65, mistSpiral: 1.25, width: 0.92, breakup: 0.3 },
};

/**
 * Animated GLSL power-wash jet: rushing streaky core, aerated mist that tears
 * into droplets, GPU-animated droplet stream, splash crown and ripple rings.
 */
export class SprayVFX {
  public readonly group = new THREE.Group();

  private coreMesh: THREE.Mesh;
  private mistMesh: THREE.Mesh;
  private impactMesh: THREE.Mesh;
  private crownMesh: THREE.Mesh;
  private drops: THREE.Points;

  private coreMat: THREE.ShaderMaterial;
  private mistMat: THREE.ShaderMaterial;
  private impactMat: THREE.ShaderMaterial;
  private crownMat: THREE.ShaderMaterial;
  private dropMat: THREE.ShaderMaterial;

  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpLook = new THREE.Vector3();

  constructor() {
    const cone = (r0: number, r1: number): THREE.CylinderGeometry => {
      const g = new THREE.CylinderGeometry(r0, r1, 1.0, 24, 6, true);
      g.translate(0, 0.5, 0);
      g.rotateX(Math.PI / 2);
      return g;
    };

    const jetMat = (a: string, b: string, opacity: number): THREE.ShaderMaterial =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uColorA: { value: new THREE.Color(a) },
          uColorB: { value: new THREE.Color(b) },
          uOpacity: { value: opacity },
          uSpiral: { value: 0 },
          uBreakup: { value: 0.5 },
        },
        vertexShader: JET_VERTEX,
        fragmentShader: JET_FRAGMENT,
      });

    this.coreMat = jetMat('#38bdf8', '#ffffff', 0.92);
    this.mistMat = jetMat('#7dd3fc', '#e0f2fe', 0.4);
    // Core: tight stream that flares slightly; mist: wide aerated fan
    this.coreMesh = new THREE.Mesh(cone(0.075, 0.012), this.coreMat);
    this.mistMesh = new THREE.Mesh(cone(0.26, 0.02), this.mistMat);

    const flatVertex = /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `;
    const flatMat = (frag: string): THREE.ShaderMaterial =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uColor: { value: new THREE.Color('#e0f7ff') },
          uOpacity: { value: 0.85 },
        },
        vertexShader: flatVertex,
        fragmentShader: frag,
      });

    this.impactMat = flatMat(IMPACT_FRAGMENT);
    this.impactMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), this.impactMat);

    // Splash crown: open flared cone whose axis follows the surface normal (+Z)
    this.crownMat = flatMat(CROWN_FRAGMENT);
    const crownGeom = new THREE.CylinderGeometry(0.2, 0.045, 0.16, 28, 1, true);
    crownGeom.translate(0, 0.08, 0);
    crownGeom.rotateX(Math.PI / 2);
    this.crownMesh = new THREE.Mesh(crownGeom, this.crownMat);

    // GPU-animated droplet stream (no per-frame CPU work)
    const seeds = new Float32Array(STREAM_DROPS);
    for (let i = 0; i < STREAM_DROPS; i++) seeds[i] = Math.random();
    const dropGeom = new THREE.BufferGeometry();
    dropGeom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(STREAM_DROPS * 3), 3));
    dropGeom.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    this.dropMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTip: { value: new THREE.Vector3() },
        uImpact: { value: new THREE.Vector3() },
        uSide: { value: new THREE.Vector3(1, 0, 0) },
        uUp: { value: new THREE.Vector3(0, 1, 0) },
        uTime: { value: 0 },
        uSpread: { value: 0.12 },
        uScale: { value: 900 },
        uColor: { value: new THREE.Color('#d8f3ff') },
        uOpacity: { value: 0.85 },
      },
      vertexShader: DROP_VERTEX,
      fragmentShader: DROP_FRAGMENT,
    });
    this.drops = new THREE.Points(dropGeom, this.dropMat);
    this.drops.frustumCulled = false;

    this.group.add(this.mistMesh, this.coreMesh, this.drops, this.impactMesh, this.crownMesh);
    this.group.visible = false;
  }

  public update(
    active: boolean,
    tipPos: THREE.Vector3,
    impactPos: THREE.Vector3,
    impactNormal: THREE.Vector3 | null,
    tool: ToolId,
    elapsed: number,
    radiusMult: number,
    surgeActive: boolean
  ): void {
    const showJet = active && tool !== 'polish';
    this.group.visible = showJet;
    if (!showJet) return;

    const look = LOOKS[tool as Exclude<ToolId, 'polish'>];
    const dist = Math.max(0.22, tipPos.distanceTo(impactPos));

    this.coreMat.uniforms.uColorA.value.set(tool === 'water' && surgeActive ? '#0284c7' : look.a);
    this.coreMat.uniforms.uColorB.value.set(look.b);
    this.mistMat.uniforms.uColorA.value.set(look.mistA);
    this.mistMat.uniforms.uColorB.value.set(look.mistB);
    this.impactMat.uniforms.uColor.value.set(look.impact);
    this.crownMat.uniforms.uColor.value.set(look.impact);
    this.dropMat.uniforms.uColor.value.set(tool === 'turbo' ? '#fff3c4' : '#dff5ff');
    this.coreMat.uniforms.uSpiral.value = tool === 'water' && surgeActive ? 0.55 : look.spiral;
    this.mistMat.uniforms.uSpiral.value = look.mistSpiral;
    this.coreMat.uniforms.uBreakup.value = look.breakup * 0.4;
    this.mistMat.uniforms.uBreakup.value = look.breakup;

    for (const m of [this.coreMat, this.mistMat, this.impactMat, this.crownMat, this.dropMat]) {
      m.uniforms.uTime.value = elapsed;
    }

    const widthScale = look.width * (0.85 + radiusMult * 0.24) * (surgeActive ? 1.22 : 1.0);
    const pulse = 1 + Math.sin(elapsed * 64) * 0.06 + Math.sin(elapsed * 23) * 0.03;

    this.coreMesh.position.copy(tipPos);
    this.coreMesh.lookAt(impactPos);
    this.coreMesh.scale.set(widthScale * pulse, widthScale * pulse, dist);

    this.mistMesh.position.copy(tipPos);
    this.mistMesh.lookAt(impactPos);
    this.mistMesh.scale.set(widthScale * 1.1 * pulse, widthScale * 1.1 * pulse, dist);

    // Droplet stream basis perpendicular to the jet
    const dir = this.tmpDir.subVectors(impactPos, tipPos).normalize();
    const side = this.dropMat.uniforms.uSide.value as THREE.Vector3;
    side.set(0, 1, 0).cross(dir).normalize();
    (this.dropMat.uniforms.uUp.value as THREE.Vector3).crossVectors(dir, side).normalize();
    (this.dropMat.uniforms.uTip.value as THREE.Vector3).copy(tipPos);
    (this.dropMat.uniforms.uImpact.value as THREE.Vector3).copy(impactPos);
    this.dropMat.uniforms.uSpread.value = 0.1 * widthScale * (tool === 'foam' ? 1.6 : 1);

    if (impactNormal) {
      this.impactMesh.visible = true;
      this.crownMesh.visible = tool !== 'foam';
      this.impactMesh.position.copy(impactPos).addScaledVector(impactNormal, 0.02);
      this.tmpLook.copy(impactPos).add(impactNormal);
      this.impactMesh.lookAt(this.tmpLook);
      const ringScale = widthScale * (0.95 + Math.sin(elapsed * 48) * 0.1);
      this.impactMesh.scale.set(ringScale, ringScale, 1);

      this.crownMesh.position.copy(impactPos).addScaledVector(impactNormal, 0.01);
      this.crownMesh.lookAt(this.tmpLook);
      const cs = widthScale * (0.9 + Math.sin(elapsed * 31) * 0.12);
      this.crownMesh.scale.set(cs, cs, cs * (tool === 'turbo' ? 1.3 : 1));
    } else {
      this.impactMesh.visible = false;
      this.crownMesh.visible = false;
    }
  }
}
