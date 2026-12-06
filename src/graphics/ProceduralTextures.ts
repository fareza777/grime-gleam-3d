import * as THREE from 'three';
import { BAKE_FRAGMENT, BAKE_VERTEX } from './textureBakeShader';

export type MaterialStyle =
  | 'brass'
  | 'bronze'
  | 'copper'
  | 'chrome'
  | 'darkIron'
  | 'crimsonEnamel'
  | 'tealEnamel'
  | 'cobaltCeramic'
  | 'oakWood'
  | 'marble'
  | 'glass'
  | 'rubber'
  | 'benchOak'
  | 'courtyardPlaster'
  | 'stoneTile'
  | 'turntableSteel';

export interface PBRTextureSet {
  map: THREE.Texture;
  bumpMap: THREE.Texture;
  roughnessMap: THREE.Texture;
}

const enum Kind {
  Metal = 0,
  Cast = 1,
  Enamel = 2,
  Ceramic = 3,
  Wood = 4,
  Marble = 5,
  Plaster = 6,
  Stone = 7,
  Turntable = 8,
  Rubber = 9,
  Glass = 10,
}

interface Recipe {
  kind: Kind;
  size: number;
  repeat: number;
  param?: number;
  colors?: [string, string?, string?, string?];
}

const RECIPES: Record<MaterialStyle, Recipe> = {
  brass: { kind: Kind.Metal, size: 512, repeat: 1, param: 1, colors: ['#c58f2c', '#f6d983', '#6b4a18'] },
  bronze: { kind: Kind.Cast, size: 512, repeat: 1, colors: ['#7d4721', '#cf9358', '#3c6b55'] },
  copper: { kind: Kind.Metal, size: 512, repeat: 1, param: 0, colors: ['#a9502a', '#f2a275', '#5c2412'] },
  chrome: { kind: Kind.Metal, size: 256, repeat: 1, param: 0, colors: ['#c3ccd6', '#fbfdff', '#8e98a4'] },
  darkIron: { kind: Kind.Cast, size: 256, repeat: 1, colors: ['#262b32', '#4f5862', '#6b3a22'] },
  crimsonEnamel: { kind: Kind.Enamel, size: 512, repeat: 1, colors: ['#9c141d', '#d93434', '#f8e6be', '#d99d30'] },
  tealEnamel: { kind: Kind.Enamel, size: 512, repeat: 1, colors: ['#0d5b66', '#22a0ad', '#f2cf78', '#f6ecd0'] },
  cobaltCeramic: { kind: Kind.Ceramic, size: 1024, repeat: 1 },
  oakWood: { kind: Kind.Wood, size: 512, repeat: 1, param: 1, colors: ['#a8713f', '#5c3519'] },
  benchOak: { kind: Kind.Wood, size: 1024, repeat: 2, param: 4, colors: ['#bb8550', '#6e4321'] },
  marble: { kind: Kind.Marble, size: 512, repeat: 1 },
  glass: { kind: Kind.Glass, size: 128, repeat: 1 },
  rubber: { kind: Kind.Rubber, size: 256, repeat: 1 },
  courtyardPlaster: { kind: Kind.Plaster, size: 1024, repeat: 3 },
  stoneTile: { kind: Kind.Stone, size: 1024, repeat: 6 },
  turntableSteel: { kind: Kind.Turntable, size: 1024, repeat: 1 },
};

interface Baker {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.Camera;
  material: THREE.ShaderMaterial;
}

let baker: Baker | null = null;
const textureSetCache = new Map<MaterialStyle, PBRTextureSet>();

/** Must be called once with the game renderer before any texture is requested. */
export function initTextureBaker(renderer: THREE.WebGLRenderer): void {
  const material = new THREE.ShaderMaterial({
    vertexShader: BAKE_VERTEX,
    fragmentShader: BAKE_FRAGMENT,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uKind: { value: 0 },
      uChannel: { value: 0 },
      uSeed: { value: 0 },
      uParam: { value: 0 },
      uA: { value: new THREE.Color() },
      uB: { value: new THREE.Color() },
      uC: { value: new THREE.Color() },
      uD: { value: new THREE.Color() },
    },
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);
  baker = { renderer, scene, camera: new THREE.Camera(), material };
}

/** Raw sRGB components (no colour management), as the bake shader expects. */
function setRaw(target: THREE.Color, hex: string | undefined): void {
  const n = parseInt((hex ?? '#808080').slice(1), 16);
  target.setRGB(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, THREE.LinearSRGBColorSpace);
}

function bake(style: MaterialStyle, recipe: Recipe): PBRTextureSet {
  if (!baker) throw new Error('initTextureBaker() must run before getPBRTextures()');
  const { renderer, scene, camera, material } = baker;
  const u = material.uniforms;
  u.uKind.value = recipe.kind;
  u.uParam.value = recipe.param ?? 0;
  u.uSeed.value = style.length * 41.3 + style.charCodeAt(0) * 1.93 + style.charCodeAt(1) * 0.71;
  const c = recipe.colors ?? ['#808080'];
  setRaw(u.uA.value, c[0]);
  setRaw(u.uB.value, c[1]);
  setRaw(u.uC.value, c[2]);
  setRaw(u.uD.value, c[3]);

  const prevTarget = renderer.getRenderTarget();
  const maxAniso = Math.min(2, renderer.capabilities.getMaxAnisotropy());

  const makeTarget = (channel: number): THREE.Texture => {
    // Cap mobile GPU texture resolution (512px color, 256px bump/roughness) for 4x lower VRAM & bandwidth
    const texSize = channel === 0 ? Math.min(512, recipe.size) : Math.min(256, recipe.size);
    const rt = new THREE.WebGLRenderTarget(texSize, texSize, {
      depthBuffer: false,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.RepeatWrapping,
      anisotropy: maxAniso,
      colorSpace: channel === 0 ? THREE.SRGBColorSpace : THREE.NoColorSpace,
    });
    u.uChannel.value = channel;
    renderer.setRenderTarget(rt);
    renderer.render(scene, camera);
    rt.texture.repeat.set(recipe.repeat, recipe.repeat);
    return rt.texture;
  };

  const set: PBRTextureSet = {
    map: makeTarget(0),
    bumpMap: makeTarget(1),
    roughnessMap: makeTarget(2),
  };
  renderer.setRenderTarget(prevTarget);
  return set;
}

export function getPBRTextures(style: MaterialStyle): PBRTextureSet {
  const cached = textureSetCache.get(style);
  if (cached) return cached;
  const set = bake(style, RECIPES[style]);
  textureSetCache.set(style, set);
  return set;
}
