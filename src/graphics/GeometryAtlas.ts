import * as THREE from 'three';

/**
 * Merges an array of BufferGeometries (each pre-transformed in local part space)
 * into a single non-indexed BufferGeometry whose UVs are packed into distinct
 * non-overlapping atlas cells within [0, 1] x [0, 1].
 *
 * This ensures every sub-component of a multi-piece 3D part can be cleaned
 * independently with zero UV mirroring and only 1 draw call per part!
 */
export function mergeGeometriesWithAtlasUVs(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const count = geometries.length;
  const cols = Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / cols);
  const pad = 0.015;

  const nonIndexed: THREE.BufferGeometry[] = geometries.map((raw) => {
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.getAttribute('normal')) {
      g.computeVertexNormals();
    }
    return g;
  });

  let totalVerts = 0;
  for (const g of nonIndexed) {
    totalVerts += g.getAttribute('position').count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);

  let offset = 0;
  for (let i = 0; i < count; i++) {
    const g = nonIndexed[i];
    const pos = g.getAttribute('position');
    const norm = g.getAttribute('normal');
    const uv = g.getAttribute('uv');

    const col = i % cols;
    const row = Math.floor(i / cols);
    const uMin = col / cols + pad / cols;
    const uSpan = (1 - 2 * pad) / cols;
    const vMin = row / rows + pad / rows;
    const vSpan = (1 - 2 * pad) / rows;

    const vCount = pos.count;
    for (let v = 0; v < vCount; v++) {
      const o3 = (offset + v) * 3;
      const o2 = (offset + v) * 2;
      positions[o3] = pos.getX(v);
      positions[o3 + 1] = pos.getY(v);
      positions[o3 + 2] = pos.getZ(v);

      normals[o3] = norm.getX(v);
      normals[o3 + 1] = norm.getY(v);
      normals[o3 + 2] = norm.getZ(v);

      const rawU = uv ? ((uv.getX(v) % 1) + 1) % 1 : 0.5;
      const rawV = uv ? ((uv.getY(v) % 1) + 1) % 1 : 0.5;
      uvs[o2] = uMin + rawU * uSpan;
      uvs[o2 + 1] = vMin + rawV * vSpan;
    }

    offset += vCount;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

export function placeGeom(
  geom: THREE.BufferGeometry,
  pos?: [number, number, number],
  rot?: [number, number, number],
  scale?: [number, number, number]
): THREE.BufferGeometry {
  const mat = new THREE.Matrix4();
  const p = new THREE.Vector3(...(pos ?? [0, 0, 0]));
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rot ?? [0, 0, 0])));
  const s = new THREE.Vector3(...(scale ?? [1, 1, 1]));
  mat.compose(p, q, s);
  geom.applyMatrix4(mat);
  return geom;
}
