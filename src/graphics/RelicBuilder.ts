import * as THREE from 'three';
import { RelicDef } from '../game/types';
import { CleanablePart } from './CleanablePart';
import { mergeGeometriesWithAtlasUVs, placeGeom } from './GeometryAtlas';
import { getPBRTextures, MaterialStyle } from './ProceduralTextures';

export interface BuiltRelic {
  group: THREE.Group;
  parts: CleanablePart[];
  radius: number;
  centerY: number;
}

function makeLathe(points: Array<[number, number]>, segments = 32): THREE.BufferGeometry {
  const pts = points.map(([r, y]) => new THREE.Vector2(Math.max(0.002, r), y));
  return new THREE.LatheGeometry(pts, segments);
}

function makeCurvedTube(
  points: Array<[number, number, number]>,
  radius: number,
  tubularSegments = 26,
  radialSegments = 12
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  return new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, false);
}

function makeRivetRing(
  count: number,
  ringRadius: number,
  y: number,
  rivetRadius = 0.024
): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i * Math.PI * 2) / count;
    out.push(
      placeGeom(new THREE.SphereGeometry(rivetRadius, 8, 6), [
        Math.cos(a) * ringRadius,
        y,
        Math.sin(a) * ringRadius,
      ])
    );
  }
  return out;
}

export function buildRelic(def: RelicDef): BuiltRelic {
  const group = new THREE.Group();
  const parts: CleanablePart[] = [];

  const addPart = (
    id: string,
    name: string,
    geoms: THREE.BufferGeometry[],
    materialStyle: MaterialStyle,
    surfaceType: 'metal' | 'ceramic' | 'stone' | 'wood' | 'glass' | 'rubber',
    metalness: number,
    roughness: number,
    seedOffset: number,
    extra?: { opacity?: number; transparent?: boolean; mudScale?: number; rustScale?: number; bumpScale?: number }
  ) => {
    const merged = geoms.length === 1 ? geoms[0] : mergeGeometriesWithAtlasUVs(geoms);
    const part = new CleanablePart({
      id: `${def.id}-${id}`,
      name,
      geometry: merged,
      materialStyle,
      surfaceType,
      metalness,
      roughness,
      mudIntensity: Math.min(1, def.mudIntensity * (extra?.mudScale ?? 1)),
      rustIntensity: Math.min(1, def.rustIntensity * (extra?.rustScale ?? 1)),
      rustType: def.rustType,
      opacity: extra?.opacity,
      transparent: extra?.transparent,
      bumpScale: extra?.bumpScale,
      seedOffset,
    });
    group.add(part.mesh);
    parts.push(part);
  };

  switch (def.id) {
    case 'brass-lantern': {
      // Decorative interior oil burner & wick core (non-cleanable gleaming detail visible inside the glass!)
      const brassPbr = getPBRTextures('brass');
      const innerBurner = new THREE.Mesh(
        makeLathe(
          [
            [0.01, 0.42],
            [0.24, 0.42],
            [0.22, 0.56],
            [0.14, 0.66],
            [0.12, 0.78],
            [0.04, 0.80],
            [0.035, 0.90],
            [0.005, 0.91],
          ],
          20
        ),
        new THREE.MeshStandardMaterial({
          map: brassPbr.map,
          metalness: 0.92,
          roughness: 0.22,
        })
      );
      group.add(innerBurner);

      // 1. Stepped Riveted Brass Reservoir Base + Side Fuel Cap
      const baseGeoms: THREE.BufferGeometry[] = [
        makeLathe(
          [
            [0.01, 0.0],
            [0.64, 0.0],
            [0.67, 0.05],
            [0.65, 0.11],
            [0.57, 0.15],
            [0.56, 0.20],
            [0.54, 0.36],
            [0.58, 0.40],
            [0.48, 0.45],
            [0.01, 0.45],
          ],
          32
        ),
        placeGeom(new THREE.TorusGeometry(0.565, 0.024, 10, 32), [0, 0.16, 0], [Math.PI / 2, 0, 0]),
        placeGeom(new THREE.TorusGeometry(0.555, 0.022, 10, 32), [0, 0.39, 0], [Math.PI / 2, 0, 0]),
        // Side brass oil filler spout & knurled cap
        placeGeom(new THREE.CylinderGeometry(0.065, 0.075, 0.14, 14), [0.54, 0.30, 0.18], [0, 0, -0.55]),
        ...makeRivetRing(10, 0.56, 0.28, 0.022),
      ];
      addPart('base', 'Riveted Brass Base', baseGeoms, 'brass', 'metal', 0.90, 0.22, 1, {
        rustScale: 0.35,
      });

      // 2. Sculpted Translucent Crystal Glass Chimney (reveals inner brass oil burner!)
      const globeGeom = makeLathe(
        [
          [0.34, 0.44],
          [0.40, 0.54],
          [0.45, 0.72],
          [0.46, 0.90],
          [0.43, 1.10],
          [0.37, 1.24],
          [0.32, 1.30],
        ],
        36
      );
      addPart('globe', 'Glass Chimney', [globeGeom], 'glass', 'glass', 0.18, 0.09, 2, {
        transparent: true,
        opacity: 0.78,
        mudScale: 0.96,
        bumpScale: 0.008,
      });

      // 3. Protective 6-Rib Forged Guard Cage with Mounting Collars
      const cageGeoms: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI * 2) / 6 + Math.PI / 6;
        const rMid = 0.52;
        const rEnd = 0.49;
        cageGeoms.push(
          makeCurvedTube(
            [
              [Math.cos(a) * rEnd, 0.41, Math.sin(a) * rEnd],
              [Math.cos(a) * rMid, 0.66, Math.sin(a) * rMid],
              [Math.cos(a) * rMid, 1.06, Math.sin(a) * rMid],
              [Math.cos(a) * rEnd, 1.32, Math.sin(a) * rEnd],
            ],
            0.028,
            16,
            8
          )
        );
        // Bottom & top mounting lugs
        cageGeoms.push(
          placeGeom(new THREE.CylinderGeometry(0.044, 0.044, 0.06, 10), [
            Math.cos(a) * rEnd,
            0.44,
            Math.sin(a) * rEnd,
          ]),
          placeGeom(new THREE.CylinderGeometry(0.044, 0.044, 0.06, 10), [
            Math.cos(a) * rEnd,
            1.28,
            Math.sin(a) * rEnd,
          ])
        );
      }
      cageGeoms.push(
        placeGeom(new THREE.TorusGeometry(0.515, 0.024, 10, 36), [0, 0.68, 0], [Math.PI / 2, 0, 0]),
        placeGeom(new THREE.TorusGeometry(0.515, 0.024, 10, 36), [0, 1.04, 0], [Math.PI / 2, 0, 0])
      );
      addPart('cage', 'Forged Guard Cage', cageGeoms, 'bronze', 'metal', 0.88, 0.25, 3);

      // 4. Tiered Ventilated Chimney Crown & Bail Ring
      const capGeoms: THREE.BufferGeometry[] = [
        makeLathe(
          [
            [0.52, 1.28],
            [0.61, 1.32],
            [0.60, 1.37],
            [0.49, 1.46],
            [0.36, 1.56],
            [0.27, 1.60],
            [0.28, 1.72],
            [0.32, 1.75],
            [0.24, 1.82],
            [0.14, 1.88],
            [0.01, 1.90],
          ],
          32
        ),
        placeGeom(new THREE.TorusGeometry(0.59, 0.022, 10, 36), [0, 1.34, 0], [Math.PI / 2, 0, 0]),
        ...makeRivetRing(10, 0.44, 1.49, 0.02),
        // Hinged bail brackets & heavy carry ring
        placeGeom(new THREE.CylinderGeometry(0.055, 0.055, 0.10, 12), [-0.15, 1.84, 0], [0, 0, Math.PI / 2]),
        placeGeom(new THREE.CylinderGeometry(0.055, 0.055, 0.10, 12), [0.15, 1.84, 0], [0, 0, Math.PI / 2]),
        placeGeom(new THREE.TorusGeometry(0.18, 0.034, 12, 28), [0, 2.02, 0], [0, 0, 0]),
      ];
      addPart('cap', 'Chimney Crown & Ring', capGeoms, 'brass', 'metal', 0.90, 0.20, 4);
      break;
    }

    case 'vintage-kettle': {
      // 1. Cast Iron Ornate Trivet Stand
      const standGeoms: THREE.BufferGeometry[] = [
        placeGeom(new THREE.TorusGeometry(0.58, 0.055, 12, 32), [0, 0.15, 0], [Math.PI / 2, 0, 0]),
        placeGeom(new THREE.TorusGeometry(0.32, 0.032, 10, 24), [0, 0.15, 0], [Math.PI / 2, 0, 0]),
      ];
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + Math.PI / 4;
        standGeoms.push(
          placeGeom(new THREE.CylinderGeometry(0.055, 0.08, 0.20, 12), [
            Math.cos(a) * 0.56,
            0.10,
            Math.sin(a) * 0.56,
          ]),
          placeGeom(new THREE.BoxGeometry(0.55, 0.04, 0.05), [Math.cos(a) * 0.28, 0.15, Math.sin(a) * 0.28], [0, -a, 0])
        );
      }
      addPart('stand', 'Forged Iron Trivet', standGeoms, 'darkIron', 'metal', 0.78, 0.38, 11);

      // 2. Ribbed Crimson Enamel Kettle Body
      const bodyGeoms: THREE.BufferGeometry[] = [
        makeLathe(
          [
            [0.01, 0.19],
            [0.62, 0.19],
            [0.75, 0.34],
            [0.77, 0.48],
            [0.73, 0.66],
            [0.57, 0.96],
            [0.37, 1.13],
            [0.42, 1.19],
            [0.34, 1.20],
          ],
          36
        ),
        placeGeom(new THREE.TorusGeometry(0.74, 0.022, 10, 36), [0, 0.48, 0], [Math.PI / 2, 0, 0]),
      ];
      addPart('body', 'Crimson Enamel Body', bodyGeoms, 'crimsonEnamel', 'ceramic', 0.24, 0.16, 12);

      // 3. Gooseneck Hammered Copper Spout with Flared Collar & Solid Inner Bore
      const spoutCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.54, 0.45, 0),
        new THREE.Vector3(0.88, 0.58, 0),
        new THREE.Vector3(1.04, 0.94, 0),
        new THREE.Vector3(1.15, 1.20, 0),
      ]);
      const basePos = spoutCurve.getPoint(0.14);
      const baseTan = spoutCurve.getTangent(0.14).normalize();
      const baseEuler = new THREE.Euler().setFromQuaternion(
        new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), baseTan)
      );
      const tipPos = spoutCurve.getPoint(1);
      const tipTan = spoutCurve.getTangent(1).normalize();
      const tipEuler = new THREE.Euler().setFromQuaternion(
        new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), tipTan)
      );
      const throatPos = spoutCurve.getPoint(0.32);
      const throatTan = spoutCurve.getTangent(0.32).normalize();
      const throatEuler = new THREE.Euler().setFromQuaternion(
        new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), throatTan)
      );

      // Solid dark-copper interior sleeve ("selongsong") + inner throat baffle so spout is never see-through
      const innerSpoutMat = new THREE.MeshStandardMaterial({
        color: 0x3a2013,
        metalness: 0.72,
        roughness: 0.48,
        side: THREE.BackSide,
      });
      const innerSpoutWall = new THREE.Mesh(
        new THREE.TubeGeometry(spoutCurve, 24, 0.076, 16, false),
        innerSpoutMat
      );
      group.add(innerSpoutWall);

      const throatPlug = new THREE.Mesh(
        placeGeom(
          new THREE.CircleGeometry(0.082, 16),
          [throatPos.x, throatPos.y, throatPos.z],
          [throatEuler.x, throatEuler.y, throatEuler.z]
        ),
        new THREE.MeshStandardMaterial({
          color: 0x1a0e08,
          metalness: 0.35,
          roughness: 0.85,
          side: THREE.DoubleSide,
        })
      );
      group.add(throatPlug);

      const spoutGeoms: THREE.BufferGeometry[] = [
        new THREE.TubeGeometry(spoutCurve, 28, 0.092, 18, false),
        placeGeom(
          new THREE.TorusGeometry(0.102, 0.024, 10, 22),
          [basePos.x, basePos.y, basePos.z],
          [baseEuler.x, baseEuler.y, baseEuler.z]
        ),
        placeGeom(
          new THREE.TorusGeometry(0.084, 0.018, 12, 24),
          [tipPos.x, tipPos.y, tipPos.z],
          [tipEuler.x, tipEuler.y, tipEuler.z]
        ),
      ];
      addPart('spout', 'Copper Gooseneck Spout', spoutGeoms, 'copper', 'metal', 0.90, 0.20, 13);

      // 4. Stepped Brass Lid & Turned Finial Knob
      const lidGeom = makeLathe(
        [
          [0.39, 1.18],
          [0.35, 1.28],
          [0.20, 1.34],
          [0.06, 1.38],
          [0.12, 1.46],
          [0.10, 1.54],
          [0.01, 1.56],
        ],
        28
      );
      addPart('lid', 'Brass Lid & Finial', [lidGeom], 'brass', 'metal', 0.90, 0.18, 14);

      // 5. Riveted Brass Arch Handle & Turned Oak Grip
      const handleMetal = makeCurvedTube(
        [
          [-0.44, 0.98, 0],
          [-0.60, 1.48, 0],
          [-0.25, 1.74, 0],
          [0.25, 1.74, 0],
          [0.60, 1.48, 0],
          [0.44, 0.98, 0],
        ],
        0.042,
        30,
        12
      );
      const grip = placeGeom(
        makeLathe(
          [
            [0.06, -0.28],
            [0.09, -0.20],
            [0.095, 0.0],
            [0.09, 0.20],
            [0.06, 0.28],
          ],
          18
        ),
        [0, 1.74, 0],
        [0, 0, Math.PI / 2]
      );
      addPart('handle', 'Oak & Brass Handle', [handleMetal, grip], 'oakWood', 'wood', 0.14, 0.52, 15);
      break;
    }

    case 'terracotta-amphora': {
      // 1. Fluted Marble Pedestal Foot
      const pedGeoms: THREE.BufferGeometry[] = [
        makeLathe(
          [
            [0.01, 0.0],
            [0.58, 0.0],
            [0.56, 0.10],
            [0.46, 0.16],
            [0.36, 0.28],
            [0.34, 0.38],
            [0.44, 0.44],
          ],
          28
        ),
        placeGeom(new THREE.TorusGeometry(0.46, 0.032, 10, 28), [0, 0.15, 0], [Math.PI / 2, 0, 0]),
      ];
      addPart('pedestal', 'Carved Marble Foot', pedGeoms, 'marble', 'stone', 0.08, 0.36, 21);

      // 2. Ornate Glazed Cobalt Ceramic Vessel
      const vaseGeom = makeLathe(
        [
          [0.36, 0.42],
          [0.56, 0.64],
          [0.70, 0.96],
          [0.68, 1.18],
          [0.54, 1.40],
          [0.32, 1.58],
          [0.28, 1.76],
        ],
        36
      );
      addPart('vase', 'Cobalt Glazed Body', [vaseGeom], 'cobaltCeramic', 'ceramic', 0.14, 0.15, 22);

      // 3. Twin Sweeping Scroll Handles with Brass Rosettes
      const leftH = makeCurvedTube(
        [
          [-0.56, 1.24, 0],
          [-0.88, 1.44, 0],
          [-0.80, 1.78, 0],
          [-0.32, 1.79, 0],
        ],
        0.068,
        26,
        14
      );
      const rightH = makeCurvedTube(
        [
          [0.56, 1.24, 0],
          [0.88, 1.44, 0],
          [0.80, 1.78, 0],
          [0.32, 1.79, 0],
        ],
        0.068,
        26,
        14
      );
      addPart(
        'handles',
        'Twin Scroll Handles',
        [
          leftH,
          rightH,
          placeGeom(new THREE.SphereGeometry(0.095, 12, 10), [-0.56, 1.24, 0]),
          placeGeom(new THREE.SphereGeometry(0.095, 12, 10), [0.56, 1.24, 0]),
        ],
        'brass',
        'metal',
        0.88,
        0.22,
        23
      );

      // 4. Flared Brass-Trimmed Crown Rim + Dark Ceramic Interior Throat
      const amphoraThroat = new THREE.Mesh(
        makeLathe(
          [
            [0.27, 1.86],
            [0.24, 1.56],
            [0.01, 1.48],
          ],
          24
        ),
        new THREE.MeshStandardMaterial({
          color: 0x161c26,
          metalness: 0.12,
          roughness: 0.72,
          side: THREE.DoubleSide,
        })
      );
      group.add(amphoraThroat);

      const rimGeoms: THREE.BufferGeometry[] = [
        makeLathe(
          [
            [0.28, 1.74],
            [0.48, 1.88],
            [0.50, 1.98],
            [0.36, 2.00],
            [0.26, 1.84],
          ],
          32
        ),
        placeGeom(new THREE.TorusGeometry(0.49, 0.026, 10, 32), [0, 1.94, 0], [Math.PI / 2, 0, 0]),
      ];
      addPart('rim', 'Flared Brass Rim', rimGeoms, 'brass', 'metal', 0.90, 0.20, 24);
      break;
    }

    case 'bronze-cannon': {
      // 1. Stepped Heavy Oak Naval Carriage with Iron Bolts
      const carriageGeoms: THREE.BufferGeometry[] = [
        placeGeom(new THREE.BoxGeometry(0.18, 0.56, 1.50), [-0.42, 0.44, 0.05]),
        placeGeom(new THREE.BoxGeometry(0.18, 0.56, 1.50), [0.42, 0.44, 0.05]),
        placeGeom(new THREE.BoxGeometry(0.18, 0.16, 0.55), [-0.42, 0.78, 0.34]),
        placeGeom(new THREE.BoxGeometry(0.18, 0.16, 0.55), [0.42, 0.78, 0.34]),
        placeGeom(new THREE.BoxGeometry(0.96, 0.18, 1.40), [0, 0.26, 0.05]),
        placeGeom(new THREE.BoxGeometry(0.76, 0.30, 0.36), [0, 0.45, -0.35]),
      ];
      addPart('carriage', 'Oak Gun Carriage', carriageGeoms, 'oakWood', 'wood', 0.10, 0.62, 31);

      // 2. Four Banded Iron Truck Wheels & Axles
      const wheelGeoms: THREE.BufferGeometry[] = [
        placeGeom(new THREE.CylinderGeometry(0.085, 0.085, 1.30, 14), [0, 0.22, 0.48], [0, 0, Math.PI / 2]),
        placeGeom(new THREE.CylinderGeometry(0.085, 0.085, 1.30, 14), [0, 0.22, -0.44], [0, 0, Math.PI / 2]),
      ];
      const wheelCoords: Array<[number, number, number]> = [
        [-0.58, 0.22, 0.48],
        [0.58, 0.22, 0.48],
        [-0.58, 0.22, -0.44],
        [0.58, 0.22, -0.44],
      ];
      for (const [x, y, z] of wheelCoords) {
        wheelGeoms.push(
          placeGeom(new THREE.CylinderGeometry(0.23, 0.23, 0.14, 22), [x, y, z], [0, 0, Math.PI / 2]),
          placeGeom(new THREE.CylinderGeometry(0.09, 0.09, 0.19, 12), [x, y, z], [0, 0, Math.PI / 2])
        );
      }
      addPart('wheels', 'Iron Truck Wheels', wheelGeoms, 'darkIron', 'metal', 0.82, 0.34, 32);

      // 3. Tapered Cast Bronze Barrel with Cascabel Knob
      const barrelLathe = makeLathe(
        [
          [0.01, -0.96],
          [0.14, -0.92],
          [0.18, -0.82],
          [0.11, -0.73],
          [0.33, -0.68],
          [0.35, -0.58],
          [0.30, -0.20],
          [0.24, 0.46],
          [0.21, 0.88],
          [0.27, 0.96],
          [0.27, 1.08],
          [0.14, 1.08],
          [0.13, 0.84],
        ],
        32
      );
      const barrel = placeGeom(barrelLathe, [0, 0.94, 0.06], [Math.PI / 2 - 0.14, 0, 0]);
      addPart('barrel', 'Cast Bronze Barrel', [barrel], 'bronze', 'metal', 0.90, 0.22, 33);

      // Dark solid interior bore sleeve so muzzle is never see-through
      const cannonBore = new THREE.Mesh(
        placeGeom(
          makeLathe(
            [
              [0.136, 1.07],
              [0.128, 0.56],
              [0.01, 0.52],
            ],
            24
          ),
          [0, 0.94, 0.06],
          [Math.PI / 2 - 0.14, 0, 0]
        ),
        new THREE.MeshStandardMaterial({
          color: 0x161311,
          metalness: 0.45,
          roughness: 0.85,
          side: THREE.DoubleSide,
        })
      );
      group.add(cannonBore);

      // 4. Decorative Brass Reinforcing Bands, Lifting Dolphins & Trunnions
      const bandGeoms: THREE.BufferGeometry[] = [
        placeGeom(new THREE.TorusGeometry(0.325, 0.038, 12, 28), [0, 0.87, -0.42], [-0.14, 0, 0]),
        placeGeom(new THREE.TorusGeometry(0.285, 0.036, 12, 28), [0, 0.94, 0.05], [-0.14, 0, 0]),
        placeGeom(new THREE.TorusGeometry(0.235, 0.034, 12, 28), [0, 1.02, 0.62], [-0.14, 0, 0]),
        placeGeom(new THREE.CylinderGeometry(0.09, 0.09, 1.06, 14), [0, 0.90, 0.02], [0, 0, Math.PI / 2]),
        placeGeom(new THREE.TorusGeometry(0.08, 0.024, 8, 16), [-0.13, 1.18, 0.06], [0, Math.PI / 2, 0]),
        placeGeom(new THREE.TorusGeometry(0.08, 0.024, 8, 16), [0.13, 1.18, 0.06], [0, Math.PI / 2, 0]),
      ];
      addPart('bands', 'Brass Sighting Bands', bandGeoms, 'brass', 'metal', 0.92, 0.16, 34);
      break;
    }

    case 'classic-wheel': {
      // 1. Deep-Treaded Tire
      const tire = placeGeom(new THREE.TorusGeometry(0.84, 0.26, 24, 42), [0, 1.12, 0]);
      addPart('tire', 'Treaded Rally Tire', [tire], 'rubber', 'rubber', 0.06, 0.78, 41, { bumpScale: 0.035 });

      // 2. Mirror Chrome Rim Barrel + Lip Rivets
      const rimGeoms: THREE.BufferGeometry[] = [
        placeGeom(new THREE.TorusGeometry(0.60, 0.092, 18, 40), [0, 1.12, 0]),
        placeGeom(new THREE.CylinderGeometry(0.58, 0.58, 0.36, 36, 1, true), [0, 1.12, 0], [Math.PI / 2, 0, 0]),
      ];
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI * 2) / 16;
        rimGeoms.push(
          placeGeom(new THREE.SphereGeometry(0.022, 8, 6), [
            Math.cos(a) * 0.56,
            1.12 + Math.sin(a) * 0.56,
            0.09,
          ])
        );
      }
      addPart('rim', 'Chrome Rim Barrel', rimGeoms, 'chrome', 'metal', 0.96, 0.12, 42);

      // Solid inner rim liner so looking between spokes never sees through the barrel
      const innerRimLiner = new THREE.Mesh(
        placeGeom(
          new THREE.CylinderGeometry(0.568, 0.568, 0.35, 32, 1, true),
          [0, 1.12, 0],
          [Math.PI / 2, 0, 0]
        ),
        new THREE.MeshStandardMaterial({
          color: 0x262a32,
          metalness: 0.72,
          roughness: 0.44,
          side: THREE.BackSide,
        })
      );
      group.add(innerRimLiner);

      // 3. 8 Sculpted Rally Alloy Spokes
      const spokeGeoms: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI * 2) / 8;
        spokeGeoms.push(
          placeGeom(
            new THREE.BoxGeometry(0.11, 0.52, 0.14),
            [Math.cos(a) * 0.34, 1.12 + Math.sin(a) * 0.34, 0.05],
            [0, 0, a - Math.PI / 2]
          )
        );
      }
      addPart('spokes', 'Alloy Rally Spokes', spokeGeoms, 'tealEnamel', 'metal', 0.80, 0.20, 43);

      // 4. Center Brass Knock-Off Hub & Hex Lug Nuts
      const hubGeoms: THREE.BufferGeometry[] = [
        placeGeom(new THREE.CylinderGeometry(0.22, 0.26, 0.24, 24), [0, 1.12, 0.08], [Math.PI / 2, 0, 0]),
        placeGeom(new THREE.BoxGeometry(0.32, 0.06, 0.07), [0, 1.12, 0.21]),
      ];
      for (let i = 0; i < 5; i++) {
        const a = (i * Math.PI * 2) / 5;
        hubGeoms.push(
          placeGeom(
            new THREE.CylinderGeometry(0.038, 0.038, 0.12, 6),
            [Math.cos(a) * 0.14, 1.12 + Math.sin(a) * 0.14, 0.18],
            [Math.PI / 2, 0, 0]
          )
        );
      }
      addPart('hubcap', 'Brass Center Hub', hubGeoms, 'brass', 'metal', 0.94, 0.14, 44);

      // 5. Steel Display Cradle
      const standGeoms: THREE.BufferGeometry[] = [
        placeGeom(new THREE.BoxGeometry(1.18, 0.12, 0.68), [0, 0.06, 0]),
        placeGeom(new THREE.BoxGeometry(0.16, 0.34, 0.52), [-0.46, 0.24, 0], [0, 0, -0.35]),
        placeGeom(new THREE.BoxGeometry(0.16, 0.34, 0.52), [0.46, 0.24, 0], [0, 0, 0.35]),
      ];
      addPart('cradle', 'Steel Display Cradle', standGeoms, 'darkIron', 'metal', 0.76, 0.34, 45);
      break;
    }

    case 'iron-anchor': {
      // 1. Heavy Curved Fluke Arms & Faceted Spade Tips
      const armsTube = makeCurvedTube(
        [
          [-0.92, 0.72, 0],
          [-0.64, 0.26, 0],
          [0, 0.12, 0],
          [0.64, 0.26, 0],
          [0.92, 0.72, 0],
        ],
        0.105,
        32,
        14
      );
      const leftSpade = placeGeom(new THREE.ConeGeometry(0.23, 0.44, 4), [-0.94, 0.80, 0], [0, Math.PI / 4, 0.42]);
      const rightSpade = placeGeom(new THREE.ConeGeometry(0.23, 0.44, 4), [0.94, 0.80, 0], [0, Math.PI / 4, -0.42]);
      addPart('flukes', 'Forged Fluke Arms', [armsTube, leftSpade, rightSpade], 'darkIron', 'metal', 0.84, 0.30, 51);

      // 2. Central Tapered Shank & Crown Collar
      const shankGeoms: THREE.BufferGeometry[] = [
        placeGeom(new THREE.CylinderGeometry(0.10, 0.16, 1.72, 18), [0, 0.96, 0]),
        placeGeom(new THREE.SphereGeometry(0.18, 18, 14), [0, 0.16, 0]),
        placeGeom(new THREE.TorusGeometry(0.145, 0.028, 10, 22), [0, 0.95, 0], [Math.PI / 2, 0, 0]),
      ];
      addPart('shank', 'Central Iron Shank', shankGeoms, 'bronze', 'metal', 0.88, 0.26, 52);

      // 3. Timber Cross-Stock with Bolted Iron Straps
      const stockGeoms: THREE.BufferGeometry[] = [
        placeGeom(new THREE.BoxGeometry(1.58, 0.22, 0.24), [0, 1.58, 0]),
        placeGeom(new THREE.BoxGeometry(0.09, 0.26, 0.28), [-0.54, 1.58, 0]),
        placeGeom(new THREE.BoxGeometry(0.09, 0.26, 0.28), [0.54, 1.58, 0]),
        placeGeom(new THREE.BoxGeometry(0.09, 0.26, 0.28), [-0.22, 1.58, 0]),
        placeGeom(new THREE.BoxGeometry(0.09, 0.26, 0.28), [0.22, 1.58, 0]),
      ];
      addPart('stock', 'Oak Cross-Stock', stockGeoms, 'oakWood', 'wood', 0.12, 0.56, 53);

      // 4. Heavy Brass Mooring Ring & Shackle
      const ringGeoms: THREE.BufferGeometry[] = [
        placeGeom(new THREE.TorusGeometry(0.24, 0.056, 14, 30), [0, 1.98, 0]),
        placeGeom(new THREE.CylinderGeometry(0.135, 0.135, 0.20, 16), [0, 1.76, 0]),
      ];
      addPart('shackle', 'Brass Mooring Ring', ringGeoms, 'brass', 'metal', 0.92, 0.16, 54);
      break;
    }

    case 'brass-astrolabe': {
      // 1. Stepped Carrara Marble Pedestal
      const standGeoms: THREE.BufferGeometry[] = [
        makeLathe(
          [
            [0.01, 0.0],
            [0.66, 0.0],
            [0.64, 0.10],
            [0.50, 0.16],
            [0.45, 0.24],
            [0.24, 0.30],
            [0.22, 0.44],
            [0.32, 0.50],
          ],
          32
        ),
        placeGeom(new THREE.TorusGeometry(0.50, 0.025, 10, 32), [0, 0.16, 0], [Math.PI / 2, 0, 0]),
      ];
      addPart('pedestal', 'Marble Pedestal', standGeoms, 'marble', 'stone', 0.08, 0.28, 61);

      // 2. Outer Graduated Brass Meridian Ring
      const outerGeoms: THREE.BufferGeometry[] = [
        placeGeom(new THREE.TorusGeometry(0.76, 0.075, 18, 44), [0, 1.24, 0]),
        placeGeom(new THREE.TorusGeometry(0.64, 0.036, 12, 40), [0, 1.24, 0]),
      ];
      addPart('meridian', 'Meridian Brass Ring', outerGeoms, 'brass', 'metal', 0.94, 0.15, 62);

      // 3. Tilted Ecliptic & Celestial Armillary Rings
      const eclipticGeoms: THREE.BufferGeometry[] = [
        placeGeom(new THREE.TorusGeometry(0.56, 0.042, 14, 40), [0, 1.24, 0], [0.42, 0.55, 0]),
        placeGeom(new THREE.TorusGeometry(0.46, 0.035, 12, 36), [0, 1.24, 0], [-0.52, -0.40, 0.3]),
        placeGeom(new THREE.TorusGeometry(0.32, 0.028, 12, 32), [0, 1.24, 0], [Math.PI / 2, 0, 0]),
      ];
      addPart('ecliptic', 'Celestial Armillary Rings', eclipticGeoms, 'copper', 'metal', 0.92, 0.17, 63);

      // 4. Sighting Alidade & Central Axis Sphere
      const alidadeGeoms: THREE.BufferGeometry[] = [
        placeGeom(new THREE.BoxGeometry(1.42, 0.08, 0.06), [0, 1.24, 0], [0, 0, 0.52]),
        placeGeom(new THREE.SphereGeometry(0.145, 22, 18), [0, 1.24, 0]),
        placeGeom(new THREE.CylinderGeometry(0.035, 0.035, 1.48, 12), [0, 1.24, 0], [0, 0, -0.45]),
      ];
      addPart('alidade', 'Engraved Alidade & Core', alidadeGeoms, 'chrome', 'metal', 0.95, 0.13, 64);

      // 5. Crown Throne & Finial Suspension Ring
      const crownGeoms: THREE.BufferGeometry[] = [
        placeGeom(new THREE.ConeGeometry(0.22, 0.26, 8), [0, 2.08, 0]),
        placeGeom(new THREE.TorusGeometry(0.14, 0.034, 12, 28), [0, 2.26, 0]),
      ];
      addPart('crown', 'Throne & Finial Ring', crownGeoms, 'brass', 'metal', 0.94, 0.16, 65);
      break;
    }

    case 'steam-locomotive':
    default: {
      // 1. Iron Chassis, Buffers & Cowcatcher
      const chassisGeoms: THREE.BufferGeometry[] = [
        placeGeom(new THREE.BoxGeometry(0.86, 0.22, 2.15), [0, 0.34, 0]),
        placeGeom(new THREE.ConeGeometry(0.42, 0.46, 4), [0, 0.24, 1.22], [Math.PI / 2, Math.PI / 4, 0]),
        placeGeom(new THREE.BoxGeometry(0.94, 0.12, 0.16), [0, 0.34, -1.10]),
        placeGeom(new THREE.CylinderGeometry(0.08, 0.08, 0.14, 12), [-0.32, 0.34, 1.12], [Math.PI / 2, 0, 0]),
        placeGeom(new THREE.CylinderGeometry(0.08, 0.08, 0.14, 12), [0.32, 0.34, 1.12], [Math.PI / 2, 0, 0]),
      ];
      addPart('chassis', 'Iron Frame & Cowcatcher', chassisGeoms, 'darkIron', 'metal', 0.82, 0.32, 71);

      // 2. Six Drive Wheels & Connecting Rods
      const wheelGeoms: THREE.BufferGeometry[] = [];
      const zPos = [-0.68, 0.0, 0.68];
      for (const z of zPos) {
        for (const side of [-1, 1]) {
          wheelGeoms.push(
            placeGeom(new THREE.CylinderGeometry(0.28, 0.28, 0.12, 24), [side * 0.46, 0.28, z], [0, 0, Math.PI / 2]),
            placeGeom(new THREE.TorusGeometry(0.24, 0.032, 8, 24), [side * 0.51, 0.28, z], [0, Math.PI / 2, 0])
          );
        }
      }
      wheelGeoms.push(
        placeGeom(new THREE.BoxGeometry(0.06, 0.08, 1.58), [-0.55, 0.28, 0]),
        placeGeom(new THREE.BoxGeometry(0.06, 0.08, 1.58), [0.55, 0.28, 0])
      );
      addPart('wheels', 'Spoked Drive Wheels', wheelGeoms, 'crimsonEnamel', 'metal', 0.65, 0.22, 72);

      // 3. Riveted Brass Boiler Barrel with Brass Straps & Headlamp
      const boilerGeoms: THREE.BufferGeometry[] = [
        placeGeom(new THREE.CylinderGeometry(0.38, 0.38, 1.38, 32), [0, 0.82, 0.30], [Math.PI / 2, 0, 0]),
        placeGeom(new THREE.SphereGeometry(0.36, 24, 16), [0, 0.82, 0.98]),
        placeGeom(new THREE.TorusGeometry(0.39, 0.024, 10, 32), [0, 0.82, -0.10]),
        placeGeom(new THREE.TorusGeometry(0.39, 0.024, 10, 32), [0, 0.82, 0.45]),
        placeGeom(new THREE.CylinderGeometry(0.11, 0.13, 0.16, 16), [0, 1.08, 1.05], [Math.PI / 2, 0, 0]),
      ];
      addPart('boiler', 'Riveted Brass Boiler', boilerGeoms, 'brass', 'metal', 0.92, 0.17, 73);

      // 4. Flared Smokestack & Steam Domes
      const stackGeoms: THREE.BufferGeometry[] = [
        placeGeom(
          makeLathe(
            [
              [0.12, 0],
              [0.10, 0.28],
              [0.21, 0.48],
              [0.19, 0.55],
              [0.10, 0.52],
            ],
            24
          ),
          [0, 1.14, 0.72]
        ),
        placeGeom(new THREE.CylinderGeometry(0.16, 0.19, 0.25, 22), [0, 1.24, 0.16]),
        placeGeom(new THREE.SphereGeometry(0.165, 18, 14), [0, 1.36, 0.16]),
      ];
      addPart('stack', 'Smokestack & Steam Dome', stackGeoms, 'copper', 'metal', 0.90, 0.20, 74);

      // Dark soot-lined smokestack interior flue
      const stackFlue = new THREE.Mesh(
        placeGeom(
          makeLathe(
            [
              [0.104, 0.52],
              [0.088, 0.16],
              [0.01, 0.14],
            ],
            20
          ),
          [0, 1.14, 0.72]
        ),
        new THREE.MeshStandardMaterial({
          color: 0x161311,
          metalness: 0.22,
          roughness: 0.92,
          side: THREE.DoubleSide,
        })
      );
      group.add(stackFlue);

      // 5. Engineer Cab & Arched Roof
      const cabGeoms: THREE.BufferGeometry[] = [
        placeGeom(new THREE.BoxGeometry(0.86, 0.78, 0.68), [0, 0.86, -0.68]),
        placeGeom(new THREE.BoxGeometry(1.00, 0.10, 0.84), [0, 1.30, -0.68]),
      ];
      addPart('cab', 'Teal Engineer Cab', cabGeoms, 'tealEnamel', 'metal', 0.60, 0.22, 75);
      break;
    }
  }

  const box = new THREE.Box3().setFromObject(group);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  if (Math.abs(box.min.y) > 0.001) {
    group.position.y -= box.min.y;
    center.y -= box.min.y;
  }

  const radius = Math.max(0.85, Math.max(size.x, size.y, size.z) * 0.58);

  return {
    group,
    parts,
    radius,
    centerY: center.y,
  };
}
