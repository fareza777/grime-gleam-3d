import * as THREE from 'three';
import { ToolId } from '../game/types';
import { getPBRTextures } from './ProceduralTextures';

const TIP_COLORS: Record<ToolId, string> = {
  water: '#0ea5e9',
  foam: '#38bdf8',
  turbo: '#ef4444',
  polish: '#fbbf24',
};

/** Critically-damped-ish spring helper (semi-implicit Euler). */
function springStep(pos: number, vel: number, target: number, k: number, damping: number, dt: number): [number, number] {
  const acc = (target - pos) * k - vel * damping;
  const v = vel + acc * dt;
  return [pos + v * dt, v];
}

/**
 * First-person pressure-washer lance: sculpted from primitives, with spring
 * follow, recoil kick, tool-swap roll, spinning attachments and foam level.
 */
export class NozzleRig {
  public readonly group = new THREE.Group();

  private readonly body = new THREE.Group(); // receives kick/roll offsets
  private readonly tipMat: THREE.MeshStandardMaterial;
  private readonly turboRotor = new THREE.Group();
  private readonly foamBottle = new THREE.Group();
  private readonly foamLiquid: THREE.Mesh;
  private readonly bufferPad = new THREE.Group();
  private readonly trigger: THREE.Mesh;
  private readonly hose: THREE.Mesh;

  private readonly pos = new THREE.Vector3();
  private readonly vel = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private readonly tipLocal = new THREE.Vector3(0, 0, 1.03);
  private initialised = false;

  private kick = 0;
  private kickVel = 0;
  private swapAnim = 0;
  private lastTool: ToolId = 'water';
  private wasSpraying = false;
  private triggerPull = 0;
  private rotorSpeed = 0;
  private padSpeed = 0;
  private foamLevel = 1;

  constructor() {
    const chromePbr = getPBRTextures('chrome');
    const brassPbr = getPBRTextures('brass');
    const steelMat = new THREE.MeshStandardMaterial({
      map: chromePbr.map,
      bumpMap: chromePbr.bumpMap,
      bumpScale: 0.01,
      roughnessMap: chromePbr.roughnessMap,
      metalness: 0.95,
      roughness: 0.2,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      map: brassPbr.map,
      bumpMap: brassPbr.bumpMap,
      bumpScale: 0.012,
      roughnessMap: brassPbr.roughnessMap,
      metalness: 0.92,
      roughness: 0.26,
    });
    const gripMat = new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.78, metalness: 0.1 });
    const accentMat = new THREE.MeshStandardMaterial({ color: '#d97706', roughness: 0.45, metalness: 0.15 });
    this.tipMat = new THREE.MeshStandardMaterial({ color: TIP_COLORS.water, metalness: 0.6, roughness: 0.22 });

    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, pos: [number, number, number], rotX = 0): THREE.Mesh => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(...pos);
      m.rotation.x = rotX;
      this.body.add(m);
      return m;
    };
    const HALF_PI = Math.PI / 2;

    // Receiver, amber trim band and contoured pistol grip with finger rings
    add(new THREE.CylinderGeometry(0.058, 0.064, 0.34, 20), gripMat, [0, 0, -0.02], HALF_PI);
    add(new THREE.CylinderGeometry(0.062, 0.062, 0.12, 20), accentMat, [0, 0, 0.02], HALF_PI);
    const grip = add(new THREE.CylinderGeometry(0.044, 0.052, 0.28, 14), gripMat, [0, -0.14, -0.1]);
    grip.rotation.x = -0.34;
    for (let i = 0; i < 4; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.049, 0.006, 6, 18), accentMat);
      ring.rotation.x = HALF_PI;
      ring.position.y = -0.09 + i * 0.05;
      grip.add(ring);
    }

    // Trigger + guard
    this.trigger = add(new THREE.BoxGeometry(0.026, 0.1, 0.032), accentMat, [0, -0.09, -0.02], 0.28);
    const guard = add(new THREE.TorusGeometry(0.06, 0.008, 6, 16, Math.PI), gripMat, [0, -0.08, -0.02]);
    guard.rotation.set(0, HALF_PI, Math.PI);

    // Hose with brass crimp collar
    const hoseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.25, -0.15),
      new THREE.Vector3(0.08, -0.42, -0.26),
      new THREE.Vector3(0.22, -0.62, -0.4),
      new THREE.Vector3(0.4, -0.85, -0.5),
    ]);
    this.hose = add(new THREE.TubeGeometry(hoseCurve, 18, 0.026, 10, false), gripMat, [0, 0, 0]);
    const crimp = add(new THREE.CylinderGeometry(0.032, 0.032, 0.06, 14), brassMat, [0, -0.27, -0.16]);
    crimp.rotation.x = 0.6;

    // Chrome barrel with grip ribs, hex coupling and stepped collar
    add(new THREE.CylinderGeometry(0.028, 0.036, 0.72, 18), steelMat, [0, 0, 0.44], HALF_PI);
    for (let i = 0; i < 3; i++) {
      add(new THREE.TorusGeometry(0.035, 0.007, 6, 18), gripMat, [0, 0, 0.16 + i * 0.035]);
    }
    add(new THREE.CylinderGeometry(0.054, 0.054, 0.11, 6), brassMat, [0, 0, 0.78], HALF_PI);
    add(new THREE.CylinderGeometry(0.044, 0.052, 0.1, 18), brassMat, [0, 0, 0.88], HALF_PI);
    add(new THREE.ConeGeometry(0.044, 0.12, 18), this.tipMat, [0, 0, 0.98], HALF_PI);

    // Turbo rotary head
    const tCone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.058, 0.14, 16),
      new THREE.MeshStandardMaterial({ color: '#dc2626', metalness: 0.5, roughness: 0.28 })
    );
    tCone.rotation.x = HALF_PI;
    this.turboRotor.add(
      tCone,
      new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.022, 0.05), brassMat),
      new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.13, 0.05), brassMat)
    );
    this.turboRotor.position.z = 0.96;
    this.body.add(this.turboRotor);

    // Foam canister with visible soap level
    const jar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.078, 0.092, 0.24, 18),
      new THREE.MeshStandardMaterial({ color: '#e0f2fe', roughness: 0.08, metalness: 0.05, transparent: true, opacity: 0.45 })
    );
    this.foamLiquid = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.084, 0.22, 18),
      new THREE.MeshStandardMaterial({ color: '#7dd3fc', roughness: 0.15, metalness: 0, emissive: '#0c4a6e', emissiveIntensity: 0.25 })
    );
    this.foamLiquid.geometry.translate(0, 0.11, 0);
    this.foamLiquid.position.y = -0.11;
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.045, 0.09, 14), brassMat);
    neck.position.y = 0.15;
    this.foamBottle.add(this.foamLiquid, jar, neck);
    this.foamBottle.position.set(0, -0.16, 0.72);
    this.body.add(this.foamBottle);

    // Lambswool polisher pad
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.03, 24), brassMat);
    plate.rotation.x = HALF_PI;
    const wool = new THREE.Mesh(
      new THREE.CylinderGeometry(0.145, 0.135, 0.065, 28),
      new THREE.MeshStandardMaterial({ color: '#fef3c7', roughness: 0.95, metalness: 0 })
    );
    wool.rotation.x = HALF_PI;
    wool.position.z = 0.045;
    const tuft = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.018, 6, 24), wool.material);
    tuft.position.z = 0.075;
    this.bufferPad.add(plate, wool, tuft);
    this.bufferPad.position.z = 0.99;
    this.body.add(this.bufferPad);

    this.group.add(this.body);
    this.setToolVisibility('water');
  }

  private setToolVisibility(tool: ToolId): void {
    this.turboRotor.visible = tool === 'turbo';
    this.foamBottle.visible = tool === 'foam';
    this.bufferPad.visible = tool === 'polish';
    this.tipMat.color.set(TIP_COLORS[tool]);
  }

  public update(
    camera: THREE.PerspectiveCamera,
    aimPoint: THREE.Vector3,
    isSpraying: boolean,
    tool: ToolId,
    dt: number,
    elapsed: number,
    surgeActive: boolean
  ): THREE.Vector3 {
    if (tool !== this.lastTool) {
      this.lastTool = tool;
      this.swapAnim = 1;
    }
    this.swapAnim = Math.max(0, this.swapAnim - dt * 3.2);
    // Swap attachments at the bottom of the dip so the change is hidden
    if (this.swapAnim < 0.5) this.setToolVisibility(tool);
    if (tool === 'water' && surgeActive) this.tipMat.color.set('#f59e0b');

    // Recoil impulse on trigger pull
    if (isSpraying && !this.wasSpraying) this.kickVel += tool === 'turbo' ? 9 : 6;
    this.wasSpraying = isSpraying;
    [this.kick, this.kickVel] = springStep(this.kick, this.kickVel, isSpraying ? 0.25 : 0, 220, 16, dt);

    camera.getWorldDirection(this.forward);
    this.right.crossVectors(this.forward, camera.up).normalize();
    this.up.crossVectors(this.right, this.forward).normalize();

    const idleBob = Math.sin(elapsed * 2.1) * 0.008 + Math.sin(elapsed * 1.3) * 0.004;
    const tremorF = tool === 'turbo' ? 80 : 48;
    const tremor = isSpraying ? Math.sin(elapsed * tremorF) * 0.006 + Math.sin(elapsed * tremorF * 1.7) * 0.003 : 0;
    const swapDrop = Math.sin(this.swapAnim * Math.PI) * 0.28;
    const aspectFit = Math.min(1, Math.max(0.56, camera.aspect / 1.55));

    this.target
      .copy(camera.position)
      .addScaledVector(this.forward, 1.44 - this.kick * 0.22)
      .addScaledVector(this.right, 0.56 * aspectFit + tremor)
      .addScaledVector(this.up, -0.39 + idleBob - swapDrop + Math.abs(tremor) * 0.5);

    if (!this.initialised) {
      this.pos.copy(this.target);
      this.initialised = true;
    }
    // Slightly under-damped follow: the lance lags and settles with weight
    const k = 320;
    const c = 30;
    this.vel.addScaledVector(this.target.clone().sub(this.pos).multiplyScalar(k).addScaledVector(this.vel, -c), dt);
    this.pos.addScaledVector(this.vel, dt);

    this.group.position.copy(this.pos);
    this.group.lookAt(aimPoint);
    this.body.rotation.set(-this.kick * 0.35, 0, Math.sin(this.swapAnim * Math.PI) * 0.7 + tremor * 2);
    this.group.updateMatrixWorld(true);

    // Trigger squeeze, spin-up/spin-down inertia, foam level, hose sway
    this.triggerPull += ((isSpraying ? 1 : 0) - this.triggerPull) * Math.min(1, dt * 22);
    this.trigger.rotation.x = 0.24 + this.triggerPull * 0.4;
    const rotorTarget = tool === 'turbo' && isSpraying ? 42 : 0;
    this.rotorSpeed += (rotorTarget - this.rotorSpeed) * Math.min(1, dt * (rotorTarget > 0 ? 4 : 1.2));
    this.turboRotor.rotation.z += this.rotorSpeed * dt;
    const padTarget = tool === 'polish' && isSpraying ? 24 : 0;
    this.padSpeed += (padTarget - this.padSpeed) * Math.min(1, dt * (padTarget > 0 ? 5 : 1.5));
    this.bufferPad.rotation.z += this.padSpeed * dt;
    this.foamLevel = tool === 'foam' && isSpraying
      ? Math.max(0.25, this.foamLevel - dt * 0.12)
      : Math.min(1, this.foamLevel + dt * 0.05);
    this.foamLiquid.scale.y = this.foamLevel;
    this.foamLiquid.rotation.z = Math.sin(elapsed * 9) * 0.04 * this.triggerPull;
    this.hose.rotation.z = Math.sin(elapsed * 1.6) * 0.04 + this.vel.x * 0.02;

    return this.tipLocal.clone().applyMatrix4(this.body.matrixWorld);
  }
}
