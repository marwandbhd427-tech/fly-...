import * as THREE from 'three';
import { createAircraftSkinPBR } from './MaterialLibrary';
import { AircraftCustomization, AircraftSpec, FlightTelemetry } from './types';

export const AIRCRAFT_CATALOG: AircraftSpec[] = [
  {
    id: 'sf22_peregrine',
    name: 'SF-22 Peregrine',
    designation: 'Advanced Jet Trainer',
    role: 'All-Weather Trainer · Balanced Handling',
    description:
      'Responsive single-turbine civilian jet trainer engineered for crisp roll authority, predictable stall recovery, and short-field island operations.',
    primaryColor: 0xe6ebf2,
    accentColor: 0x0369a1,
    massKg: 4600,
    wingAreaM2: 24,
    maxThrustN: 34000,
    maxSpeedKts: 460,
    stallSpeedKts: 82,
    climbRateFpm: 6800,
    rollRateDegPerSec: 135,
    pitchAuthority: 1.85,
    yawAuthority: 0.72,
    dragCoeffZero: 0.022,
    inducedDragFactor: 0.055,
    liftSlope: 4.8,
    criticalAoADeg: 17.5,
    wingSpanM: 11.2,
    fuselageLengthM: 13.4,
    twinEngine: false,
  },
  {
    id: 'sf7x_albatross',
    name: 'SF-7X Albatross',
    designation: 'Supersonic Demonstrator',
    role: 'High-Speed Research · Twin Afterburner',
    description:
      'Twin-engine canard-delta research jet built for high-altitude climbs, canyon runs, and rapid point-to-point island crossings.',
    primaryColor: 0xb7c2d0,
    accentColor: 0xb91c1c,
    massKg: 6900,
    wingAreaM2: 29,
    maxThrustN: 62000,
    maxSpeedKts: 610,
    stallSpeedKts: 98,
    climbRateFpm: 10500,
    rollRateDegPerSec: 165,
    pitchAuthority: 2.1,
    yawAuthority: 0.68,
    dragCoeffZero: 0.019,
    inducedDragFactor: 0.064,
    liftSlope: 4.4,
    criticalAoADeg: 16.0,
    wingSpanM: 12.6,
    fuselageLengthM: 15.6,
    twinEngine: true,
  },
  {
    id: 'sf14_horizon',
    name: 'SF-14 Horizon',
    designation: 'Executive Sport Jet',
    role: 'Long-Range Cruiser · High Stability',
    description:
      'Wide-span twin-jet touring aircraft with aft pylon turbofans, T-tail stability, and panoramic cockpit visibility.',
    primaryColor: 0x1e293b,
    accentColor: 0xd97706,
    massKg: 5800,
    wingAreaM2: 31,
    maxThrustN: 41000,
    maxSpeedKts: 430,
    stallSpeedKts: 74,
    climbRateFpm: 5900,
    rollRateDegPerSec: 112,
    pitchAuthority: 1.55,
    yawAuthority: 0.8,
    dragCoeffZero: 0.024,
    inducedDragFactor: 0.048,
    liftSlope: 5.1,
    criticalAoADeg: 19.0,
    wingSpanM: 13.8,
    fuselageLengthM: 14.2,
    twinEngine: true,
  },
];

export interface AircraftRig {
  root: THREE.Group;
  spec: AircraftSpec;
  cockpitAnchor: THREE.Object3D;
  aileronLeft: THREE.Object3D;
  aileronRight: THREE.Object3D;
  flapLeft: THREE.Object3D;
  flapRight: THREE.Object3D;
  elevatorPivot: THREE.Object3D;
  rudderPivot: THREE.Object3D;
  rudderPivots: THREE.Object3D[];
  noseGearPivot: THREE.Object3D;
  noseWheelSteer: THREE.Object3D;
  leftGearPivot: THREE.Object3D;
  rightGearPivot: THREE.Object3D;
  wheels: THREE.Object3D[];
  throttleLever: THREE.Object3D;
  controlStick: THREE.Object3D;
  rudderPedals: THREE.Object3D;
  afterburners: THREE.Mesh[];
  burnerCores: THREE.Mesh[];
  shockDiamonds: THREE.Mesh[];
  landingLights: THREE.Mesh[];
  mfdCanvas: HTMLCanvasElement;
  mfdCtx: CanvasRenderingContext2D;
  mfdTexture: THREE.CanvasTexture;
  navLights: THREE.Mesh[];
  dispose: () => void;
}

// ---------- Parametric Aerospace Geometry Builders ----------

interface FuselageStation {
  z: number;       // Longitudinal position (-Z = nose, +Z = tail)
  rx: number;      // Half-width
  ryTop: number;   // Height above centerline
  ryBot: number;   // Depth below centerline
  yOffset: number; // Centerline vertical shift
  flattenBot?: number; // 0..1 belly flattening factor
  chines?: number;     // 0..1 sharp side chine factor
  twinPinch?: number;  // 0..1 subtle center pinch for twin-engine aft section
}

/**
 * Smoothly subdivides longitudinal fuselage stations via centripetal Catmull-Rom interpolation
 * to eliminate linear facet kinks while preserving crisp cross-sectional silhouettes.
 */
function subdivideFuselageStations(stations: FuselageStation[], subdiv = 3): FuselageStation[] {
  if (stations.length < 3 || subdiv <= 1) return stations;
  const shapeCurve = new THREE.CatmullRomCurve3(
    stations.map((s) => new THREE.Vector3(s.rx, s.ryTop, s.z)),
    false,
    'centripetal',
    0.5
  );
  const bellyCurve = new THREE.CatmullRomCurve3(
    stations.map((s) => new THREE.Vector3(s.ryBot, s.yOffset, s.flattenBot ?? 0)),
    false,
    'centripetal',
    0.5
  );
  const out: FuselageStation[] = [];
  const totalSegs = (stations.length - 1) * subdiv;
  for (let i = 0; i <= totalSegs; i++) {
    const t = i / totalSegs;
    const fIdx = t * (stations.length - 1);
    const i0 = Math.floor(fIdx);
    const i1 = Math.min(stations.length - 1, i0 + 1);
    const lt = fIdx - i0;
    const pA = shapeCurve.getPoint(t);
    const pB = bellyCurve.getPoint(t);
    const a = stations[i0];
    const b = stations[i1];
    out.push({
      z: pA.z,
      rx: Math.max(0.012, pA.x),
      ryTop: Math.max(0.012, pA.y),
      ryBot: Math.max(0.012, pB.x),
      yOffset: pB.y,
      flattenBot: THREE.MathUtils.clamp(pB.z, 0, 1),
      chines: THREE.MathUtils.lerp(a.chines ?? 0, b.chines ?? 0, lt),
      twinPinch: THREE.MathUtils.lerp(a.twinPinch ?? 0, b.twinPinch ?? 0, lt),
    });
  }
  return out;
}

/**
 * Generates a smooth, watertight lofted fuselage BufferGeometry with Catmull-Rom
 * longitudinal refinement, accurate UVs, and smooth vertex normals.
 */
function buildLoftedFuselage(
  stations: FuselageStation[],
  radialSegs = 28,
  smoothSubdiv = 3
): THREE.BufferGeometry {
  const refined = subdivideFuselageStations(stations, smoothSubdiv);
  const rings = refined.length;
  const cols = radialSegs + 1;
  const positions = new Float32Array(rings * cols * 3);
  const uvs = new Float32Array(rings * cols * 2);
  const indices: number[] = [];

  for (let r = 0; r < rings; r++) {
    const s = refined[r];
    const v = r / (rings - 1);
    const flatB = s.flattenBot ?? 0;
    const chine = s.chines ?? 0;
    const pinch = s.twinPinch ?? 0;

    for (let c = 0; c <= radialSegs; c++) {
      const u = c / radialSegs;
      const theta = u * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      let x = cosT * s.rx;
      let y = sinT >= 0 ? sinT * s.ryTop : sinT * s.ryBot;

      // Belly flattening for landing gear bays / blended wing body
      if (sinT < 0 && flatB > 0) {
        y *= 1 - flatB * 0.28 * Math.abs(sinT);
      }

      // Stealth/fighter chine crease along sides (near theta = 0, PI)
      if (chine > 0) {
        const sideFactor = Math.pow(Math.abs(cosT), 2.5);
        x *= 1 + chine * 0.14 * sideFactor;
        y *= 1 - chine * 0.22 * sideFactor * (sinT < 0 ? 1.1 : 0.7);
      }

      // Subtle center valley pinch between twin engine nacelles
      if (pinch > 0) {
        const topBot = Math.pow(Math.abs(sinT), 3.0);
        y *= 1 - pinch * 0.3 * topBot;
      }

      const idx = (r * cols + c) * 3;
      positions[idx] = x;
      positions[idx + 1] = y + s.yOffset;
      positions[idx + 2] = s.z;

      const uIdx = (r * cols + c) * 2;
      uvs[uIdx] = u * 2.0;
      uvs[uIdx + 1] = v * 3.0;
    }
  }

  for (let r = 0; r < rings - 1; r++) {
    for (let c = 0; c < radialSegs; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = (r + 1) * cols + c;
      const e = d + 1;
      indices.push(a, b, d, b, e, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

interface AirfoilSpanStation {
  x: number;        // Spanwise distance (positive = right wing)
  leadZ: number;    // Leading edge Z
  chord: number;    // Chord length
  thickness: number; // Max thickness ratio (e.g. 0.09 = 9%)
  y: number;        // Vertical offset (dihedral/anhedral)
  twistDeg?: number; // Washout twist
  camber?: number;  // NACA camber (0..0.04)
}

/**
 * Generates a realistic cambered NACA-inspired lofted airfoil wing (single side; mirror for left).
 * Trailing edge is closed cleanly for solid shadow casting and crisp specular sheen.
 */
function buildLoftedWing(stations: AirfoilSpanStation[], chordPts = 18): THREE.BufferGeometry {
  const rings = stations.length;
  // Loop around airfoil: TE -> upper -> LE -> lower -> TE
  const loopCount = chordPts * 2 + 1;
  const positions = new Float32Array(rings * loopCount * 3);
  const uvs = new Float32Array(rings * loopCount * 2);
  const indices: number[] = [];

  for (let r = 0; r < rings; r++) {
    const s = stations[r];
    const twist = THREE.MathUtils.degToRad(s.twistDeg ?? 0);
    const cosTw = Math.cos(twist);
    const sinTw = Math.sin(twist);
    const camber = s.camber ?? 0.018;
    const vSpan = r / Math.max(1, rings - 1);

    for (let p = 0; p < loopCount; p++) {
      let tNorm = 0; // 0 = LE, 1 = TE
      let side = 1;  // +1 upper, -1 lower
      if (p <= chordPts) {
        tNorm = 1 - p / chordPts; // 1 -> 0 along upper surface
        side = 1;
      } else {
        tNorm = (p - chordPts) / chordPts; // 0 -> 1 along lower surface
        side = -1;
      }
      // Cosine spacing bunches vertices cleanly at the rounded leading edge
      const xc = 0.5 * (1 - Math.cos(tNorm * Math.PI));

      // Standard NACA 4-digit thickness distribution
      const yt =
        5 *
        s.thickness *
        (0.2969 * Math.sqrt(Math.max(0, xc)) -
          0.126 * xc -
          0.3516 * xc * xc +
          0.2843 * xc * xc * xc -
          0.1015 * xc * xc * xc * xc);

      // Subtle parabolic mean camber line
      const yc = camber * 4 * xc * (1 - xc);

      const localZ = (xc - 0.35) * s.chord;
      const localY = (yc + side * yt) * s.chord;

      const rotZ = localZ * cosTw - localY * sinTw;
      const rotY = localZ * sinTw + localY * cosTw;

      const worldZ = s.leadZ + s.chord * 0.35 + rotZ;
      const worldY = s.y + rotY;

      const idx = (r * loopCount + p) * 3;
      positions[idx] = s.x;
      positions[idx + 1] = worldY;
      positions[idx + 2] = worldZ;

      const uIdx = (r * loopCount + p) * 2;
      uvs[uIdx] = p / (loopCount - 1) * 2.0;
      uvs[uIdx + 1] = vSpan * 2.0;
    }
  }

  for (let r = 0; r < rings - 1; r++) {
    for (let p = 0; p < loopCount - 1; p++) {
      const a = r * loopCount + p;
      const b = a + 1;
      const d = (r + 1) * loopCount + p;
      const e = d + 1;
      indices.push(a, d, b, b, d, e);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a crisp aircraft tail livery / registration decal CanvasTexture.
 */
function createTailDecalTexture(
  spec: AircraftSpec,
  maxAnisotropy: number,
  custom?: AircraftCustomization
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  const pHex = custom?.primaryHex ?? `#${spec.primaryColor.toString(16).padStart(6, '0')}`;
  const aHex = custom?.accentHex ?? `#${spec.accentColor.toString(16).padStart(6, '0')}`;
  const livery = custom?.livery ?? 'factory';
  const code = (custom?.registration?.trim() || (spec.id === 'sf22_peregrine' ? 'N22-SF' : spec.id === 'sf7x_albatross' ? 'NX-7X' : 'N14-HR')).toUpperCase().slice(0, 8);

  ctx.fillStyle = pHex;
  ctx.fillRect(0, 0, 512, 512);

  if (livery === 'racing_stripe') {
    ctx.fillStyle = aHex;
    ctx.fillRect(0, 120, 512, 62);
    ctx.fillRect(0, 210, 512, 24);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 250, 512, 16);
  } else if (livery === 'expedition') {
    ctx.fillStyle = aHex;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(512, 0);
    ctx.lineTo(512, 210);
    ctx.lineTo(0, 320);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 330, 512, 18);
  } else if (livery === 'stealth_matte') {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
    ctx.fillRect(0, 0, 512, 512);
    ctx.fillStyle = aHex;
    ctx.beginPath();
    ctx.moveTo(40, 260);
    ctx.lineTo(472, 140);
    ctx.lineTo(472, 184);
    ctx.lineTo(40, 304);
    ctx.closePath();
    ctx.fill();
  } else {
    // Factory diagonal livery speed stripes
    ctx.fillStyle = aHex;
    ctx.beginPath();
    ctx.moveTo(0, 220);
    ctx.lineTo(512, 90);
    ctx.lineTo(512, 165);
    ctx.lineTo(0, 295);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(0, 310);
    ctx.lineTo(512, 180);
    ctx.lineTo(512, 202);
    ctx.lineTo(0, 332);
    ctx.closePath();
    ctx.fill();
  }

  // Contrast-aware registration marking
  const lum = parseInt(pHex.slice(1, 3), 16) * 0.299 + parseInt(pHex.slice(3, 5), 16) * 0.587 + parseInt(pHex.slice(5, 7), 16) * 0.114;
  ctx.fillStyle = lum < 130 ? '#f8fafc' : '#0f172a';
  ctx.font = 'bold 46px monospace';
  ctx.fillText(code, 48, 428);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Builds a visible recessed turbofan/compressor rotor face (metallic spinner + twisted blades).
 */
function buildCompressorFan(
  radius: number,
  bladeCount: number,
  titaniumMat: THREE.Material,
  darkMetalMat: THREE.Material,
  ductBlackMat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
): THREE.Group {
  const g = new THREE.Group();
  const backingGeo = trackGeo(new THREE.CircleGeometry(radius * 0.98, 22));
  const backing = new THREE.Mesh(backingGeo, ductBlackMat);
  backing.rotation.y = Math.PI;
  g.add(backing);

  const hubGeo = trackGeo(new THREE.ConeGeometry(radius * 0.24, radius * 0.44, 14));
  hubGeo.rotateX(-Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, titaniumMat);
  hub.position.z = -radius * 0.14;
  g.add(hub);

  const bladeGeo = trackGeo(new THREE.BoxGeometry(radius * 0.72, radius * 0.125, 0.018));
  for (let i = 0; i < bladeCount; i++) {
    const ang = (i / bladeCount) * Math.PI * 2;
    const b = new THREE.Mesh(bladeGeo, i % 2 === 0 ? titaniumMat : darkMetalMat);
    b.position.set(Math.cos(ang) * radius * 0.52, Math.sin(ang) * radius * 0.52, -0.025);
    b.rotation.order = 'ZYX';
    b.rotation.z = ang;
    b.rotation.x = 0.48;
    g.add(b);
  }
  return g;
}

/**
 * Generates a realistic multi-petal variable-geometry titanium jet exhaust nozzle group
 * with fluted inner flameholder ring, ceramic shroud liner, and heat-blued centercone.
 */
function buildExhaustNozzle(
  radius: number,
  length: number,
  titaniumMat: THREE.Material,
  darkMetalMat: THREE.Material,
  ductBlackMat: THREE.Material,
  heatMat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
): THREE.Group {
  const g = new THREE.Group();

  // Outer sculpted titanium collar & heat-blued shroud ring
  const collarGeo = trackGeo(new THREE.CylinderGeometry(radius * 1.15, radius * 1.10, length * 0.36, 28));
  collarGeo.rotateX(Math.PI / 2);
  const collar = new THREE.Mesh(collarGeo, heatMat);
  collar.position.z = -length * 0.18;
  collar.castShadow = true;
  g.add(collar);

  const shroudRingGeo = trackGeo(new THREE.TorusGeometry(radius * 1.07, radius * 0.048, 10, 28));
  const shroudRing = new THREE.Mesh(shroudRingGeo, darkMetalMat);
  shroudRing.position.z = 0.02;
  g.add(shroudRing);

  // Dark inner turbine cavity + concentric flameholder ring + central cone
  const cavityGeo = trackGeo(new THREE.CylinderGeometry(radius * 0.88, radius * 0.74, length * 0.54, 24));
  cavityGeo.rotateX(Math.PI / 2);
  const cavity = new THREE.Mesh(cavityGeo, ductBlackMat);
  cavity.position.z = length * 0.14;
  g.add(cavity);

  const flameRingGeo = trackGeo(new THREE.TorusGeometry(radius * 0.52, radius * 0.032, 8, 18));
  const flameRing = new THREE.Mesh(flameRingGeo, heatMat);
  flameRing.position.z = length * 0.12;
  g.add(flameRing);

  const plugGeo = trackGeo(new THREE.ConeGeometry(radius * 0.28, length * 0.62, 16));
  plugGeo.rotateX(Math.PI / 2);
  const plug = new THREE.Mesh(plugGeo, titaniumMat);
  plug.position.z = length * 0.26;
  g.add(plug);

  // 16 overlapping tapered variable-geometry turkey-feather petals + hinge rods
  const petalCount = 16;
  const petalGeo = trackGeo(new THREE.BoxGeometry((radius * Math.PI * 2) / petalCount * 0.90, 0.04, length * 0.64));
  const hingeGeo = trackGeo(new THREE.BoxGeometry(0.03, 0.052, length * 0.34));
  for (let i = 0; i < petalCount; i++) {
    const ang = (i / petalCount) * Math.PI * 2;
    const isOuter = i % 2 === 0;
    const r = radius * (isOuter ? 0.96 : 0.91);
    const petal = new THREE.Mesh(petalGeo, isOuter ? titaniumMat : darkMetalMat);
    petal.position.set(Math.cos(ang) * r, Math.sin(ang) * r, length * 0.28);
    petal.rotation.z = ang + Math.PI / 2;
    petal.rotation.order = 'ZYX';
    petal.rotation.x = isOuter ? 0.11 : 0.14;
    g.add(petal);

    if (isOuter) {
      const hinge = new THREE.Mesh(hingeGeo, darkMetalMat);
      hinge.position.set(Math.cos(ang) * (r + 0.04), Math.sin(ang) * (r + 0.04), 0.04);
      hinge.rotation.z = ang + Math.PI / 2;
      g.add(hinge);
    }
  }

  return g;
}

/**
 * Generates a swept, lofted aerodynamic side air intake nacelle fairing with
 * curved boundary-layer splitter plate, bevel-lipped dark cowl, deep duct cavity,
 * and recessed spinning-look compressor fan rotor.
 */
function buildSideIntake(
  side: number,
  width: number,
  height: number,
  length: number,
  hullMat: THREE.Material,
  darkMetalMat: THREE.Material,
  titaniumMat: THREE.Material,
  ductBlackMat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
): THREE.Group {
  const g = new THREE.Group();
  const hw = width * 0.5;
  const hh = height * 0.5;

  // Lofted fairing tapering cleanly aft into fuselage flank (no boxy block!)
  const nacStations: FuselageStation[] = [
    { z: -length * 0.5, rx: hw * 0.96, ryTop: hh * 0.92, ryBot: hh * 0.95, yOffset: 0, chines: 0.42, flattenBot: 0.35 },
    { z: -length * 0.18, rx: hw * 1.06, ryTop: hh * 1.02, ryBot: hh * 0.98, yOffset: 0.01, chines: 0.35, flattenBot: 0.4 },
    { z: length * 0.18, rx: hw * 0.92, ryTop: hh * 0.88, ryBot: hh * 0.80, yOffset: 0.02, chines: 0.25 },
    { z: length * 0.44, rx: hw * 0.56, ryTop: hh * 0.54, ryBot: hh * 0.45, yOffset: 0.03 },
    { z: length * 0.58, rx: hw * 0.20, ryTop: hh * 0.20, ryBot: hh * 0.18, yOffset: 0.04 },
  ];
  const fairingGeo = trackGeo(buildLoftedFuselage(nacStations, 22, 3));
  const fairing = new THREE.Mesh(fairingGeo, hullMat);
  fairing.castShadow = true;
  fairing.receiveShadow = true;
  g.add(fairing);

  // Angled supersonic inlet lip cowl ring
  const lipShape = new THREE.Shape();
  lipShape.moveTo(-hw * 0.92, -hh * 0.82);
  lipShape.quadraticCurveTo(-hw * 0.95, hh * 0.95, 0, hh * 0.94);
  lipShape.quadraticCurveTo(hw * 0.95, hh * 0.90, hw * 0.96, -hh * 0.25);
  lipShape.quadraticCurveTo(hw * 0.88, -hh * 0.94, 0, -hh * 0.92);
  lipShape.closePath();

  const innerPath = new THREE.Path();
  innerPath.moveTo(-hw * 0.72, -hh * 0.65);
  innerPath.quadraticCurveTo(-hw * 0.74, hh * 0.74, 0, hh * 0.74);
  innerPath.quadraticCurveTo(hw * 0.74, hh * 0.72, hw * 0.75, -hh * 0.18);
  innerPath.quadraticCurveTo(hw * 0.68, -hh * 0.74, 0, -hh * 0.72);
  innerPath.closePath();
  lipShape.holes.push(innerPath);

  const lipGeo = trackGeo(
    new THREE.ExtrudeGeometry(lipShape, {
      depth: 0.14,
      bevelEnabled: true,
      bevelThickness: 0.035,
      bevelSize: 0.018,
      bevelSegments: 2,
    })
  );
  const lip = new THREE.Mesh(lipGeo, darkMetalMat);
  lip.position.set(0, 0, -length * 0.5 - 0.06);
  lip.rotation.y = side * 0.08;
  g.add(lip);

  // Deep interior duct tunnel + visible recessed compressor fan blades
  const ductGeo = trackGeo(new THREE.CylinderGeometry(hw * 0.78, hw * 0.72, 1.35, 18, 1, true));
  ductGeo.rotateX(Math.PI / 2);
  const duct = new THREE.Mesh(ductGeo, ductBlackMat);
  duct.position.set(0, 0, -length * 0.5 + 0.58);
  g.add(duct);

  const fan = buildCompressorFan(Math.min(hw, hh) * 0.74, 16, titaniumMat, darkMetalMat, ductBlackMat, trackGeo);
  fan.position.set(0, 0, -length * 0.5 + 0.52);
  g.add(fan);

  // Swept titanium boundary-layer splitter diverter plate between fuselage & intake
  const splitterShape = new THREE.Shape();
  splitterShape.moveTo(0, -hh * 0.85);
  splitterShape.lineTo(0.95, -hh * 0.68);
  splitterShape.lineTo(0.95, hh * 0.74);
  splitterShape.lineTo(0.28, hh * 0.90);
  splitterShape.closePath();
  const splitterGeo = trackGeo(
    new THREE.ExtrudeGeometry(splitterShape, { depth: 0.042, bevelEnabled: false })
  );
  splitterGeo.rotateY(-Math.PI / 2);
  const splitter = new THREE.Mesh(splitterGeo, titaniumMat);
  splitter.position.set(-side * (hw + 0.06), 0, -length * 0.5 - 0.12);
  g.add(splitter);

  if (side < 0) {
    fairing.scale.x = -1;
    lip.scale.x = -1;
  }

  return g;
}

export class AircraftManager {
  public static getSpec(id: string): AircraftSpec {
    return AIRCRAFT_CATALOG.find((a) => a.id === id) ?? AIRCRAFT_CATALOG[0];
  }

  public static createAircraft(
    spec: AircraftSpec,
    isSoftwareGl: boolean,
    maxAnisotropy: number,
    custom?: AircraftCustomization
  ): AircraftRig {
    const root = new THREE.Group();
    root.name = `Aircraft_${spec.id}`;

    const geos: THREE.BufferGeometry[] = [];
    const mats: THREE.Material[] = [];
    const textures: THREE.Texture[] = [];
    const wheels: THREE.Object3D[] = [];
    const landingLights: THREE.Mesh[] = [];
    const rudderPivots: THREE.Object3D[] = [];
    const navLights: THREE.Mesh[] = [];

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      geos.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      mats.push(m);
      return m;
    };

    const primaryHex = custom?.primaryHex ?? `#${spec.primaryColor.toString(16).padStart(6, '0')}`;
    const accentHex = custom?.accentHex ?? `#${spec.accentColor.toString(16).padStart(6, '0')}`;
    const isMatteLivery = custom?.livery === 'stealth_matte';
    const isDark = parseInt(primaryHex.slice(1, 3), 16) < 90;
    const isDelta = spec.id === 'sf7x_albatross';
    const cockpitTheme = custom?.cockpitTheme ?? 'night_glass';
    const pbr = createAircraftSkinPBR(maxAnisotropy, isDark);
    const tailTex = createTailDecalTexture(spec, maxAnisotropy, custom);
    textures.push(pbr.map, pbr.normalMap, pbr.roughnessMap, pbr.metalnessMap, pbr.aoMap, tailTex);

    // Calibrated Aerospace PBR Materials (1024px albedo + normal + roughness + metalness + AO)
    const hullMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(primaryHex),
        map: pbr.map,
        normalMap: pbr.normalMap,
        normalScale: new THREE.Vector2(0.62, 0.62),
        roughnessMap: pbr.roughnessMap,
        metalnessMap: pbr.metalnessMap,
        aoMap: pbr.aoMap,
        aoMapIntensity: 0.52,
        roughness: isMatteLivery ? 0.68 : isDelta ? 0.34 : 0.38,
        metalness: isMatteLivery ? 0.36 : isDelta ? 0.88 : isDark ? 0.78 : 0.65,
        clearcoat: isMatteLivery ? 0.14 : isDark ? 0.90 : 0.76,
        clearcoatRoughness: isMatteLivery ? 0.46 : 0.12,
        envMapIntensity: 1.42,
      })
    );
    const tailMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        map: tailTex,
        normalMap: pbr.normalMap,
        normalScale: new THREE.Vector2(0.4, 0.4),
        roughness: isMatteLivery ? 0.6 : 0.32,
        metalness: isMatteLivery ? 0.2 : 0.4,
        clearcoat: isMatteLivery ? 0.15 : 0.68,
        envMapIntensity: 1.25,
      })
    );
    const accentMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(accentHex),
        roughness: isMatteLivery ? 0.5 : 0.28,
        metalness: 0.42,
        clearcoat: isMatteLivery ? 0.2 : 0.72,
        clearcoatRoughness: 0.12,
      })
    );
    const radomeMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x202630,
        roughness: 0.55,
        metalness: 0.15,
      })
    );
    const darkMetalMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1a2029,
        roughness: 0.34,
        metalness: 0.86,
      })
    );
    const titaniumMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x87919e,
        roughness: 0.25,
        metalness: 0.92,
      })
    );
    const heatTitaniumMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x5c5b63,
        roughness: 0.3,
        metalness: 0.94,
      })
    );
    const ductBlackMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x06080b,
        roughness: 0.96,
        metalness: 0.05,
      })
    );
    const cockpitMatteMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: cockpitTheme === 'arctic_slate' ? 0x2c3645 : cockpitTheme === 'amber_analog' ? 0x1e1a16 : 0x13171e,
        roughness: 0.86,
        metalness: 0.16,
      })
    );
    const consoleMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: cockpitTheme === 'arctic_slate' ? 0x414e62 : cockpitTheme === 'amber_analog' ? 0x33281d : 0x1f2631,
        roughness: 0.72,
        metalness: 0.28,
      })
    );
    const rubberMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x101216,
        roughness: 0.92,
        metalness: 0.04,
      })
    );
    const warningOrangeMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xea580c,
        roughness: 0.5,
        metalness: 0.1,
      })
    );
    // High-reflection tinted polycarbonate canopy glass (consistent on both GPU & Software WebGL)
    const canopyMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: isDelta ? 0xd9a83c : spec.id === 'sf14_horizon' ? 0x1e364d : 0x264866,
        roughness: 0.04,
        metalness: 0.38,
        transparent: true,
        opacity: isSoftwareGl ? 0.56 : 0.58,
        clearcoat: 1.0,
        clearcoatRoughness: 0.02,
        envMapIntensity: 2.2,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );

    // ------------------------------------------------------------------
    // 1. DISTINCT LOFTED MULTI-STATION FUSELAGE (Per Aircraft Model)
    // ------------------------------------------------------------------
    const lenScale = spec.fuselageLengthM / 13.4;
    let stations: FuselageStation[];

    if (spec.id === 'sf22_peregrine') {
      // Sleek single-engine jet trainer: crisp elliptical profile with raised spine
      stations = [
        { z: -7.15, rx: 0.03, ryTop: 0.03, ryBot: 0.03, yOffset: 1.58 },
        { z: -6.45, rx: 0.24, ryTop: 0.22, ryBot: 0.20, yOffset: 1.60 },
        { z: -5.40, rx: 0.48, ryTop: 0.42, ryBot: 0.38, yOffset: 1.63, flattenBot: 0.2 },
        { z: -4.10, rx: 0.68, ryTop: 0.54, ryBot: 0.50, yOffset: 1.66, flattenBot: 0.35 },
        { z: -2.40, rx: 0.82, ryTop: 0.58, ryBot: 0.62, yOffset: 1.66, flattenBot: 0.45, chines: 0.2 },
        { z: -0.40, rx: 0.90, ryTop: 0.78, ryBot: 0.66, yOffset: 1.66, flattenBot: 0.55, chines: 0.18 },
        { z: 1.90, rx: 0.88, ryTop: 0.82, ryBot: 0.64, yOffset: 1.66, flattenBot: 0.45 },
        { z: 3.90, rx: 0.76, ryTop: 0.74, ryBot: 0.58, yOffset: 1.64 },
        { z: 5.55, rx: 0.60, ryTop: 0.58, ryBot: 0.50, yOffset: 1.62 },
        { z: 6.45, rx: 0.49, ryTop: 0.49, ryBot: 0.48, yOffset: 1.62 },
      ];
    } else if (spec.id === 'sf7x_albatross') {
      // Twin-engine chined supersonic demonstrator: sleek flat-bodied lifting fuselage
      stations = [
        { z: -8.35, rx: 0.03, ryTop: 0.03, ryBot: 0.03, yOffset: 1.56 },
        { z: -7.25, rx: 0.28, ryTop: 0.22, ryBot: 0.18, yOffset: 1.59, chines: 0.45 },
        { z: -5.85, rx: 0.56, ryTop: 0.38, ryBot: 0.32, yOffset: 1.62, chines: 0.65, flattenBot: 0.4 },
        { z: -4.25, rx: 0.78, ryTop: 0.50, ryBot: 0.42, yOffset: 1.64, chines: 0.78, flattenBot: 0.55 },
        { z: -2.20, rx: 0.96, ryTop: 0.58, ryBot: 0.50, yOffset: 1.65, chines: 0.82, flattenBot: 0.65 },
        { z: 0.30, rx: 1.24, ryTop: 0.74, ryBot: 0.56, yOffset: 1.66, chines: 0.72, flattenBot: 0.68 },
        { z: 2.95, rx: 1.28, ryTop: 0.76, ryBot: 0.58, yOffset: 1.64, twinPinch: 0.32, flattenBot: 0.62 },
        { z: 5.35, rx: 1.15, ryTop: 0.68, ryBot: 0.54, yOffset: 1.62, twinPinch: 0.55 },
        { z: 6.95, rx: 1.02, ryTop: 0.56, ryBot: 0.50, yOffset: 1.62, twinPinch: 0.68 },
        { z: 7.45, rx: 0.96, ryTop: 0.52, ryBot: 0.46, yOffset: 1.62, twinPinch: 0.72 },
      ];
    } else {
      // SF-14 Horizon: smooth executive pressurized cabin tube tapering cleanly to T-tail
      stations = [
        { z: -7.50, rx: 0.04, ryTop: 0.04, ryBot: 0.04, yOffset: 1.60 },
        { z: -6.75, rx: 0.36, ryTop: 0.32, ryBot: 0.28, yOffset: 1.64 },
        { z: -5.55, rx: 0.68, ryTop: 0.58, ryBot: 0.48, yOffset: 1.68 },
        { z: -4.15, rx: 0.88, ryTop: 0.72, ryBot: 0.60, yOffset: 1.70, flattenBot: 0.3 },
        { z: -1.90, rx: 0.98, ryTop: 0.84, ryBot: 0.66, yOffset: 1.70, flattenBot: 0.4 },
        { z: 0.85, rx: 0.99, ryTop: 0.85, ryBot: 0.67, yOffset: 1.70, flattenBot: 0.35 },
        { z: 3.15, rx: 0.86, ryTop: 0.78, ryBot: 0.58, yOffset: 1.72 },
        { z: 5.15, rx: 0.62, ryTop: 0.62, ryBot: 0.46, yOffset: 1.78 },
        { z: 6.65, rx: 0.36, ryTop: 0.44, ryBot: 0.30, yOffset: 1.88 },
        { z: 7.35, rx: 0.14, ryTop: 0.22, ryBot: 0.14, yOffset: 1.98 },
      ];
    }

    const fuselageGeo = trackGeo(buildLoftedFuselage(stations, 44, 3));
    fuselageGeo.setAttribute('uv2', fuselageGeo.attributes.uv);
    const fuselage = new THREE.Mesh(fuselageGeo, hullMat);
    fuselage.castShadow = true;
    fuselage.receiveShadow = true;
    root.add(fuselage);

    // Smooth curved ogive radome cap flush with fuselage nose curvature + lightning diverter strips
    const radomeStations: FuselageStation[] = isDelta
      ? [
          { z: stations[0].z - 0.12, rx: 0.015, ryTop: 0.015, ryBot: 0.015, yOffset: 1.56 },
          { z: stations[0].z + 0.35, rx: 0.14, ryTop: 0.12, ryBot: 0.10, yOffset: 1.57, chines: 0.25 },
          { z: stations[0].z + 0.90, rx: 0.25, ryTop: 0.20, ryBot: 0.17, yOffset: 1.59, chines: 0.4 },
          { z: stations[0].z + 1.38, rx: 0.32, ryTop: 0.25, ryBot: 0.21, yOffset: 1.60, chines: 0.5 },
        ]
      : spec.id === 'sf14_horizon'
        ? [
            { z: stations[0].z - 0.08, rx: 0.025, ryTop: 0.025, ryBot: 0.025, yOffset: 1.60 },
            { z: stations[0].z + 0.28, rx: 0.20, ryTop: 0.18, ryBot: 0.16, yOffset: 1.62 },
            { z: stations[0].z + 0.72, rx: 0.365, ryTop: 0.325, ryBot: 0.285, yOffset: 1.64 },
            { z: stations[0].z + 1.05, rx: 0.445, ryTop: 0.39, ryBot: 0.335, yOffset: 1.65 },
          ]
        : [
            { z: stations[0].z - 0.10, rx: 0.018, ryTop: 0.018, ryBot: 0.018, yOffset: 1.58 },
            { z: stations[0].z + 0.30, rx: 0.145, ryTop: 0.132, ryBot: 0.12, yOffset: 1.59 },
            { z: stations[0].z + 0.70, rx: 0.25, ryTop: 0.228, ryBot: 0.208, yOffset: 1.60 },
            { z: stations[0].z + 1.12, rx: 0.34, ryTop: 0.30, ryBot: 0.272, yOffset: 1.615 },
          ];
    const radomeGeo = trackGeo(buildLoftedFuselage(radomeStations, 32, 2));
    const radome = new THREE.Mesh(radomeGeo, radomeMat);
    radome.castShadow = true;
    root.add(radome);

    // Titanium static lightning diverter strips along radome
    const stripGeo = trackGeo(new THREE.BoxGeometry(0.014, 0.014, isDelta ? 1.15 : 0.78));
    for (const ang of [0.35, -0.35, Math.PI * 0.5, -Math.PI * 0.5]) {
      const strip = new THREE.Mesh(stripGeo, titaniumMat);
      strip.position.set(
        Math.cos(ang) * (isDelta ? 0.18 : 0.21),
        (isDelta ? 1.58 : 1.61) + Math.sin(ang) * (isDelta ? 0.14 : 0.18),
        stations[0].z + (isDelta ? 0.75 : 0.58)
      );
      strip.rotation.x = Math.sin(ang) * 0.16;
      strip.rotation.y = -Math.cos(ang) * 0.16;
      root.add(strip);
    }

    // Precision stepped air-data pitot probe + side AoA sensor vane
    const pitotGeo = trackGeo(new THREE.CylinderGeometry(0.009, 0.020, isDelta ? 0.94 : 0.54, 10));
    pitotGeo.rotateX(Math.PI / 2);
    const pitot = new THREE.Mesh(pitotGeo, titaniumMat);
    pitot.position.set(0, isDelta ? 1.56 : 1.585, stations[0].z - (isDelta ? 0.44 : 0.28));
    root.add(pitot);

    const aoaVaneGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.018, 0.12));
    for (const side of [-1, 1]) {
      const vane = new THREE.Mesh(aoaVaneGeo, titaniumMat);
      vane.position.set(side * 0.50, 1.58, stations[0].z + 1.85);
      vane.rotation.z = side * 0.1;
      root.add(vane);
    }

    // Sculpted lofted aerodynamic dorsal spine fairing (blends rear canopy seamlessly into tail fin)
    const spineZStart = isDelta ? -2.25 : spec.id === 'sf14_horizon' ? -2.15 : -1.75;
    const spineZEnd = isDelta ? 5.65 : spec.id === 'sf14_horizon' ? 5.95 : 4.95;
    const spineStations: FuselageStation[] = [
      { z: spineZStart, rx: 0.46, ryTop: 0.28, ryBot: 0.08, yOffset: isDelta ? 2.15 : 2.26 },
      { z: spineZStart + 1.4, rx: 0.42, ryTop: 0.26, ryBot: 0.08, yOffset: isDelta ? 2.24 : 2.34 },
      { z: spineZStart + 3.2, rx: 0.33, ryTop: 0.22, ryBot: 0.08, yOffset: isDelta ? 2.22 : 2.34 },
      { z: spineZEnd - 1.1, rx: 0.20, ryTop: 0.16, ryBot: 0.08, yOffset: isDelta ? 2.16 : 2.28 },
      { z: spineZEnd, rx: 0.08, ryTop: 0.09, ryBot: 0.06, yOffset: isDelta ? 2.10 : 2.20 },
    ];
    const spineGeo = trackGeo(buildLoftedFuselage(spineStations, 20));
    const spine = new THREE.Mesh(spineGeo, accentMat);
    spine.castShadow = true;
    spine.receiveShadow = true;
    root.add(spine);

    const bladeGeo = trackGeo(new THREE.BoxGeometry(0.032, 0.28, 0.24));
    const topAnt = new THREE.Mesh(bladeGeo, darkMetalMat);
    topAnt.position.set(0, isDelta ? 2.54 : 2.66, 0.6 * lenScale);
    topAnt.rotation.x = -0.35;
    root.add(topAnt);
    const bellyAnt = new THREE.Mesh(bladeGeo, darkMetalMat);
    bellyAnt.position.set(0, 0.94, -1.5 * lenScale);
    bellyAnt.rotation.x = 0.42;
    root.add(bellyAnt);

    // Fuselage side cabin windows on SF-14 Horizon Executive Cruiser
    if (spec.id === 'sf14_horizon') {
      const winGeo = trackGeo(new THREE.BoxGeometry(0.05, 0.26, 0.34));
      const winMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x0f172a,
          emissive: 0xfef3c7,
          emissiveIntensity: 0.25,
          roughness: 0.08,
          metalness: 0.85,
        })
      );
      for (const side of [-1, 1]) {
        for (let w = 0; w < 5; w++) {
          const win = new THREE.Mesh(winGeo, winMat);
          win.position.set(side * 0.96, 1.88, -1.8 + w * 0.78);
          root.add(win);
        }
      }
    }

    // ------------------------------------------------------------------
    // 2. ENGINE INTAKES / NACELLES & MULTI-PETAL EXHAUST NOZZLES
    // ------------------------------------------------------------------
    const afterburners: THREE.Mesh[] = [];
    const burnerCores: THREE.Mesh[] = [];
    const shockDiamonds: THREE.Mesh[] = [];

    const flameGeo = trackGeo(new THREE.ConeGeometry(0.36, 3.8, 16));
    flameGeo.rotateX(Math.PI / 2);
    flameGeo.translate(0, 0, 1.9);
    const coreGeo = trackGeo(new THREE.ConeGeometry(0.21, 1.9, 12));
    coreGeo.rotateX(Math.PI / 2);
    coreGeo.translate(0, 0, 0.95);
    const diamondGeo = trackGeo(new THREE.OctahedronGeometry(0.14, 0));

    const flameMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.6,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const coreMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfff3c4,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const diamondMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );

    const registerBurner = (x: number, y: number, z: number, scaleBase: number) => {
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(x, y, z);
      flame.scale.set(scaleBase, scaleBase, 0.01);
      flame.visible = false;
      root.add(flame);
      afterburners.push(flame);

      const core = new THREE.Mesh(coreGeo, coreMat);
      core.position.set(x, y, z);
      core.scale.set(scaleBase * 0.8, scaleBase * 0.8, 0.01);
      core.visible = false;
      root.add(core);
      burnerCores.push(core);

      const dia = new THREE.Mesh(diamondGeo, diamondMat);
      dia.position.set(x, y, z + 0.95);
      dia.visible = false;
      root.add(dia);
      shockDiamonds.push(dia);
    };

    if (spec.id === 'sf14_horizon') {
      // Executive jet: Aft fuselage pylon-mounted twin high-bypass sculpted turbofan nacelles
      for (const side of [-1, 1]) {
        const pylonGeo = trackGeo(new THREE.BoxGeometry(0.76, 0.20, 1.55));
        const pylon = new THREE.Mesh(pylonGeo, darkMetalMat);
        pylon.position.set(side * 0.92, 1.88, 3.65);
        pylon.rotation.z = side * 0.14;
        root.add(pylon);

        const nacGroup = new THREE.Group();
        nacGroup.position.set(side * 1.42, 1.98, 3.72);
        const cowlStations: FuselageStation[] = [
          { z: -1.48, rx: 0.43, ryTop: 0.43, ryBot: 0.43, yOffset: 0 },
          { z: -0.92, rx: 0.50, ryTop: 0.50, ryBot: 0.50, yOffset: 0 },
          { z: 0.25, rx: 0.49, ryTop: 0.49, ryBot: 0.49, yOffset: 0 },
          { z: 1.05, rx: 0.44, ryTop: 0.44, ryBot: 0.44, yOffset: 0 },
          { z: 1.48, rx: 0.37, ryTop: 0.37, ryBot: 0.37, yOffset: 0 },
        ];
        const nacGeo = trackGeo(buildLoftedFuselage(cowlStations, 28, 2));
        const nac = new THREE.Mesh(nacGeo, hullMat);
        nac.castShadow = true;
        nacGroup.add(nac);

        const lipGeo = trackGeo(new THREE.TorusGeometry(0.425, 0.056, 12, 28));
        const lip = new THREE.Mesh(lipGeo, titaniumMat);
        lip.position.z = -1.44;
        nacGroup.add(lip);

        const fan = buildCompressorFan(0.39, 18, titaniumMat, darkMetalMat, ductBlackMat, trackGeo);
        fan.position.z = -1.32;
        nacGroup.add(fan);

        // Thrust reverser metallic seam band
        const trBandGeo = trackGeo(new THREE.TorusGeometry(0.485, 0.018, 8, 24));
        const trBand = new THREE.Mesh(trBandGeo, darkMetalMat);
        trBand.position.z = 0.55;
        nacGroup.add(trBand);

        const nozzle = buildExhaustNozzle(0.34, 0.72, titaniumMat, darkMetalMat, ductBlackMat, heatTitaniumMat, trackGeo);
        nozzle.position.z = 1.48;
        nacGroup.add(nozzle);

        root.add(nacGroup);
        registerBurner(side * 1.42, 1.98, 5.45, 0.56);
      }
    } else if (spec.id === 'sf7x_albatross') {
      // Twin-engine supersonic side intakes + twin side-by-side variable exhaust nozzles
      for (const side of [-1, 1]) {
        const intake = buildSideIntake(side, 0.70, 0.72, 4.4, hullMat, darkMetalMat, titaniumMat, ductBlackMat, trackGeo);
        intake.position.set(side * 0.96, 1.56, -0.85);
        root.add(intake);

        const nozzle = buildExhaustNozzle(0.44, 1.05, titaniumMat, darkMetalMat, ductBlackMat, heatTitaniumMat, trackGeo);
        nozzle.position.set(side * 0.54, 1.62, 7.55);
        root.add(nozzle);
        registerBurner(side * 0.54, 1.62, 7.98, 0.85);
      }
    } else {
      // SF-22 Peregrine: sleek twin cheek intakes feeding single aft afterburner nozzle
      for (const side of [-1, 1]) {
        const intake = buildSideIntake(side, 0.56, 0.64, 3.8, hullMat, darkMetalMat, titaniumMat, ductBlackMat, trackGeo);
        intake.position.set(side * 0.82, 1.58, -0.62);
        root.add(intake);
      }
      const nozzle = buildExhaustNozzle(0.47, 1.02, titaniumMat, darkMetalMat, ductBlackMat, heatTitaniumMat, trackGeo);
      nozzle.position.set(0, 1.62, 6.52);
      root.add(nozzle);
      registerBurner(0, 1.62, 6.95, 0.92);
    }

    // ------------------------------------------------------------------
    // 3. TRUE NACA CAMBERED AIRFOIL WINGS, LERX, CANARDS, FLAPS & AILERONS
    // ------------------------------------------------------------------
    const halfSpan = spec.wingSpanM * 0.5;
    let wingStations: AirfoilSpanStation[];
    if (spec.id === 'sf7x_albatross') {
      // Blended cropped delta planform with sharp leading-edge sweep
      wingStations = [
        { x: 0.72, leadZ: -3.15, chord: 6.85, thickness: 0.085, y: 1.56, twistDeg: 0, camber: 0.012 },
        { x: 1.85, leadZ: -1.65, chord: 5.55, thickness: 0.078, y: 1.52, twistDeg: -0.5, camber: 0.014 },
        { x: 4.10, leadZ: 0.65, chord: 3.35, thickness: 0.068, y: 1.46, twistDeg: -1.5, camber: 0.015 },
        { x: halfSpan, leadZ: 2.55, chord: 1.55, thickness: 0.055, y: 1.40, twistDeg: -2.2, camber: 0.01 },
      ];
      // Forward supersonic canards (distinct visual silhouette!)
      const canardStations: AirfoilSpanStation[] = [
        { x: 0.68, leadZ: -4.2, chord: 1.55, thickness: 0.065, y: 1.72, twistDeg: 0, camber: 0.006 },
        { x: 2.25, leadZ: -3.15, chord: 0.58, thickness: 0.045, y: 1.78, twistDeg: -1, camber: 0.005 },
      ];
      const rCanardGeo = trackGeo(buildLoftedWing(canardStations, 12));
      const rCanard = new THREE.Mesh(rCanardGeo, accentMat);
      rCanard.castShadow = true;
      const lCanard = rCanard.clone();
      lCanard.scale.x = -1;
      root.add(rCanard, lCanard);
    } else if (spec.id === 'sf14_horizon') {
      // High-aspect swept executive touring wing with slight positive dihedral
      wingStations = [
        { x: 0.72, leadZ: -1.65, chord: 3.65, thickness: 0.125, y: 1.38, twistDeg: 1.0, camber: 0.025 },
        { x: 2.45, leadZ: -0.82, chord: 2.75, thickness: 0.11, y: 1.50, twistDeg: 0.2, camber: 0.022 },
        { x: 4.85, leadZ: 0.42, chord: 1.92, thickness: 0.095, y: 1.66, twistDeg: -1.2, camber: 0.02 },
        { x: halfSpan, leadZ: 1.45, chord: 1.15, thickness: 0.08, y: 1.82, twistDeg: -2.4, camber: 0.015 },
      ];
    } else {
      // SF-22 Peregrine: crisp tapered trainer wing with gentle sweep & LERX fillet
      wingStations = [
        { x: 0.68, leadZ: -1.95, chord: 4.05, thickness: 0.11, y: 1.48, twistDeg: 0.5, camber: 0.02 },
        { x: 1.85, leadZ: -1.05, chord: 3.05, thickness: 0.098, y: 1.49, twistDeg: 0, camber: 0.02 },
        { x: 3.95, leadZ: 0.12, chord: 2.15, thickness: 0.085, y: 1.51, twistDeg: -1.2, camber: 0.018 },
        { x: halfSpan, leadZ: 1.05, chord: 1.25, thickness: 0.072, y: 1.53, twistDeg: -2.0, camber: 0.015 },
      ];
    }

    const rightWingGeo = trackGeo(buildLoftedWing(wingStations, 24));
    rightWingGeo.setAttribute('uv2', rightWingGeo.attributes.uv);
    const rightWing = new THREE.Mesh(rightWingGeo, hullMat);
    rightWing.castShadow = true;
    rightWing.receiveShadow = true;
    root.add(rightWing);

    const leftWing = rightWing.clone();
    leftWing.scale.x = -1;
    root.add(leftWing);

    // Smooth blended wing-root LERX strake fillets (eliminates sharp tube-to-wing seam)
    const lerxStations: AirfoilSpanStation[] = [
      { x: 0.62, leadZ: wingStations[0].leadZ - 1.35, chord: 2.35, thickness: 0.085, y: wingStations[0].y + 0.04 },
      { x: 1.18, leadZ: wingStations[0].leadZ - 0.15, chord: 1.45, thickness: 0.06, y: wingStations[0].y + 0.01 },
    ];
    const rLerxGeo = trackGeo(buildLoftedWing(lerxStations, 12));
    const rLerx = new THREE.Mesh(rLerxGeo, darkMetalMat);
    rLerx.castShadow = true;
    const lLerx = rLerx.clone();
    lLerx.scale.x = -1;
    root.add(rLerx, lLerx);

    // Wingtip Fairing Rails / Blended Winglets / Nav + Strobe Lights
    const navBulbGeo = trackGeo(new THREE.SphereGeometry(0.095, 10, 10));
    const redNavMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.8 })
    );
    const greenNavMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 1.8 })
    );
    const whiteNavMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0xf8fafc, emissiveIntensity: 1.8 })
    );
    const tipY = wingStations[wingStations.length - 1].y;
    const tipLeadZ = wingStations[wingStations.length - 1].leadZ;
    const tipChord = wingStations[wingStations.length - 1].chord;

    for (const side of [-1, 1]) {
      if (spec.id === 'sf14_horizon') {
        // Sculpted upturned blended winglet
        const wlStations: AirfoilSpanStation[] = [
          { x: 0, leadZ: -0.45, chord: 0.95, thickness: 0.07, y: 0 },
          { x: 0.16, leadZ: -0.1, chord: 0.62, thickness: 0.05, y: 0.98 },
        ];
        const wlGeo = trackGeo(buildLoftedWing(wlStations, 10));
        const winglet = new THREE.Mesh(wlGeo, accentMat);
        winglet.position.set(side * (halfSpan - 0.04), tipY, tipLeadZ + 0.55);
        if (side < 0) winglet.scale.x = -1;
        winglet.castShadow = true;
        root.add(winglet);
      } else {
        const railGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.14, tipChord * 1.18));
        const rail = new THREE.Mesh(railGeo, accentMat);
        rail.position.set(side * (halfSpan + 0.03), tipY, tipLeadZ + tipChord * 0.52);
        root.add(rail);
      }

      const bulb = new THREE.Mesh(navBulbGeo, side < 0 ? redNavMat : greenNavMat);
      bulb.position.set(side * (halfSpan + 0.06), tipY + 0.02, tipLeadZ + 0.16);
      root.add(bulb);
      navLights.push(bulb);

      // Underwing teardrop flap-track actuator fairings (3 per wing)
      const ftsStations: FuselageStation[] = [
        { z: -0.45, rx: 0.02, ryTop: 0.02, ryBot: 0.03, yOffset: 0 },
        { z: -0.05, rx: 0.068, ryTop: 0.045, ryBot: 0.088, yOffset: -0.02 },
        { z: 0.42, rx: 0.058, ryTop: 0.04, ryBot: 0.075, yOffset: -0.01 },
        { z: 0.88, rx: 0.016, ryTop: 0.016, ryBot: 0.02, yOffset: 0 },
      ];
      const fairingGeo = trackGeo(buildLoftedFuselage(ftsStations, 12, 2));
      for (const frac of [0.30, 0.48, 0.68]) {
        const fx = wingStations[0].x + (halfSpan - wingStations[0].x) * frac;
        const fLead = THREE.MathUtils.lerp(wingStations[0].leadZ, tipLeadZ, frac);
        const fChord = THREE.MathUtils.lerp(wingStations[0].chord, tipChord, frac);
        const fY = THREE.MathUtils.lerp(wingStations[0].y, tipY, frac);
        const fMesh = new THREE.Mesh(fairingGeo, darkMetalMat);
        fMesh.position.set(side * fx, fY - 0.10, fLead + fChord * 0.68);
        fMesh.castShadow = true;
        root.add(fMesh);
      }

      // Wing trailing-edge static discharge wicks
      const wickGeo = trackGeo(new THREE.CylinderGeometry(0.005, 0.009, 0.24, 5));
      wickGeo.rotateX(Math.PI / 2);
      for (const wf of [0.78, 0.90]) {
        const wx = wingStations[0].x + (halfSpan - wingStations[0].x) * wf;
        const wLead = THREE.MathUtils.lerp(wingStations[0].leadZ, tipLeadZ, wf);
        const wChord = THREE.MathUtils.lerp(wingStations[0].chord, tipChord, wf);
        const wY = THREE.MathUtils.lerp(wingStations[0].y, tipY, wf);
        const wick = new THREE.Mesh(wickGeo, darkMetalMat);
        wick.position.set(side * wx, wY, wLead + wChord + 0.10);
        root.add(wick);
      }
    }

    // Dorsal & belly anti-collision red rotating beacons
    const beaconGeo = trackGeo(new THREE.SphereGeometry(0.068, 10, 10));
    const dorsalBeacon = new THREE.Mesh(beaconGeo, redNavMat);
    dorsalBeacon.position.set(0, isDelta ? 2.50 : 2.60, -0.35 * lenScale);
    const bellyBeacon = new THREE.Mesh(beaconGeo, redNavMat);
    bellyBeacon.position.set(0, 0.98, 0.55 * lenScale);
    root.add(dorsalBeacon, bellyBeacon);
    navLights.push(dorsalBeacon, bellyBeacon);

    // SF-7X Albatross ventral tail stability strakes
    if (isDelta) {
      const strakeGeo = trackGeo(new THREE.BoxGeometry(0.05, 0.34, 2.05));
      for (const side of [-1, 1]) {
        const strake = new THREE.Mesh(strakeGeo, darkMetalMat);
        strake.position.set(side * 0.72, 1.05, 4.95);
        strake.rotation.z = side * 0.38;
        root.add(strake);
      }
    }

    // Dual recessed wing-root Landing Lights (tucked flush into intake shoulder)
    const llGeo = trackGeo(new THREE.CircleGeometry(0.068, 12));
    const llBezelGeo = trackGeo(new THREE.RingGeometry(0.068, 0.095, 12));
    const llMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfefce8,
        emissive: 0xfef9c3,
        emissiveIntensity: 1.6,
      })
    );
    for (const side of [-1, 1]) {
      const ll = new THREE.Mesh(llGeo, llMat);
      ll.position.set(side * 1.12, 1.46, isDelta ? -1.85 : -1.35);
      ll.rotation.y = Math.PI;
      const bezel = new THREE.Mesh(llBezelGeo, darkMetalMat);
      bezel.position.set(side * 1.12, 1.46, isDelta ? -1.855 : -1.355);
      bezel.rotation.y = Math.PI;
      root.add(ll, bezel);
      landingLights.push(ll);
    }

    // Sweep-aligned tapered airfoil Trailing-Edge Ailerons & Flaps (zero floating gaps!)
    const buildControlSurface = (
      xIn: number,
      xOut: number,
      mat: THREE.Material,
      chordFrac: number
    ) => {
      const sampleTE = (x: number) => {
        for (let s = 0; s < wingStations.length - 1; s++) {
          const a = wingStations[s];
          const b = wingStations[s + 1];
          if (x >= a.x && x <= b.x) {
            const t = (x - a.x) / Math.max(0.001, b.x - a.x);
            return {
              teZ: THREE.MathUtils.lerp(a.leadZ + a.chord, b.leadZ + b.chord, t),
              y: THREE.MathUtils.lerp(a.y, b.y, t),
              chord: THREE.MathUtils.lerp(a.chord, b.chord, t) * chordFrac,
            };
          }
        }
        const last = wingStations[wingStations.length - 1];
        return { teZ: last.leadZ + last.chord, y: last.y, chord: last.chord * chordFrac };
      };
      const sIn = sampleTE(xIn);
      const sOut = sampleTE(xOut);
      const midX = (xIn + xOut) * 0.5;
      const hingeZIn = sIn.teZ - sIn.chord * 0.65;
      const hingeZOut = sOut.teZ - sOut.chord * 0.65;
      const pivotZ = (hingeZIn + hingeZOut) * 0.5;
      const pivotY = (sIn.y + sOut.y) * 0.5;

      const geo = trackGeo(
        buildLoftedWing(
          [
            { x: xIn - midX, leadZ: hingeZIn - pivotZ, chord: sIn.chord, thickness: 0.08, y: sIn.y - pivotY, camber: 0.01 },
            { x: xOut - midX, leadZ: hingeZOut - pivotZ, chord: sOut.chord, thickness: 0.07, y: sOut.y - pivotY, camber: 0.01 },
          ],
          8
        )
      );
      const pRight = new THREE.Group();
      pRight.position.set(midX, pivotY, pivotZ);
      const mR = new THREE.Mesh(geo, mat);
      mR.castShadow = true;
      pRight.add(mR);

      const pLeft = new THREE.Group();
      pLeft.position.set(-midX, pivotY, pivotZ);
      const mL = new THREE.Mesh(geo, mat);
      mL.scale.x = -1;
      mL.castShadow = true;
      pLeft.add(mL);

      root.add(pLeft, pRight);
      return { left: pLeft, right: pRight };
    };

    const ailerons = buildControlSurface(halfSpan * 0.56, halfSpan * 0.92, accentMat, 0.22);
    const flaps = buildControlSurface(wingStations[0].x + 0.16, halfSpan * 0.53, hullMat, 0.26);
    const aileronLeft = ailerons.left;
    const aileronRight = ailerons.right;
    const flapLeft = flaps.left;
    const flapRight = flaps.right;

    // ------------------------------------------------------------------
    // 4. HORIZONTAL STABILATORS & VERTICAL TAIL(S) WITH LIVERY DECAL
    // ------------------------------------------------------------------
    const elevatorPivot = new THREE.Group();
    const isTTail = spec.id === 'sf14_horizon';
    elevatorPivot.position.set(0, isTTail ? 4.28 : 1.66, isTTail ? 6.95 : isDelta ? 6.25 : 5.25);

    const stabStations: AirfoilSpanStation[] = [
      { x: isTTail ? 0.08 : 0.42, leadZ: -0.75, chord: isTTail ? 1.42 : 1.78, thickness: 0.08, y: 0 },
      { x: isTTail ? 2.55 : 2.65, leadZ: 0.25, chord: isTTail ? 0.65 : 0.85, thickness: 0.06, y: isTTail ? -0.04 : -0.06 },
    ];
    const rStabGeo = trackGeo(buildLoftedWing(stabStations, 12));
    const rStab = new THREE.Mesh(rStabGeo, isTTail ? hullMat : accentMat);
    rStab.castShadow = true;
    const lStab = rStab.clone();
    lStab.scale.x = -1;
    elevatorPivot.add(rStab, lStab);
    root.add(elevatorPivot);

    // Vertical tail fin geometry (leading edge sweeps cleanly backward via rotateY(-PI/2))
    const vStabShape = new THREE.Shape();
    vStabShape.moveTo(0, 0);
    vStabShape.lineTo(1.75, isTTail ? 2.38 : 2.42);
    vStabShape.lineTo(2.98, isTTail ? 2.38 : 2.42);
    vStabShape.lineTo(2.72, 0);
    vStabShape.closePath();
    const vStabGeo = trackGeo(
      new THREE.ExtrudeGeometry(vStabShape, {
        depth: 0.11,
        bevelEnabled: true,
        bevelThickness: 0.035,
        bevelSize: 0.03,
        bevelSegments: 2,
      })
    );
    vStabGeo.translate(0, 0, -0.055);
    vStabGeo.rotateY(-Math.PI / 2);

    const rudderGeo = trackGeo(new THREE.BoxGeometry(0.085, 1.95, 0.56));
    const rudderPivot = new THREE.Group();
    rudderPivot.position.set(0, 2.25, isTTail ? 6.85 : 6.08);
    const rudderMesh = new THREE.Mesh(rudderGeo, accentMat);
    rudderMesh.position.set(0, 0.98, 0.24);
    rudderPivot.add(rudderMesh);

    if (spec.id === 'sf7x_albatross') {
      // Twin canted supersonic fins with functional animated twin rudders
      rudderPivot.visible = false;
      root.add(rudderPivot);
      for (const side of [-1, 1]) {
        const finGroup = new THREE.Group();
        finGroup.position.set(side * 0.96, 2.08, 4.35);
        finGroup.rotation.z = -side * 0.26;
        const fin = new THREE.Mesh(vStabGeo, tailMat);
        fin.castShadow = true;
        finGroup.add(fin);

        const rPivot = new THREE.Group();
        rPivot.position.set(0, 0.18, 2.65);
        const rMesh = new THREE.Mesh(rudderGeo, accentMat);
        rMesh.position.set(0, 0.95, 0.24);
        rPivot.add(rMesh);
        finGroup.add(rPivot);
        rudderPivots.push(rPivot);

        root.add(finGroup);
      }
    } else {
      const finZ = isTTail ? 4.35 : 3.65;
      const fin = new THREE.Mesh(vStabGeo, tailMat);
      fin.position.set(0, isTTail ? 2.02 : 2.15, finZ);
      fin.castShadow = true;
      root.add(fin);
      root.add(rudderPivot);
      rudderPivots.push(rudderPivot);
    }

    const tailStrobe = new THREE.Mesh(navBulbGeo, whiteNavMat);
    tailStrobe.position.set(0, isTTail ? 4.46 : 4.62, isTTail ? 7.2 : 6.35);
    root.add(tailStrobe);
    navLights.push(tailStrobe);

    // ------------------------------------------------------------------
    // 5. DETAILED 3D COCKPIT INTERIOR + FRAMED BUBBLE CANOPY
    // ------------------------------------------------------------------
    const cockpitZ = isDelta ? -3.65 : isTTail ? -3.55 : -3.05;
    const cockpitAnchor = new THREE.Object3D();
    cockpitAnchor.position.set(0, 2.49, cockpitZ - 0.12);
    root.add(cockpitAnchor);

    // Matte anti-glare cockpit tub + sculpted side consoles + switch rows & dials
    const tubGeo = trackGeo(new THREE.BoxGeometry(1.06, 0.56, 2.32));
    const tub = new THREE.Mesh(tubGeo, cockpitMatteMat);
    tub.position.set(0, 1.82, cockpitZ + 0.05);
    root.add(tub);

    const switchKnobGeo = trackGeo(new THREE.CylinderGeometry(0.011, 0.013, 0.022, 8));
    const dialKnobGeo = trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.018, 10));
    const switchGreenMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x34d399 }));
    const switchAmberMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf59e0b }));

    for (const side of [-1, 1]) {
      const consoleGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.22, 1.48));
      const con = new THREE.Mesh(consoleGeo, consoleMat);
      con.position.set(side * 0.42, 1.98, cockpitZ - 0.05);
      root.add(con);

      // Sloped recessed bezel plate + row of toggle switches & rotary knobs
      const plate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.015, 1.24)), darkMetalMat);
      plate.position.set(side * 0.42, 2.095, cockpitZ - 0.05);
      root.add(plate);

      for (let sw = 0; sw < 7; sw++) {
        const zPos = cockpitZ - 0.52 + sw * 0.14;
        const knob = new THREE.Mesh(sw % 2 === 0 ? dialKnobGeo : switchKnobGeo, sw === 2 ? switchGreenMat : sw === 5 ? switchAmberMat : titaniumMat);
        knob.position.set(side * (0.40 + (sw % 2) * 0.045), 2.112, zPos);
        root.add(knob);
      }
    }

    // Sculpted anti-glare glareshield shroud + annunciator caution/warning LED strip
    const glareGeo = trackGeo(new THREE.BoxGeometry(0.96, 0.068, 0.28));
    const glare = new THREE.Mesh(glareGeo, cockpitMatteMat);
    glare.position.set(0, 2.22, cockpitZ - 0.71);
    root.add(glare);

    const annunStrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.82, 0.022, 0.032)), darkMetalMat);
    annunStrip.position.set(0, 2.256, cockpitZ - 0.585);
    root.add(annunStrip);

    const ledGeo = trackGeo(new THREE.BoxGeometry(0.032, 0.012, 0.008));
    const ledMats = [
      trackMat(new THREE.MeshBasicMaterial({ color: 0x22c55e })),
      trackMat(new THREE.MeshBasicMaterial({ color: 0xf59e0b })),
      trackMat(new THREE.MeshBasicMaterial({ color: 0x38bdf8 })),
      trackMat(new THREE.MeshBasicMaterial({ color: 0x22c55e })),
    ];
    for (let li = 0; li < 4; li++) {
      const lx = li < 2 ? -0.30 + li * 0.052 : 0.24 + (li - 2) * 0.052;
      const led = new THREE.Mesh(ledGeo, ledMats[li]);
      led.position.set(lx, 2.256, cockpitZ - 0.567);
      root.add(led);
    }

    // Standby analog attitude & compass pods flanking the HUD
    const podGeo = trackGeo(new THREE.CylinderGeometry(0.042, 0.042, 0.04, 16));
    podGeo.rotateX(Math.PI / 2);
    const podFaceGeo = trackGeo(new THREE.CircleGeometry(0.034, 14));
    const podFaceMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x0b1727 }));
    for (const sx of [-0.36, 0.36]) {
      const pod = new THREE.Mesh(podGeo, darkMetalMat);
      pod.position.set(sx, 2.285, cockpitZ - 0.62);
      const face = new THREE.Mesh(podFaceGeo, podFaceMat);
      face.position.set(sx, 2.285, cockpitZ - 0.598);
      root.add(pod, face);
    }

    // Detailed Contoured Ejection Seat (bolsters, cushions, harness, rails, pull loop)
    const seatGroup = new THREE.Group();
    seatGroup.position.set(0, 1.85, cockpitZ + 0.62);
    seatGroup.add(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.52, 0.14, 0.48)), rubberMat));
    // Side thigh bolsters
    for (const side of [-1, 1]) {
      const bolster = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.16, 0.46)), consoleMat);
      bolster.position.set(side * 0.25, 0.07, -0.02);
      const rail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.96, 0.06)), darkMetalMat);
      rail.position.set(side * 0.23, 0.48, 0.29);
      rail.rotation.x = -0.18;
      const strap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.055, 0.58, 0.02)), consoleMat);
      strap.position.set(side * 0.11, 0.42, 0.11);
      strap.rotation.x = -0.18;
      seatGroup.add(bolster, rail, strap);
    }
    const backrest = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.48, 0.72, 0.14)), rubberMat);
    backrest.position.set(0, 0.38, 0.2);
    backrest.rotation.x = -0.18;
    seatGroup.add(backrest);
    const headrest = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 0.24, 0.16)), consoleMat);
    headrest.position.set(0, 0.78, 0.26);
    seatGroup.add(headrest);
    // Yellow/orange ejection pull loop between knees
    const pullLoop = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.055, 0.012, 8, 16)), warningOrangeMat);
    pullLoop.position.set(0, 0.10, -0.22);
    pullLoop.rotation.x = Math.PI / 2 - 0.3;
    seatGroup.add(pullLoop);
    root.add(seatGroup);

    // Notched metallic throttle quadrant gate + animated throttle lever (left console)
    const gate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.11, 0.032, 0.24)), titaniumMat);
    gate.position.set(-0.38, 2.095, cockpitZ - 0.14);
    root.add(gate);

    const throttleLever = new THREE.Group();
    throttleLever.position.set(-0.38, 2.04, cockpitZ - 0.14);
    const tShaft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.028, 0.17, 0.028)), titaniumMat);
    tShaft.position.y = 0.085;
    const tGrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.115, 0.048, 0.068)), darkMetalMat);
    tGrip.position.y = 0.18;
    throttleLever.add(tShaft, tGrip);
    root.add(throttleLever);

    // Animated HOTAS Control Stick (center) with boot collar & trigger button
    const stickBoot = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.065, 0.08, 12)), rubberMat);
    stickBoot.position.set(0, 1.86, cockpitZ - 0.12);
    root.add(stickBoot);
    const controlStick = new THREE.Group();
    controlStick.position.set(0, 1.82, cockpitZ - 0.12);
    const sShaft = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.018, 0.026, 0.27, 8)), darkMetalMat);
    sShaft.position.y = 0.135;
    const sGrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.045, 0.095, 0.055)), rubberMat);
    sGrip.position.set(0, 0.27, 0.015);
    const sHat = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.014, 8, 8)), warningOrangeMat);
    sHat.position.set(0, 0.32, 0.01);
    controlStick.add(sShaft, sGrip, sHat);
    root.add(controlStick);

    // Animated Rudder Pedals
    const rudderPedals = new THREE.Group();
    rudderPedals.position.set(0, 1.85, cockpitZ - 0.45);
    const pedalGeo = trackGeo(new THREE.BoxGeometry(0.1, 0.14, 0.03));
    for (const side of [-1, 1]) {
      const ped = new THREE.Mesh(pedalGeo, titaniumMat);
      ped.position.set(side * 0.16, 0, 0);
      rudderPedals.add(ped);
    }
    root.add(rudderPedals);

    // Dual-Panel High-Res Cockpit MFD CanvasTexture (768x320) + Raised Bezel & Softkeys
    const mfdCanvas = document.createElement('canvas');
    mfdCanvas.width = 768;
    mfdCanvas.height = 320;
    const mfdCtx = mfdCanvas.getContext('2d')!;
    const mfdTexture = new THREE.CanvasTexture(mfdCanvas);
    mfdTexture.colorSpace = THREE.SRGBColorSpace;
    mfdTexture.anisotropy = maxAnisotropy;
    textures.push(mfdTexture);

    const mfdBezelGroup = new THREE.Group();
    mfdBezelGroup.position.set(0, 2.20, cockpitZ - 0.43);
    mfdBezelGroup.rotation.x = -0.16;

    const mfdBacking = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.90, 0.39, 0.024)), darkMetalMat);
    mfdBacking.position.z = -0.016;
    mfdBezelGroup.add(mfdBacking);

    const mfdMat = trackMat(new THREE.MeshBasicMaterial({ map: mfdTexture }));
    const mfdScreen = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.84, 0.34)), mfdMat);
    mfdBezelGroup.add(mfdScreen);

    // Raised perimeter anodized aluminum MFD bezel bars + center divider
    const barHGeo = trackGeo(new THREE.BoxGeometry(0.89, 0.024, 0.022));
    const barVGeo = trackGeo(new THREE.BoxGeometry(0.026, 0.388, 0.022));
    const topBar = new THREE.Mesh(barHGeo, consoleMat); topBar.position.set(0, 0.182, 0.004);
    const botBar = new THREE.Mesh(barHGeo, consoleMat); botBar.position.set(0, -0.182, 0.004);
    const leftBar = new THREE.Mesh(barVGeo, consoleMat); leftBar.position.set(-0.432, 0, 0.004);
    const rightBar = new THREE.Mesh(barVGeo, consoleMat); rightBar.position.set(0.432, 0, 0.004);
    const midBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.018, 0.37, 0.02)), consoleMat);
    midBar.position.set(0.025, 0, 0.005);
    mfdBezelGroup.add(topBar, botBar, leftBar, rightBar, midBar);

    // Perimeter OSB softkey push-buttons
    const osbGeo = trackGeo(new THREE.BoxGeometry(0.028, 0.014, 0.012));
    for (let k = 0; k < 8; k++) {
      const bx = -0.35 + k * 0.10;
      const bTop = new THREE.Mesh(osbGeo, titaniumMat); bTop.position.set(bx, 0.182, 0.016);
      const bBot = new THREE.Mesh(osbGeo, titaniumMat); bBot.position.set(bx, -0.182, 0.016);
      mfdBezelGroup.add(bTop, bBot);
    }
    root.add(mfdBezelGroup);

    // Subtle cockpit instrument bounce glow lights (cool MFD + warm console accent)
    const instLight = new THREE.PointLight(0x38bdf8, 0.48, 2.2);
    instLight.position.set(0, 2.24, cockpitZ - 0.32);
    const ambLight = new THREE.PointLight(0xf59e0b, 0.18, 1.8);
    ambLight.position.set(-0.35, 2.15, cockpitZ + 0.05);
    root.add(instLight, ambLight);

    // HUD Optical Combiner Glass Frame with Twin Anodized Side Mounting Brackets
    const hudGlass = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.32, 0.19, 0.008)),
      trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x34d399,
          transparent: true,
          opacity: 0.12,
          depthWrite: false,
        })
      )
    );
    hudGlass.position.set(0, 2.40, cockpitZ - 0.58);
    hudGlass.rotation.x = -0.36;
    root.add(hudGlass);

    const hudBracketGeo = trackGeo(new THREE.BoxGeometry(0.009, 0.175, 0.016));
    for (const side of [-1, 1]) {
      const brk = new THREE.Mesh(hudBracketGeo, darkMetalMat);
      brk.position.set(side * 0.162, 2.385, cockpitZ - 0.582);
      brk.rotation.x = -0.36;
      root.add(brk);
    }
    const hudProj = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.032, 0.14)), darkMetalMat);
    hudProj.position.set(0, 2.275, cockpitZ - 0.59);
    root.add(hudProj);

    // Slimmer, higher-arched structural canopy windscreen bow framing the upper panorama cleanly
    const bowGeo = trackGeo(new THREE.TorusGeometry(0.56, 0.022, 10, 28, Math.PI));
    const frontBow = new THREE.Mesh(bowGeo, darkMetalMat);
    frontBow.position.set(0, 2.09, cockpitZ - 0.64);
    frontBow.scale.set(0.98, 1.24, 1.0);
    frontBow.rotation.x = 0.46;
    root.add(frontBow);

    const midBow = new THREE.Mesh(bowGeo, darkMetalMat);
    midBow.position.set(0, 2.08, cockpitZ + 0.18);
    midBow.scale.set(1.01, 1.18, 1.0);
    midBow.rotation.x = 0.06;
    root.add(midBow);

    const rearBow = new THREE.Mesh(bowGeo, darkMetalMat);
    rearBow.position.set(0, 2.05, cockpitZ + 0.90);
    rearBow.rotation.x = -0.32;
    root.add(rearBow);

    const railGeoSill = trackGeo(new THREE.BoxGeometry(0.065, 0.065, 2.65));
    const sealGeoSill = trackGeo(new THREE.BoxGeometry(0.022, 0.018, 2.62));
    for (const side of [-1, 1]) {
      const sill = new THREE.Mesh(railGeoSill, darkMetalMat);
      sill.position.set(side * 0.54, 2.04, cockpitZ + 0.08);
      const seal = new THREE.Mesh(sealGeoSill, rubberMat);
      seal.position.set(side * 0.52, 2.078, cockpitZ + 0.08);
      const latch = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.026, 0.032, 0.12)), titaniumMat);
      latch.position.set(side * 0.505, 2.07, cockpitZ - 0.25);
      root.add(sill, seal, latch);
    }

    // Smooth Catmull-Rom lofted aerodynamic bubble canopy glass
    const canopyStations: FuselageStation[] = [
      { z: cockpitZ - 1.38, rx: 0.08, ryTop: 0.06, ryBot: 0.01, yOffset: 2.02 },
      { z: cockpitZ - 0.92, rx: 0.42, ryTop: 0.40, ryBot: 0.01, yOffset: 2.03 },
      { z: cockpitZ - 0.35, rx: 0.56, ryTop: 0.62, ryBot: 0.01, yOffset: 2.04 },
      { z: cockpitZ + 0.32, rx: 0.55, ryTop: 0.63, ryBot: 0.01, yOffset: 2.04 },
      { z: cockpitZ + 1.05, rx: 0.48, ryTop: 0.46, ryBot: 0.01, yOffset: 2.05 },
      { z: cockpitZ + 1.85, rx: 0.34, ryTop: 0.24, ryBot: 0.01, yOffset: 2.12 },
    ];
    const canopyGeo = trackGeo(buildLoftedFuselage(canopyStations, 36, 3));
    const canopy = new THREE.Mesh(canopyGeo, canopyMat);
    canopy.renderOrder = 5;
    root.add(canopy);

    // ------------------------------------------------------------------
    // 6. DETAILED RETRACTABLE TRICYCLE LANDING GEAR + SPINNING WHEELS
    // ------------------------------------------------------------------
    const buildGearLeg = (strutHeight: number, wheelRadius: number, twinWheel: boolean) => {
      const pivot = new THREE.Group();
      const steerPivot = new THREE.Group();
      pivot.add(steerPivot);

      // Upper oleo cylinder + lower chrome shock piston
      const upperGeo = trackGeo(new THREE.CylinderGeometry(0.072, 0.068, strutHeight * 0.58, 14));
      const upper = new THREE.Mesh(upperGeo, hullMat);
      upper.position.y = -strutHeight * 0.28;
      upper.castShadow = true;
      steerPivot.add(upper);

      const pistonGeo = trackGeo(new THREE.CylinderGeometry(0.048, 0.046, strutHeight * 0.52, 14));
      const piston = new THREE.Mesh(pistonGeo, titaniumMat);
      piston.position.y = -strutHeight * 0.72;
      piston.castShadow = true;
      steerPivot.add(piston);

      // Articulated torque scissor links (upper + lower)
      const scissorGeo = trackGeo(new THREE.BoxGeometry(0.028, 0.19, 0.036));
      const scissorU = new THREE.Mesh(scissorGeo, titaniumMat);
      scissorU.position.set(0, -strutHeight * 0.53, -0.095);
      scissorU.rotation.x = 0.65;
      const scissorL = new THREE.Mesh(scissorGeo, titaniumMat);
      scissorL.position.set(0, -strutHeight * 0.69, -0.095);
      scissorL.rotation.x = -0.65;
      steerPivot.add(scissorU, scissorL);

      // Hydraulic drag brace + retraction actuator
      const braceGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.024, strutHeight * 0.72, 8));
      const brace = new THREE.Mesh(braceGeo, darkMetalMat);
      brace.position.set(0, -strutHeight * 0.34, 0.20);
      brace.rotation.x = 0.54;
      pivot.add(brace);

      // Dual LED taxi/landing lamp bar on nose strut
      if (twinWheel) {
        const lampBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.06, 0.07)), darkMetalMat);
        lampBar.position.set(0, -strutHeight * 0.42, -0.085);
        steerPivot.add(lampBar);
        for (const lx of [-0.045, 0.045]) {
          const lens = new THREE.Mesh(llGeo, llMat);
          lens.position.set(lx, -strutHeight * 0.42, -0.122);
          lens.scale.setScalar(0.45);
          lens.rotation.y = Math.PI;
          steerPivot.add(lens);
          landingLights.push(lens);
        }
      }

      // Sculpted outer gear bay door with interior structural ribs
      const doorGeo = trackGeo(new THREE.BoxGeometry(0.038, strutHeight * 0.64, 0.44));
      const door = new THREE.Mesh(doorGeo, hullMat);
      door.position.set(twinWheel ? 0.17 : 0.19, -strutHeight * 0.34, 0);
      pivot.add(door);

      // Beveled pneumatic LatheGeometry tire profile (rounded sidewalls + flat tread patch)
      const hw = 0.102;
      const rIn = wheelRadius * 0.50;
      const rMid = wheelRadius * 0.80;
      const tirePts = [
        new THREE.Vector2(rIn, -hw * 0.85),
        new THREE.Vector2(rMid, -hw),
        new THREE.Vector2(wheelRadius * 0.96, -hw * 0.72),
        new THREE.Vector2(wheelRadius, -hw * 0.42),
        new THREE.Vector2(wheelRadius, hw * 0.42),
        new THREE.Vector2(wheelRadius * 0.96, hw * 0.72),
        new THREE.Vector2(rMid, hw),
        new THREE.Vector2(rIn, hw * 0.85),
      ];
      const tireGeo = trackGeo(new THREE.LatheGeometry(tirePts, 24));
      tireGeo.rotateZ(Math.PI / 2);
      const hubGeo = trackGeo(new THREE.CylinderGeometry(rIn * 1.05, rIn * 1.05, hw * 1.55, 16));
      hubGeo.rotateZ(Math.PI / 2);
      const spokeGeo = trackGeo(new THREE.BoxGeometry(hw * 1.72, rIn * 0.24, rIn * 1.85));
      const brakeGeo = trackGeo(new THREE.CylinderGeometry(rIn * 0.95, rIn * 0.95, 0.04, 16));
      brakeGeo.rotateZ(Math.PI / 2);

      const addWheelAt = (ox: number) => {
        const wGroup = new THREE.Group();
        wGroup.position.set(ox, -strutHeight, 0);
        const tire = new THREE.Mesh(tireGeo, rubberMat);
        tire.castShadow = true;
        const hub = new THREE.Mesh(hubGeo, titaniumMat);
        const s1 = new THREE.Mesh(spokeGeo, darkMetalMat);
        const s2 = new THREE.Mesh(spokeGeo, darkMetalMat);
        s2.rotation.x = Math.PI / 3;
        const s3 = new THREE.Mesh(spokeGeo, darkMetalMat);
        s3.rotation.x = (Math.PI * 2) / 3;
        wGroup.add(tire, hub, s1, s2, s3);
        if (!twinWheel) {
          const brake = new THREE.Mesh(brakeGeo, heatTitaniumMat);
          brake.position.x = -ox * 0.1 - 0.08;
          wGroup.add(brake);
        }
        steerPivot.add(wGroup);
        wheels.push(wGroup);
      };

      if (twinWheel) {
        addWheelAt(-0.145);
        addWheelAt(0.145);
      } else {
        addWheelAt(0);
      }

      return { pivot, steerPivot };
    };

    const noseLeg = buildGearLeg(1.04, 0.24, true);
    noseLeg.pivot.position.set(0, 1.28, -3.72 * lenScale);
    root.add(noseLeg.pivot);

    const leftLeg = buildGearLeg(1.07, 0.31, false);
    leftLeg.pivot.position.set(-1.38, 1.38, 0.85);
    root.add(leftLeg.pivot);

    const rightLeg = buildGearLeg(1.07, 0.31, false);
    rightLeg.pivot.position.set(1.38, 1.38, 0.85);
    root.add(rightLeg.pivot);

    return {
      root,
      spec,
      cockpitAnchor,
      aileronLeft,
      aileronRight,
      flapLeft,
      flapRight,
      elevatorPivot,
      rudderPivot,
      rudderPivots,
      noseGearPivot: noseLeg.pivot,
      noseWheelSteer: noseLeg.steerPivot,
      leftGearPivot: leftLeg.pivot,
      rightGearPivot: rightLeg.pivot,
      wheels,
      throttleLever,
      controlStick,
      rudderPedals,
      afterburners,
      burnerCores,
      shockDiamonds,
      landingLights,
      mfdCanvas,
      mfdCtx,
      mfdTexture,
      navLights,
      dispose: () => {
        geos.forEach((g) => g.dispose());
        mats.forEach((m) => m.dispose());
        textures.forEach((t) => t.dispose());
      },
    };
  }

  public static updateCockpitMFD(rig: AircraftRig, telemetry: FlightTelemetry): void {
    const ctx = rig.mfdCtx;
    const w = rig.mfdCanvas.width;
    const h = rig.mfdCanvas.height;

    ctx.fillStyle = '#050b14';
    ctx.fillRect(0, 0, w, h);

    // Bezel frames
    ctx.strokeStyle = '#1e3a5f';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 404, h - 8);
    ctx.strokeRect(416, 4, w - 420, h - 8);

    // --- LEFT PANEL: Primary Flight Display (Artificial Horizon + Speed/Alt Tapes) ---
    const cx = 206;
    const cy = 152;
    ctx.save();
    ctx.beginPath();
    ctx.rect(86, 42, 240, 224);
    ctx.clip();

    ctx.translate(cx, cy);
    ctx.rotate(THREE.MathUtils.degToRad(telemetry.rollDeg));
    const pitchPx = telemetry.pitchDeg * 3.4;

    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(-260, -260 + pitchPx, 520, 260);
    ctx.fillStyle = '#78350f';
    ctx.fillRect(-260, pitchPx, 520, 260);
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-260, pitchPx);
    ctx.lineTo(260, pitchPx);
    ctx.stroke();

    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 1.6;
    for (const deg of [-30, -20, -10, 10, 20, 30]) {
      const y = pitchPx - deg * 3.4;
      ctx.beginPath();
      ctx.moveTo(-36, y);
      ctx.lineTo(36, y);
      ctx.stroke();
    }
    ctx.restore();

    // Fixed yellow flight director boresight
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - 28, cy);
    ctx.lineTo(cx - 9, cy);
    ctx.lineTo(cx, cy + 8);
    ctx.lineTo(cx + 9, cy);
    ctx.lineTo(cx + 28, cy);
    ctx.stroke();

    // Airspeed Tape (left) & Altitude Tape (right)
    ctx.fillStyle = 'rgba(8, 16, 28, 0.9)';
    ctx.fillRect(10, 42, 72, 224);
    ctx.fillRect(330, 42, 72, 224);

    ctx.fillStyle = '#34d399';
    ctx.font = 'bold 20px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('IAS', 46, 68);
    ctx.fillText(`${Math.round(telemetry.airspeedKts)}`, 46, 158);
    ctx.font = '13px monospace';
    ctx.fillText(`M${telemetry.mach.toFixed(2)}`, 46, 248);

    ctx.font = 'bold 20px monospace';
    ctx.fillText('ALT', 366, 68);
    ctx.fillText(`${Math.round(telemetry.altitudeFt)}`, 366, 158);
    ctx.font = '13px monospace';
    ctx.fillText(`${Math.round(telemetry.verticalSpeedFpm)}`, 366, 248);

    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 20px monospace';
    ctx.fillText(`HDG ${String(Math.round(telemetry.headingDeg) % 360).padStart(3, '0')}°`, cx, 30);

    // --- RIGHT PANEL: Engine Indication & Systems (EIS) ---
    ctx.textAlign = 'left';
    const rx = 434;
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 16px monospace';
    ctx.fillText('ENGINE & SYSTEMS', rx, 34);

    const engColor =
      telemetry.engineState === 'RUNNING'
        ? '#22c55e'
        : telemetry.engineState === 'STARTING'
          ? '#f59e0b'
          : '#ef4444';
    ctx.fillStyle = engColor;
    ctx.font = 'bold 22px monospace';
    ctx.fillText(`ENG: ${telemetry.engineState}`, rx, 68);

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(rx, 86, 280, 22);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(rx, 86, Math.min(280, (telemetry.engineRpmPct / 100) * 280), 22);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 15px monospace';
    ctx.fillText(`RPM ${Math.round(telemetry.engineRpmPct)}%   THR ${Math.round(telemetry.throttlePct)}%`, rx + 8, 103);

    ctx.fillStyle = telemetry.gearDown ? '#22c55e' : '#94a3b8';
    ctx.font = 'bold 19px monospace';
    ctx.fillText(`GEAR:  ${telemetry.gearDown ? 'DOWN [3G]' : 'RETRACTED'}`, rx, 148);

    ctx.fillStyle = telemetry.flapsOn ? '#38bdf8' : '#94a3b8';
    ctx.fillText(`FLAPS: ${telemetry.flapsOn ? 'TAKEOFF' : 'CLEAN'}`, rx, 180);

    ctx.fillStyle = telemetry.brakesOn ? '#f59e0b' : '#94a3b8';
    ctx.fillText(`BRAKE: ${telemetry.brakesOn ? 'APPLIED' : 'OFF'}`, rx, 206);

    // Phase 3.0 Autopilot + Flight Handling Mode + Wind/Wingman row
    const ap = telemetry.autopilot;
    const apFlags = [
      ap.master ? 'AP' : 'MAN',
      ap.altHold ? 'ALT' : '',
      ap.hdgHold ? 'HDG' : '',
      ap.spdHold ? 'SPD' : '',
      ap.vsHold ? 'VS' : '',
    ].filter(Boolean).join(' ');
    ctx.fillStyle = ap.master ? '#22c55e' : '#94a3b8';
    ctx.font = 'bold 16px monospace';
    ctx.fillText(`${apFlags}  [${telemetry.handlingMode.toUpperCase()}]`, rx, 238);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '14px monospace';
    const wmTxt = telemetry.wingmanEnabled ? `WM ${Math.round(telemetry.wingmanActualDistM)}M` : 'WM OFF';
    ctx.fillText(
      `AOA ${telemetry.aoaDeg.toFixed(1)}° ${telemetry.gForce.toFixed(1)}G · ${wmTxt} · W${Math.round(telemetry.windSpeedKts)}KT`,
      rx,
      264
    );

    if (telemetry.stallWarning || telemetry.overspeedWarning) {
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(14, 276, w - 28, 34);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = 'bold 20px monospace';
      ctx.fillText(
        telemetry.stallWarning ? 'STALL WARNING — LOWER NOSE' : 'OVERSPEED — REDUCE THROTTLE',
        w / 2,
        300
      );
    }

    rig.mfdTexture.needsUpdate = true;
  }
}
