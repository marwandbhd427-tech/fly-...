import * as THREE from 'three';
import {
  AirportDefinition,
  MAIN_AIRPORT,
  NORTH_AIRSTRIP,
  SETTLEMENTS,
  TerrainGenerator,
} from './TerrainGenerator';
import { WeatherManager } from './WeatherManager';
import { Waypoint } from './types';
import {
  createBarkPBR,
  createConcretePanelPBR,
  createCorrugatedMetalPBR,
  createCurtainWallGlassPBR,
  createGraniteRockPBR,
  createRunwayAsphaltDetailPBR,
  createSoftCloudAlphaTexture,
} from './MaterialLibrary';
import { AssetManager } from './AssetManager';

export interface WorldQualityConfig {
  terrainSegments: number;
  oceanSegments: number;
  coniferCount: number;
  broadleafCount: number;
  shrubCount: number;
  rockCount: number;
  cloudLayerCount: number;
}

interface CloudSpriteData {
  x: number;
  y: number;
  z: number;
  speedScale: number;
  shade: number;
}

const _tmpColor = new THREE.Color();
const _cloudTopTint = new THREE.Color();
const _cloudBotTint = new THREE.Color();
const _windVec2 = new THREE.Vector2();

/**
 * Lightweight, dependency-free geometry merger for static instanced tree species.
 * Preserves optional UV and vertex color attributes for bark PBR and foliage AO shading.
 */
function mergeSimpleGeos(
  geos: THREE.BufferGeometry[],
  keepColors = false,
  keepUvs = false
): THREE.BufferGeometry {
  let totalVerts = 0;
  const nonIndexed = geos.map((g) => {
    const ni = g.index ? g.toNonIndexed() : g.clone();
    ni.computeVertexNormals();
    totalVerts += ni.attributes.position.count;
    return ni;
  });

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = keepColors ? new Float32Array(totalVerts * 3) : null;
  const uvs = keepUvs ? new Float32Array(totalVerts * 2) : null;

  let offset = 0;
  for (const g of nonIndexed) {
    const p = g.attributes.position as THREE.BufferAttribute;
    const n = g.attributes.normal as THREE.BufferAttribute;
    positions.set(p.array as Float32Array, offset * 3);
    normals.set(n.array as Float32Array, offset * 3);
    if (colors && g.attributes.color) {
      colors.set((g.attributes.color as THREE.BufferAttribute).array as Float32Array, offset * 3);
    } else if (colors) {
      colors.fill(1, offset * 3, (offset + p.count) * 3);
    }
    if (uvs && g.attributes.uv) {
      uvs.set((g.attributes.uv as THREE.BufferAttribute).array as Float32Array, offset * 2);
    }
    offset += p.count;
    g.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  if (colors) out.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  if (uvs) out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return out;
}

export class WorldManager {
  public readonly terrain: TerrainGenerator;
  public readonly root: THREE.Group;

  private oceanMat: THREE.ShaderMaterial;
  private oceanMesh: THREE.Mesh;
  private cloudsPoints: THREE.Points | null = null;
  private cloudMat: THREE.ShaderMaterial | null = null;
  private cloudSprites: CloudSpriteData[] = [];
  private towerRadar: THREE.Group | null = null;
  private windsockPivot: THREE.Group | null = null;
  private windsockCone: THREE.Mesh | null = null;
  private reilMats: THREE.MeshStandardMaterial[] = [];
  private runwayNightLights: THREE.MeshStandardMaterial[] = [];
  private waypointMeshes: THREE.Group[] = [];
  private activeWaypoints: Waypoint[] = [];
  private beaconRingMat: THREE.MeshStandardMaterial;
  private disposableGeos: THREE.BufferGeometry[] = [];
  private disposableMats: THREE.Material[] = [];
  private disposableTextures: THREE.Texture[] = [];

  constructor(
    scene: THREE.Scene,
    maxAnisotropy: number,
    quality: WorldQualityConfig
  ) {
    this.terrain = new TerrainGenerator(4219);
    this.root = new THREE.Group();
    this.root.name = 'SkyforceWorld';
    scene.add(this.root);

    // 1. Multi-biome Procedural Island Terrain + Distant Horizon Silhouettes
    const { colorMap, bumpMap } = TerrainGenerator.createTerrainDetailTextures(maxAnisotropy);
    const heightmapInfo = this.terrain.buildHeightmapTexture(128);
    this.disposableTextures.push(colorMap, bumpMap, heightmapInfo.texture);
    const terrainGroup = this.terrain.buildTerrainMeshes(colorMap, bumpMap, quality.terrainSegments);
    this.root.add(terrainGroup);

    // 2. Vertex-Displaced Gerstner Wave Ocean with Reef Depth, Foam & Whitecaps
    const oceanSegs = quality.oceanSegments;
    const oceanGeo = new THREE.PlaneGeometry(2, 2, oceanSegs, oceanSegs);
    oceanGeo.rotateX(-Math.PI / 2);
    // Radially stretch vertices non-linearly so waves are dense near aircraft & stretch to 36km horizon
    const oPos = oceanGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < oPos.count; i++) {
      const ux = oPos.getX(i);
      const uz = oPos.getZ(i);
      const dist = Math.hypot(ux, uz);
      const radialScale = dist > 0.0001 ? Math.pow(dist, 2.35) * 14000 : 0;
      const sx = dist > 0.0001 ? (ux / dist) * radialScale : 0;
      const sz = dist > 0.0001 ? (uz / dist) * radialScale : 0;
      oPos.setXYZ(i, sx, 0, sz);
    }
    oceanGeo.computeBoundingSphere();
    this.disposableGeos.push(oceanGeo);

    this.oceanMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: new THREE.Vector3(0.4, 0.7, -0.5) },
        uSunColor: { value: new THREE.Color(0xfff4d6) },
        uSkyHorizon: { value: new THREE.Color(0xaed2ee) },
        uSkyZenith: { value: new THREE.Color(0x2867a8) },
        uFogColor: { value: new THREE.Color(0xaed2ee) },
        uFogDensity: { value: 0.00014 },
        uDayFactor: { value: 1.0 },
        uWindStrength: { value: 0.3 },
        uWindDir: { value: new THREE.Vector2(0.8, 0.6) },
        uCloudShadowStrength: { value: 0.25 },
        uAircraftPos: { value: new THREE.Vector3(0, 50, 0) },
        uAircraftAlt: { value: 50.0 },
        uHeightmap: { value: heightmapInfo.texture },
        uMapBounds: {
          value: new THREE.Vector4(
            heightmapInfo.minX,
            heightmapInfo.minZ,
            heightmapInfo.maxX - heightmapInfo.minX,
            heightmapInfo.maxZ - heightmapInfo.minZ
          ),
        },
      },
      vertexShader: `
        uniform float uTime;
        uniform float uWindStrength;
        uniform vec2 uWindDir;
        varying vec3 vWorldPos;
        varying float vWaveCrest;

        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float dist = length(cameraPosition.xz - wp.xz);
          float dispFade = 1.0 - smoothstep(600.0, 4200.0, dist);
          float amp = (0.35 + uWindStrength * 1.45) * dispFade;

          vec2 d1 = normalize(uWindDir + vec2(0.15, -0.25));
          vec2 d2 = normalize(vec2(-d1.y, d1.x) + d1 * 0.4);
          float w1 = sin(dot(wp.xz, d1) * 0.042 + uTime * 1.45);
          float w2 = sin(dot(wp.xz, d2) * 0.078 + uTime * 1.92);
          float h = (w1 * 0.62 + w2 * 0.38) * amp;

          wp.y += h;
          vWorldPos = wp.xyz;
          vWaveCrest = clamp((w1 * 0.6 + w2 * 0.4) * 0.5 + 0.5, 0.0, 1.0);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSkyHorizon;
        uniform vec3 uSkyZenith;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform float uDayFactor;
        uniform float uWindStrength;
        uniform vec2 uWindDir;
        uniform float uCloudShadowStrength;
        uniform vec3 uAircraftPos;
        uniform float uAircraftAlt;
        uniform sampler2D uHeightmap;
        uniform vec4 uMapBounds;
        varying vec3 vWorldPos;
        varying float vWaveCrest;

        float wave(vec2 p, vec2 dir, float freq, float speed) {
          return sin(dot(p, dir) * freq + uTime * speed);
        }
        float oHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float oNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(oHash(i), oHash(i + vec2(1.0, 0.0)), f.x),
            mix(oHash(i + vec2(0.0, 1.0)), oHash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }

        void main() {
          vec2 p = vWorldPos.xz;
          float dist = length(cameraPosition - vWorldPos);
          float detailFade = 1.0 - smoothstep(900.0, 7500.0, dist);
          float chop = 0.85 + uWindStrength * 1.15;

          // Multi-octave capillary wave normals
          float nx = (
            wave(p, vec2(0.8, 0.6), 0.062, 1.55) * 0.095 +
            wave(p, vec2(-0.5, 0.86), 0.145, 2.25) * 0.055 +
            wave(p, vec2(0.95, -0.3), 0.31, 3.1) * 0.03 +
            wave(p, vec2(-0.22, -0.97), 0.62, 4.2) * 0.016
          ) * chop;
          float nz = (
            wave(p, vec2(0.6, -0.8), 0.071, 1.4) * 0.095 +
            wave(p, vec2(0.45, 0.89), 0.165, 2.05) * 0.055 +
            wave(p, vec2(-0.7, -0.7), 0.34, 2.85) * 0.03 +
            wave(p, vec2(0.92, 0.38), 0.58, 3.9) * 0.016
          ) * chop;

          vec3 N = normalize(vec3(nx * detailFade, 1.0, nz * detailFade));
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(uSunDir);

          // Sample island heightmap for shallow reefs & coastal surf foam
          vec2 hUv = (p - uMapBounds.xy) / uMapBounds.zw;
          float terrainH = -22.0;
          if (hUv.x > 0.0 && hUv.x < 1.0 && hUv.y > 0.0 && hUv.y < 1.0) {
            float rawH = texture2D(uHeightmap, hUv).r;
            terrainH = rawH * 64.0 - 22.0;
          }
          float shallowMask = smoothstep(-16.0, -0.3, terrainH);
          float surfZone = smoothstep(-7.0, -0.05, terrainH);

          // Schlick Fresnel reflection
          float ndv = max(dot(N, V), 0.0);
          float fresnel = clamp(0.04 + 0.92 * pow(1.0 - ndv, 4.2), 0.0, 1.0);

          vec3 R = reflect(-V, N);
          vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, clamp(R.y * 0.72, 0.0, 1.0));

          // Depth-graded ocean colors + subsurface turquoise crest scattering
          vec3 deepWater = mix(vec3(0.01, 0.036, 0.08), vec3(0.018, 0.12, 0.22), uDayFactor);
          vec3 midWater = mix(vec3(0.018, 0.06, 0.105), vec3(0.035, 0.25, 0.34), uDayFactor);
          vec3 reefWater = mix(vec3(0.03, 0.12, 0.15), vec3(0.08, 0.50, 0.49), uDayFactor);

          float swell = 0.5 + 0.5 * wave(p, vec2(0.7, 0.7), 0.025, 0.85);
          vec3 waterBase = mix(deepWater, midWater, swell * 0.44);
          waterBase = mix(waterBase, reefWater, shallowMask * 0.74);

          // Subsurface backlit emerald scatter through wave crests
          float sss = pow(vWaveCrest, 3.0) * pow(max(dot(V, -L), 0.0), 2.5) * 0.26 * uDayFactor;
          waterBase += vec3(0.06, 0.38, 0.34) * sss;

          vec3 col = mix(waterBase, skyRefl, fresnel * (1.0 - shallowMask * 0.24));

          // Open-ocean wind-driven whitecaps
          float capNoise = 0.5 + 0.5 * wave(p, vec2(0.84, 0.54), 0.11, 2.2) * wave(p, vec2(-0.5, 0.86), 0.09, 1.7);
          float whitecap = smoothstep(0.72 - uWindStrength * 0.24, 0.94, vWaveCrest * capNoise) * uWindStrength * 0.52 * detailFade;
          vec3 foamCol = mix(vec3(0.32, 0.40, 0.48), vec3(0.92, 0.96, 0.99), uDayFactor);
          col = mix(col, foamCol, clamp(whitecap, 0.0, 0.65));

          // Animated white coastal surf foam hugging shoreline
          if (surfZone > 0.01) {
            float foamWave = 0.5 + 0.5 * sin(terrainH * 2.5 - uTime * 2.1 + wave(p, vec2(0.4, 0.9), 0.065, 0.55));
            float foam = smoothstep(0.30, 0.88, surfZone) * smoothstep(0.32, 0.85, foamWave);
            float shoreEdge = smoothstep(-1.5, -0.05, terrainH) * 0.72;
            float totalFoam = clamp((foam * 0.68 + shoreEdge) * detailFade, 0.0, 0.9);
            col = mix(col, foamCol, totalFoam);
          }

          // Crisp solar glitter path + broad atmospheric sheen
          vec3 H = normalize(L + V);
          float spec = pow(max(dot(N, H), 0.0), 220.0) * 1.55 * uDayFactor;
          float broadSpec = pow(max(dot(N, H), 0.0), 28.0) * 0.16 * uDayFactor;
          col += uSunColor * (spec + broadSpec);

          // Drifting cloud shadows across the ocean matching terrain shadows
          vec2 cUv = p * 0.00042 - uWindDir * uTime * 0.008;
          float cloudN = oNoise(cUv) * 0.65 + oNoise(cUv * 2.1 + 4.3) * 0.35;
          float cloudSh = smoothstep(0.48, 0.76, cloudN) * uCloudShadowStrength;
          col *= (1.0 - cloudSh * 0.78);

          // Projected low-altitude aircraft contact/proximity shadow on water
          if (uAircraftAlt < 48.0) {
            vec2 sOff = uAircraftPos.xz - L.xz * (uAircraftAlt / max(0.28, L.y)) * 0.55;
            float sd = length(p - sOff);
            float sRad = 7.5 + uAircraftAlt * 0.22;
            float sFade = (1.0 - smoothstep(0.0, 48.0, uAircraftAlt)) * uDayFactor;
            float sMask = (1.0 - smoothstep(sRad * 0.25, sRad, sd)) * 0.42 * sFade;
            col *= (1.0 - sMask);
          }

          // Exponential squared fog matching scene
          float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
          col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.disposableMats.push(this.oceanMat);
    this.oceanMesh = new THREE.Mesh(oceanGeo, this.oceanMat);
    this.oceanMesh.position.y = 0;
    this.oceanMesh.receiveShadow = false;
    this.oceanMesh.frustumCulled = false;
    this.root.add(this.oceanMesh);

    // 3. Detailed Airports (Main KISF + Secondary KAUR)
    this.buildAirport(MAIN_AIRPORT, maxAnisotropy, true);
    this.buildAirport(NORTH_AIRSTRIP, maxAnisotropy, false);

    // 4. Settlements, Coastal Rocks & Lighthouse
    this.buildSettlements();
    this.buildCoastalRocks(quality.rockCount, maxAnisotropy);
    this.buildLighthouse(-960, 880);

    // 5. Realistic Multi-Species Instanced Vegetation (Conifers + Broadleaf + Shrubs)
    this.buildMultiSpeciesForests(quality.coniferCount, quality.broadleafCount, quality.shrubCount, maxAnisotropy);

    // 6. Soft Volumetric-Style Billboard Cloud Layers (sunlit tops, cool undersides)
    this.buildVolumetricClouds(quality.cloudLayerCount);

    // 7. Waypoint / Challenge Ring Material
    this.beaconRingMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.75,
      roughness: 0.28,
      metalness: 0.55,
      transparent: true,
      opacity: 0.85,
    });
    this.disposableMats.push(this.beaconRingMat);
  }

  private createRunwayTexture(maxAnisotropy: number, designator: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 2048;
    const ctx = canvas.getContext('2d')!;

    // Deep weathered asphalt base with subtle aggregate variation
    ctx.fillStyle = '#1f2329';
    ctx.fillRect(0, 0, 1024, 2048);

    // Broad tonal wear bands (center lane darkened slightly by jet blast & traffic)
    const laneGrad = ctx.createLinearGradient(0, 0, 1024, 0);
    laneGrad.addColorStop(0, 'rgba(20, 23, 28, 0.25)');
    laneGrad.addColorStop(0.18, 'rgba(54, 60, 68, 0.14)');
    laneGrad.addColorStop(0.5, 'rgba(12, 14, 18, 0.34)');
    laneGrad.addColorStop(0.82, 'rgba(54, 60, 68, 0.14)');
    laneGrad.addColorStop(1, 'rgba(20, 23, 28, 0.25)');
    ctx.fillStyle = laneGrad;
    ctx.fillRect(0, 0, 1024, 2048);

    // Fine mineral aggregate speckle
    for (let i = 0; i < 20000; i++) {
      const shade = 24 + ((i * 19) % 28);
      ctx.fillStyle = `rgba(${shade},${shade + 2},${shade + 5},0.55)`;
      ctx.fillRect((i * 73) % 1024, (i * 137) % 2048, 2 + (i % 3), 3 + (i % 4));
    }

    // Subtle longitudinal hairline tar cracks
    ctx.strokeStyle = 'rgba(12, 14, 18, 0.42)';
    ctx.lineWidth = 1.5;
    for (let c = 0; c < 14; c++) {
      let cx = 120 + ((c * 173) % 780);
      let cy = (c * 191) % 1600;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      for (let seg = 0; seg < 10; seg++) {
        cx += Math.sin(c * 3.1 + seg * 1.4) * 10;
        cy += 36 + ((seg * 17) % 24);
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }

    // Organic soft elliptical rubber touchdown deposits (replaces harsh uniform vertical black bars)
    const drawSkidCluster = (baseY: number) => {
      for (let s = 0; s < 34; s++) {
        const cx = 330 + ((s * 67) % 364);
        const cy = baseY + ((s * 53) % 260);
        const rx = 5 + (s % 5) * 3;
        const ry = 55 + (s % 6) * 28;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(rx, ry);
        const g = ctx.createRadialGradient(0, 0, 0.1, 0, 0, 1);
        g.addColorStop(0, 'rgba(8, 10, 13, 0.36)');
        g.addColorStop(0.55, 'rgba(10, 12, 15, 0.18)');
        g.addColorStop(1, 'rgba(10, 12, 15, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, 1, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    };
    drawSkidCluster(185);
    drawSkidCluster(1510);

    // Shoulder concrete border stripes
    ctx.fillStyle = '#d4a317';
    ctx.fillRect(14, 24, 10, 2000);
    ctx.fillRect(1000, 24, 10, 2000);

    // Crisp white runway edge lines
    ctx.fillStyle = '#e5e7eb';
    ctx.fillRect(44, 24, 16, 2000);
    ctx.fillRect(964, 24, 16, 2000);

    // Threshold piano keys (both ends)
    for (let k = 0; k < 10; k++) {
      const x = 86 + k * 88;
      ctx.fillRect(x, 38, 48, 100);
      ctx.fillRect(x, 2048 - 138, 48, 100);
    }

    // Runway numbers (pre-compressed vertically to compensate for runway length/width aspect ratio)
    ctx.save();
    ctx.fillStyle = '#e5e9f0';
    ctx.font = 'bold 124px sans-serif';
    ctx.textAlign = 'center';
    ctx.save();
    ctx.translate(512, 165);
    ctx.scale(1.15, 0.14);
    ctx.fillText(designator, 0, 0);
    ctx.restore();
    ctx.save();
    ctx.translate(512, 1882);
    ctx.rotate(Math.PI);
    ctx.scale(1.15, 0.14);
    ctx.fillText('18', 0, 0);
    ctx.restore();
    ctx.restore();

    // Dashed centerline (aspect-compensated crisp dashes)
    for (let y = 215; y < 1825; y += 84) {
      ctx.fillRect(503, y, 18, 34);
    }

    // Touchdown Zone Markers & Aiming Point Blocks (proportionally compact)
    ctx.fillRect(216, 290, 96, 48);
    ctx.fillRect(712, 290, 96, 48);
    ctx.fillRect(216, 1710, 96, 48);
    ctx.fillRect(712, 1710, 96, 48);

    for (const y of [410, 500, 1480, 1570]) {
      ctx.fillRect(300, y, 28, 32);
      ctx.fillRect(348, y, 28, 32);
      ctx.fillRect(648, y, 28, 32);
      ctx.fillRect(696, y, 28, 32);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAnisotropy;
    return tex;
  }

  private createApronTexture(maxAnisotropy: number): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#3b424d';
    ctx.fillRect(0, 0, 512, 512);

    // Concrete slab grid seams
    ctx.strokeStyle = 'rgba(20,24,30,0.45)';
    ctx.lineWidth = 2;
    for (let p = 0; p < 512; p += 64) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(512, p);
      ctx.stroke();
    }

    // Yellow aircraft parking bay T-lines & safety boxes
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(80, 0);
    ctx.lineTo(80, 512);
    ctx.stroke();

    for (const by of [110, 260, 410]) {
      ctx.beginPath();
      ctx.moveTo(80, by);
      ctx.lineTo(360, by);
      ctx.moveTo(310, by - 45);
      ctx.lineTo(310, by + 45);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(239,68,68,0.65)';
      ctx.strokeRect(210, by - 58, 175, 116);
      ctx.strokeStyle = '#facc15';
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAnisotropy;
    return tex;
  }

  private buildAirport(airport: AirportDefinition, maxAnisotropy: number, isMain: boolean): void {
    const group = new THREE.Group();
    group.name = `Airport_${airport.icao}`;
    group.position.set(airport.x, airport.elevation, airport.z);
    group.rotation.y = airport.headingRad;

    const rwyTex = this.createRunwayTexture(maxAnisotropy, '36');
    const rwyDetail = createRunwayAsphaltDetailPBR(maxAnisotropy);
    rwyDetail.normalMap.repeat.set(8, 96);
    rwyDetail.roughnessMap.repeat.set(8, 96);
    const apronTex = this.createApronTexture(maxAnisotropy);
    this.disposableTextures.push(rwyTex, rwyDetail.normalMap, rwyDetail.roughnessMap, apronTex);

    // Paved runway deck (box top stays strictly at y = 0.295 to match FlightPhysics)
    const rwyGeo = new THREE.BoxGeometry(airport.width, 0.35, airport.length);
    const rwyMat = new THREE.MeshStandardMaterial({
      map: rwyTex,
      normalMap: rwyDetail.normalMap,
      normalScale: new THREE.Vector2(0.20, 0.20),
      roughnessMap: rwyDetail.roughnessMap,
      roughness: 0.94,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.disposableGeos.push(rwyGeo);
    this.disposableMats.push(rwyMat);

    const runway = new THREE.Mesh(rwyGeo, rwyMat);
    runway.position.y = 0.12;
    runway.receiveShadow = true;
    group.add(runway);

    // Apron & Taxiway with painted markings
    const taxiMat = new THREE.MeshStandardMaterial({
      color: 0x333942,
      roughness: 0.88,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const apronMat = new THREE.MeshStandardMaterial({
      map: apronTex,
      roughness: 0.86,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const yellowLineMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.65 });
    this.disposableMats.push(taxiMat, apronMat, yellowLineMat);

    const taxiLen = airport.length * 0.78;
    const taxiGeo = new THREE.BoxGeometry(20, 0.25, taxiLen);
    const taxiLineGeo = new THREE.BoxGeometry(0.45, 0.27, taxiLen * 0.94);
    this.disposableGeos.push(taxiGeo, taxiLineGeo);
    const taxiway = new THREE.Mesh(taxiGeo, taxiMat);
    taxiway.position.set(airport.width * 0.5 + 34, 0.08, 0);
    taxiway.receiveShadow = true;
    const taxiLine = new THREE.Mesh(taxiLineGeo, yellowLineMat);
    taxiLine.position.set(airport.width * 0.5 + 34, 0.08, 0);
    group.add(taxiway, taxiLine);

    // Connector taxiways to both runway ends
    const connGeo = new THREE.BoxGeometry(36, 0.25, 22);
    this.disposableGeos.push(connGeo);
    for (const cz of [-airport.length * 0.36, 0, airport.length * 0.36]) {
      const conn = new THREE.Mesh(connGeo, taxiMat);
      conn.position.set(airport.width * 0.5 + 16, 0.08, cz);
      conn.receiveShadow = true;
      group.add(conn);
    }

    const apronGeo = new THREE.BoxGeometry(124, 0.28, 250);
    this.disposableGeos.push(apronGeo);
    const apron = new THREE.Mesh(apronGeo, apronMat);
    apron.position.set(airport.width * 0.5 + 98, 0.1, 65);
    apron.receiveShadow = true;
    group.add(apron);

    // Edge Lights + Green Threshold Bars + Red End Lights
    const lightCount = 38;
    const bulbGeo = new THREE.CylinderGeometry(0.28, 0.36, 0.72, 8);
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 0.4,
      roughness: 0.3,
    });
    const threshGreenMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x22c55e,
      emissiveIntensity: 1.4,
    });
    const endRedMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 1.4,
    });
    this.disposableGeos.push(bulbGeo);
    this.disposableMats.push(bulbMat, threshGreenMat, endRedMat);
    this.runwayNightLights.push(bulbMat, threshGreenMat, endRedMat);

    const edgeInst = new THREE.InstancedMesh(bulbGeo, bulbMat, lightCount);
    const dummy = new THREE.Object3D();
    let idx = 0;
    for (let i = 0; i < lightCount / 2; i++) {
      const zPos = -airport.length * 0.46 + (i / (lightCount / 2 - 1)) * airport.length * 0.92;
      dummy.position.set(-airport.width * 0.5 - 1.6, 0.45, zPos);
      dummy.updateMatrix();
      edgeInst.setMatrixAt(idx++, dummy.matrix);
      dummy.position.set(airport.width * 0.5 + 1.6, 0.45, zPos);
      dummy.updateMatrix();
      edgeInst.setMatrixAt(idx++, dummy.matrix);
    }
    edgeInst.computeBoundingSphere();
    group.add(edgeInst);

    for (let t = -3; t <= 3; t++) {
      const gLamp = new THREE.Mesh(bulbGeo, threshGreenMat);
      gLamp.position.set(t * 6.5, 0.45, airport.length * 0.49);
      const rLamp = new THREE.Mesh(bulbGeo, endRedMat);
      rLamp.position.set(t * 6.5, 0.45, -airport.length * 0.49);
      group.add(gLamp, rLamp);
    }

    // Shared architectural PBR materials (corrugated steel, precast concrete, mullioned glass)
    const wallPbr = createCorrugatedMetalPBR(maxAnisotropy, '#9aa5b1');
    const roofPbr = createCorrugatedMetalPBR(maxAnisotropy, '#33404e');
    const concretePbr = createConcretePanelPBR(maxAnisotropy);
    const glassTex = createCurtainWallGlassPBR(maxAnisotropy);
    this.disposableTextures.push(
      wallPbr.map, wallPbr.normalMap, wallPbr.roughnessMap,
      roofPbr.map, roofPbr.normalMap, roofPbr.roughnessMap,
      concretePbr.map, concretePbr.normalMap, concretePbr.roughnessMap,
      glassTex
    );

    const wallMat = new THREE.MeshStandardMaterial({
      map: wallPbr.map,
      normalMap: wallPbr.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: wallPbr.roughnessMap,
      roughness: 0.72,
      metalness: 0.34,
    });
    const concreteMat = new THREE.MeshStandardMaterial({
      map: concretePbr.map,
      normalMap: concretePbr.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: concretePbr.roughnessMap,
      roughness: 0.9,
      metalness: 0.05,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      map: roofPbr.map,
      normalMap: roofPbr.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: roofPbr.roughnessMap,
      roughness: 0.56,
      metalness: 0.62,
    });
    const accentMat = new THREE.MeshStandardMaterial({ color: 0x225178, roughness: 0.44, metalness: 0.42 });
    const glassMat = new THREE.MeshStandardMaterial({
      map: glassTex,
      color: 0xffffff,
      emissive: 0xe6a84c,
      emissiveMap: glassTex,
      emissiveIntensity: 0.14,
      roughness: 0.12,
      metalness: 0.84,
      envMapIntensity: 1.5,
    });
    const fuelWhiteMat = new THREE.MeshStandardMaterial({
      color: 0xcbd2d9,
      roughnessMap: concretePbr.roughnessMap,
      roughness: 0.58,
      metalness: 0.35,
    });
    const doorRibMat = new THREE.MeshStandardMaterial({
      map: roofPbr.map,
      normalMap: roofPbr.normalMap,
      color: 0x52606d,
      roughness: 0.62,
      metalness: 0.58,
    });
    this.disposableMats.push(wallMat, concreteMat, roofMat, accentMat, glassMat, fuelWhiteMat, doorRibMat);
    this.runwayNightLights.push(glassMat);

    // Detailed Hangars with curved structural steel arch ribs, overhanging fascia & warm-lit recessed bay
    const hangarInteriorMat = new THREE.MeshStandardMaterial({
      color: 0x1a1e24,
      emissive: 0xa46e2b,
      emissiveIntensity: 0.16,
      roughness: 0.92,
      metalness: 0.12,
    });
    const steelDarkMat = new THREE.MeshStandardMaterial({
      color: 0x1e252e,
      roughness: 0.45,
      metalness: 0.72,
    });
    const tireDarkMat = new THREE.MeshStandardMaterial({ color: 0x111318, roughness: 0.94, metalness: 0.05 });
    const hazardOrangeMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.55, metalness: 0.1 });
    const lampGlowMat = new THREE.MeshStandardMaterial({
      color: 0xfff8dc,
      emissive: 0xffe4a1,
      emissiveIntensity: 1.6,
    });
    this.disposableMats.push(hangarInteriorMat, steelDarkMat, tireDarkMat, hazardOrangeMat, lampGlowMat);
    this.runwayNightLights.push(lampGlowMat);

    const hangarCount = isMain ? 2 : 1;
    for (let h = 0; h < hangarCount; h++) {
      const hangarHi = new THREE.Group();
      const hz = 18 + h * 92;
      const hangarPos = new THREE.Vector3(airport.width * 0.5 + 150, 0, hz);

      const bodyGeo = new THREE.BoxGeometry(44, 13, 56);
      const roofGeo = new THREE.CylinderGeometry(22.2, 22.2, 57, 28, 1, false, 0, Math.PI);
      roofGeo.rotateZ(Math.PI / 2);
      roofGeo.rotateY(Math.PI / 2);
      const plinthGeo = new THREE.BoxGeometry(45.2, 1.4, 57.2);
      const fasciaGeo = new THREE.BoxGeometry(3.8, 1.6, 58.2);
      const archRibGeo = new THREE.TorusGeometry(22.35, 0.36, 8, 28, Math.PI);
      const bayRecessGeo = new THREE.BoxGeometry(1.6, 10.2, 34);
      const jambGeo = new THREE.BoxGeometry(1.8, 10.6, 1.6);
      const doorPanelGeo = new THREE.BoxGeometry(1.1, 10.2, 6.4);
      const stripeGeo = new THREE.BoxGeometry(44.8, 0.9, 56.8);
      const winBandGeo = new THREE.BoxGeometry(44.5, 1.6, 51);
      this.disposableGeos.push(bodyGeo, roofGeo, plinthGeo, fasciaGeo, archRibGeo, bayRecessGeo, jambGeo, doorPanelGeo, stripeGeo, winBandGeo);

      const body = new THREE.Mesh(bodyGeo, wallMat);
      body.position.y = 6.5;
      body.castShadow = true;
      body.receiveShadow = true;

      const plinth = new THREE.Mesh(plinthGeo, concreteMat);
      plinth.position.y = 0.7;
      plinth.receiveShadow = true;

      const roof = new THREE.Mesh(roofGeo, roofMat);
      roof.position.y = 13;
      roof.scale.set(1.0, 0.44, 1.0);
      roof.castShadow = true;

      // Overhanging steel fascia canopy along apron front
      const fascia = new THREE.Mesh(fasciaGeo, roofMat);
      fascia.position.set(-22.8, 11.4, 0);
      fascia.castShadow = true;

      // True curved steel arch ribs hugging the semicircular hangar roof
      for (let rz = -24; rz <= 24; rz += 8) {
        const rib = new THREE.Mesh(archRibGeo, steelDarkMat);
        rib.position.set(0, 13.0, rz);
        rib.scale.set(1.0, 0.44, 1.0);
        hangarHi.add(rib);
      }

      // Recessed warm-lit open hangar bay face + framing structural steel jamb columns
      const bayBack = new THREE.Mesh(bayRecessGeo, hangarInteriorMat);
      bayBack.position.set(-22.05, 5.2, 0);
      for (const side of [-1, 1]) {
        const jamb = new THREE.Mesh(jambGeo, steelDarkMat);
        jamb.position.set(-22.35, 5.3, side * 16.8);
        hangarHi.add(jamb);
      }
      const lightStrip = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.28, 28), lampGlowMat);
      lightStrip.position.set(-22.4, 10.3, 0);
      this.disposableGeos.push(lightStrip.geometry);

      // Slid-open accordion steel hangar doors stacked on left/right edges
      for (const side of [-1, 1]) {
        for (let dp = 0; dp < 2; dp++) {
          const panel = new THREE.Mesh(doorPanelGeo, doorRibMat);
          panel.position.set(-22.3 + dp * 0.28, 5.2, side * (18.8 + dp * 4.4));
          hangarHi.add(panel);
        }
      }

      const stripe = new THREE.Mesh(stripeGeo, accentMat);
      stripe.position.y = 12.2;
      const winBand = new THREE.Mesh(winBandGeo, glassMat);
      winBand.position.y = 10.1;

      hangarHi.add(body, plinth, roof, fascia, bayBack, lightStrip, stripe, winBand);

      // Lightweight low-detail LOD silhouette for distant overflights (>680m)
      const hangarLo = new THREE.Group();
      const loBox = new THREE.Mesh(bodyGeo, wallMat); loBox.position.y = 6.5;
      const loRoof = new THREE.Mesh(roofGeo, roofMat); loRoof.position.y = 13; loRoof.scale.set(1, 0.44, 1);
      hangarLo.add(loBox, loRoof);

      const hangarLod = AssetManager.createLODGroup(hangarHi, undefined, hangarLo, [0, 680, 1400]);
      hangarLod.position.copy(hangarPos);
      group.add(hangarLod);
    }

    if (isMain) {
      // 1. Modern Glass Passenger Terminal + Cantilevered Awning + Jet Bridge + HVAC Units
      const term = new THREE.Group();
      term.position.set(airport.width * 0.5 + 154, 0, -148);
      const tMain = new THREE.Mesh(new THREE.BoxGeometry(36, 14, 96), wallMat);
      tMain.position.y = 7;
      tMain.castShadow = true;
      tMain.receiveShadow = true;
      const tGlass = new THREE.Mesh(new THREE.BoxGeometry(36.6, 8.2, 88), glassMat);
      tGlass.position.y = 7.4;
      const tRoof = new THREE.Mesh(new THREE.BoxGeometry(42, 1.8, 102), roofMat);
      tRoof.position.y = 14.6;
      tRoof.castShadow = true;
      const tAwning = new THREE.Mesh(new THREE.BoxGeometry(10, 0.8, 86), accentMat);
      tAwning.position.set(-22, 5.8, 0);
      const jetBridge = new THREE.Mesh(new THREE.BoxGeometry(26, 3.6, 4.4), concreteMat);
      jetBridge.position.set(-28, 6.2, 22);
      jetBridge.rotation.y = 0.25;
      const hvac1 = new THREE.Mesh(new THREE.BoxGeometry(6, 2.4, 8), concreteMat);
      hvac1.position.set(2, 16.6, -24);
      const hvac2 = hvac1.clone();
      hvac2.position.set(2, 16.6, 20);
      this.disposableGeos.push(
        tMain.geometry, tGlass.geometry, tRoof.geometry, tAwning.geometry, jetBridge.geometry, hvac1.geometry
      );
      term.add(tMain, tGlass, tRoof, tAwning, jetBridge, hvac1, hvac2);
      group.add(term);

      // 2. Fuel Storage Tank Farm with catwalk rings & safety bands
      const tankGeo = new THREE.CylinderGeometry(7.2, 7.2, 9.5, 24);
      const tankCapGeo = new THREE.CylinderGeometry(7.45, 7.45, 0.55, 24);
      const tankBandGeo = new THREE.CylinderGeometry(7.32, 7.32, 0.65, 24);
      this.disposableGeos.push(tankGeo, tankCapGeo, tankBandGeo);
      for (let f = 0; f < 3; f++) {
        const tank = new THREE.Mesh(tankGeo, fuelWhiteMat);
        tank.position.set(airport.width * 0.5 + 160, 4.75, 190 + f * 20);
        tank.castShadow = true;
        tank.receiveShadow = true;
        const rim = new THREE.Mesh(tankCapGeo, roofMat);
        rim.position.set(airport.width * 0.5 + 160, 9.5, 190 + f * 20);
        const band = new THREE.Mesh(tankBandGeo, accentMat);
        band.position.set(airport.width * 0.5 + 160, 6.2, 190 + f * 20);
        group.add(tank, rim, band);
      }

      // 3. Detailed Ground Support Equipment (Fuel Tanker + Pushback Tug + Boarding Airstair + Floodlight Masts)
      const wheelGeo = new THREE.CylinderGeometry(0.48, 0.48, 0.34, 14);
      wheelGeo.rotateZ(Math.PI / 2);
      const hubRimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.38, 10);
      hubRimGeo.rotateZ(Math.PI / 2);
      this.disposableGeos.push(wheelGeo, hubRimGeo);

      const truck = new THREE.Group();
      truck.position.set(airport.width * 0.5 + 78, 0.25, 128);
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.45, 8.8), steelDarkMat);
      chassis.position.set(0, 0.65, -0.3);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.15, 2.6), accentMat);
      cab.position.set(0, 1.82, -3.35);
      cab.castShadow = true;
      const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.88, 0.14), glassMat);
      windshield.position.set(0, 2.1, -4.64);
      const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.38, 0.32), steelDarkMat);
      bumper.position.set(0, 0.62, -4.72);
      const tankCyl = new THREE.Mesh(new THREE.CylinderGeometry(1.22, 1.22, 5.4, 18), fuelWhiteMat);
      tankCyl.rotation.x = Math.PI / 2;
      tankCyl.position.set(0, 1.92, 1.15);
      tankCyl.castShadow = true;
      const hazBand = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 0.48, 18), hazardOrangeMat);
      hazBand.rotation.x = Math.PI / 2;
      hazBand.position.set(0, 1.92, 1.15);
      const cabBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), hazardOrangeMat);
      cabBeacon.position.set(0, 3.04, -3.2);
      for (const wz of [-3.4, 0.6, 2.6]) {
        for (const wx of [-1.2, 1.2]) {
          const w = new THREE.Mesh(wheelGeo, tireDarkMat); w.position.set(wx, 0.48, wz);
          const hub = new THREE.Mesh(hubRimGeo, wallMat); hub.position.set(wx, 0.48, wz);
          truck.add(w, hub);
        }
      }
      this.disposableGeos.push(chassis.geometry, cab.geometry, windshield.geometry, bumper.geometry, tankCyl.geometry, hazBand.geometry, cabBeacon.geometry);
      truck.add(chassis, cab, windshield, bumper, tankCyl, hazBand, cabBeacon);
      group.add(truck);

      const tug = new THREE.Group();
      tug.position.set(airport.width * 0.5 + 64, 0.25, 42);
      const tugBody = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.2, 4.1), yellowLineMat);
      tugBody.position.y = 0.85; tugBody.castShadow = true;
      const tugCab = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.05, 1.65), glassMat);
      tugCab.position.set(0, 1.95, 0.25);
      const tugRoof = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.16, 1.85), steelDarkMat);
      tugRoof.position.set(0, 2.52, 0.25);
      const towBar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 2.4), hazardOrangeMat);
      towBar.position.set(0, 0.42, -3.0);
      for (const wz of [-1.3, 1.3]) {
        for (const wx of [-1.18, 1.18]) {
          const tw = new THREE.Mesh(wheelGeo, tireDarkMat);
          tw.position.set(wx, 0.42, wz); tw.scale.setScalar(0.84);
          tug.add(tw);
        }
      }
      this.disposableGeos.push(tugBody.geometry, tugCab.geometry, tugRoof.geometry, towBar.geometry);
      tug.add(tugBody, tugCab, tugRoof, towBar);
      group.add(tug);

      // Mobile boarding airstair near hangar apron
      const stair = new THREE.Group();
      stair.position.set(airport.width * 0.5 + 112, 0.25, 76);
      const sBase = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.55, 5.2), steelDarkMat);
      sBase.position.y = 0.5;
      const sRamp = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.35, 5.8), fuelWhiteMat);
      sRamp.position.set(0, 2.4, 0);
      sRamp.rotation.x = 0.56;
      const sTop = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.28, 1.8), accentMat);
      sTop.position.set(0, 3.85, -2.55);
      this.disposableGeos.push(sBase.geometry, sRamp.geometry, sTop.geometry);
      stair.add(sBase, sRamp, sTop);
      group.add(stair);

      // Apron floodlight masts
      const mastPoleGeo = new THREE.CylinderGeometry(0.18, 0.32, 18, 8);
      const mastHeadGeo = new THREE.BoxGeometry(4.2, 0.65, 0.85);
      this.disposableGeos.push(mastPoleGeo, mastHeadGeo);
      for (const mz of [-22, 62, 146]) {
        const mPole = new THREE.Mesh(mastPoleGeo, steelDarkMat);
        mPole.position.set(airport.width * 0.5 + 124, 9, mz);
        const mHead = new THREE.Mesh(mastHeadGeo, lampGlowMat);
        mHead.position.set(airport.width * 0.5 + 124, 18.2, mz);
        mHead.rotation.y = Math.PI / 2;
        group.add(mPole, mHead);
      }

      // 4. Redesigned Control Tower with Sloped Anti-Glare Windows, Mullions, Catwalk, Radome & Radar
      const tower = new THREE.Group();
      tower.position.set(airport.width * 0.5 + 125, 0, -78);

      const tBase = new THREE.Mesh(new THREE.BoxGeometry(22, 6, 28), wallMat);
      tBase.position.y = 3;
      tBase.castShadow = true;
      tBase.receiveShadow = true;
      const tShaft = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 5.6, 26, 14), concreteMat);
      tShaft.position.y = 16;
      tShaft.castShadow = true;
      const stairCore = new THREE.Mesh(new THREE.BoxGeometry(3.2, 27, 3.6), roofMat);
      stairCore.position.set(4.5, 16.5, 0);
      const tDeck = new THREE.Mesh(new THREE.CylinderGeometry(9.6, 5.2, 3.6, 12), roofMat);
      tDeck.position.y = 30.2;
      // Exterior catwalk safety railing ring
      const catwalkRail = new THREE.Mesh(new THREE.TorusGeometry(9.5, 0.14, 6, 24), steelDarkMat);
      catwalkRail.rotation.x = Math.PI / 2;
      catwalkRail.position.y = 32.8;
      // Sloped outward-canted anti-glare tower cab glass
      const towerGlass = new THREE.Mesh(new THREE.CylinderGeometry(9.1, 7.8, 4.6, 12), glassMat);
      towerGlass.position.y = 34.2;
      // Vertical structural window mullions around cab
      const mullionGeo = new THREE.BoxGeometry(0.24, 4.85, 0.24);
      for (let mi = 0; mi < 12; mi++) {
        const ang = (mi / 12) * Math.PI * 2;
        const m = new THREE.Mesh(mullionGeo, steelDarkMat);
        m.position.set(Math.cos(ang) * 8.48, 34.2, Math.sin(ang) * 8.48);
        tower.add(m);
      }
      const towerRoof = new THREE.Mesh(new THREE.CylinderGeometry(10.0, 9.4, 1.4, 12), roofMat);
      towerRoof.position.y = 37.0;
      towerRoof.castShadow = true;
      const radome = new THREE.Mesh(new THREE.SphereGeometry(2.2, 16, 12), fuelWhiteMat);
      radome.position.set(-4.2, 38.6, 2.2);
      const tMast = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.48, 7, 8), accentMat);
      tMast.position.y = 40.5;
      const beaconMat = new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0xef4444,
        emissiveIntensity: 1.8,
      });
      this.disposableMats.push(beaconMat);
      const tBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.65, 10, 10), beaconMat);
      tBeacon.position.y = 44.2;

      const radarGroup = new THREE.Group();
      radarGroup.position.set(5.2, 38.8, -1.8);
      const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 1.8, 8), wallMat);
      const dish = new THREE.Mesh(new THREE.BoxGeometry(6.4, 1.2, 0.35), accentMat);
      dish.position.y = 1.0;
      radarGroup.add(pedestal, dish);
      this.towerRadar = radarGroup;

      this.disposableGeos.push(
        tBase.geometry, tShaft.geometry, stairCore.geometry, tDeck.geometry, catwalkRail.geometry,
        towerGlass.geometry, mullionGeo, towerRoof.geometry, radome.geometry, tMast.geometry,
        tBeacon.geometry, pedestal.geometry, dish.geometry
      );
      tower.add(tBase, tShaft, stairCore, tDeck, catwalkRail, towerGlass, towerRoof, radome, tMast, tBeacon, radarGroup);
      group.add(tower);

      // 5. Animated Live Windsock Mast (rotates with wind direction & lifts with wind speed)
      const sockMast = new THREE.Group();
      sockMast.position.set(-airport.width * 0.5 - 18, 0, airport.length * 0.25);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 9.5, 8), fuelWhiteMat);
      pole.position.y = 4.75;
      const wsPivot = new THREE.Group();
      wsPivot.position.y = 9.4;
      const sockGeo = new THREE.ConeGeometry(0.62, 3.8, 12, 1, true);
      sockGeo.rotateX(Math.PI / 2);
      sockGeo.translate(0, 0, 1.9);
      const sockMat = new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0x7c2d12,
        emissiveIntensity: 0.25,
        side: THREE.DoubleSide,
        roughness: 0.85,
      });
      this.disposableGeos.push(pole.geometry, sockGeo);
      this.disposableMats.push(sockMat);
      const sockMesh = new THREE.Mesh(sockGeo, sockMat);
      wsPivot.add(sockMesh);
      sockMast.add(pole, wsPivot);
      group.add(sockMast);
      this.windsockPivot = wsPivot;
      this.windsockCone = sockMesh;

      // 6. PAPI Approach Lights (2 white / 2 red) & REIL Flashing Threshold Strobes
      const papiHousingGeo = new THREE.BoxGeometry(1.1, 0.65, 0.9);
      const papiLensGeo = new THREE.CircleGeometry(0.32, 10);
      const papiWhiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfefce8, emissiveIntensity: 2.0 });
      const papiRedMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 2.0 });
      this.disposableGeos.push(papiHousingGeo, papiLensGeo);
      this.disposableMats.push(papiWhiteMat, papiRedMat);
      this.runwayNightLights.push(papiWhiteMat, papiRedMat);

      for (let p = 0; p < 4; p++) {
        const papi = new THREE.Group();
        papi.position.set(-airport.width * 0.5 - 6.5 - p * 3.8, 0.35, airport.length * 0.34);
        papi.add(new THREE.Mesh(papiHousingGeo, roofMat));
        const lens = new THREE.Mesh(papiLensGeo, p < 2 ? papiRedMat : papiWhiteMat);
        lens.position.set(0, 0.02, 0.46);
        papi.add(lens);
        group.add(papi);
      }

      const reilGeo = new THREE.SphereGeometry(0.55, 10, 10);
      this.disposableGeos.push(reilGeo);
      for (const side of [-1, 1]) {
        const rMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xe0f2fe, emissiveIntensity: 1.5 });
        this.disposableMats.push(rMat);
        this.reilMats.push(rMat);
        const reil = new THREE.Mesh(reilGeo, rMat);
        reil.position.set(side * (airport.width * 0.5 + 5.5), 1.1, airport.length * 0.49);
        group.add(reil);
      }
    }

    this.root.add(group);
  }

  private buildSettlements(): void {
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xded7cb, roughness: 0.84, metalness: 0.04 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x854d27, roughness: 0.76, metalness: 0.08 });
    const roofSlateMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.68, metalness: 0.16 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.88 });
    this.disposableMats.push(wallMat, roofMat, roofSlateMat, trimMat);

    const houseBodyGeo = new THREE.BoxGeometry(11, 6, 14);
    const houseRoofGeo = new THREE.ConeGeometry(9.8, 4.6, 4);
    houseRoofGeo.rotateY(Math.PI / 4);
    const chimneyGeo = new THREE.BoxGeometry(1.4, 3.2, 1.4);
    this.disposableGeos.push(houseBodyGeo, houseRoofGeo, chimneyGeo);

    for (const st of SETTLEMENTS) {
      const count = 20;
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + (i % 3) * 0.42;
        const dist = 32 + ((i * 39) % Math.floor(st.radius * 0.85));
        const x = st.x + Math.cos(angle) * dist;
        const z = st.z + Math.sin(angle) * dist;
        const y = this.terrain.getHeightAt(x, z);
        if (y < 2.5) continue;

        const house = new THREE.Group();
        const scale = 0.78 + ((i * 19) % 10) * 0.055;
        house.position.set(x, y - 0.3, z);
        house.rotation.y = angle + Math.PI * 0.5;
        house.scale.setScalar(scale);

        const body = new THREE.Mesh(houseBodyGeo, wallMat);
        body.position.y = 3;
        body.castShadow = true;
        body.receiveShadow = true;

        const roof = new THREE.Mesh(houseRoofGeo, i % 3 === 0 ? roofSlateMat : roofMat);
        roof.position.y = 8.2;
        roof.castShadow = true;

        const chimney = new THREE.Mesh(chimneyGeo, trimMat);
        chimney.position.set(2.5, 8.6, 2.0);

        house.add(body, roof, chimney);
        this.root.add(house);
      }
    }
  }

  private buildLighthouse(x: number, z: number): void {
    const y = this.terrain.getHeightAt(x, z);
    const group = new THREE.Group();
    group.position.set(x, Math.max(2, y), z);

    const baseMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.7 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.5 });
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 1.8,
    });
    this.disposableMats.push(baseMat, stripeMat, lampMat);

    const g1 = new THREE.CylinderGeometry(3.2, 4.4, 14, 16);
    const g2 = new THREE.CylinderGeometry(2.6, 3.2, 10, 16);
    const g3 = new THREE.CylinderGeometry(2.4, 2.4, 3.5, 16);
    const g4 = new THREE.ConeGeometry(2.9, 3.5, 16);
    this.disposableGeos.push(g1, g2, g3, g4);

    const m1 = new THREE.Mesh(g1, baseMat);
    m1.position.y = 7;
    m1.castShadow = true;
    const m2 = new THREE.Mesh(g2, stripeMat);
    m2.position.y = 19;
    m2.castShadow = true;
    const m3 = new THREE.Mesh(g3, lampMat);
    m3.position.y = 25.5;
    const m4 = new THREE.Mesh(g4, stripeMat);
    m4.position.y = 29;

    group.add(m1, m2, m3, m4);
    this.root.add(group);
  }

  private buildCoastalRocks(maxRocks: number, maxAnisotropy: number): void {
    const rockPbr = createGraniteRockPBR(maxAnisotropy);
    this.disposableTextures.push(rockPbr.map, rockPbr.normalMap, rockPbr.roughnessMap);

    const rockMat = new THREE.MeshStandardMaterial({
      map: rockPbr.map,
      normalMap: rockPbr.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: rockPbr.roughnessMap,
      roughness: 0.94,
      metalness: 0.03,
    });
    this.disposableMats.push(rockMat);

    // 3 distinct angular fractured coastal basalt/granite boulder prototypes with flat bases
    const makeRockProto = (seedOffset: number, stretchX: number, stretchZ: number) => {
      const geo = new THREE.IcosahedronGeometry(1.0, 2);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);
        const ang = Math.atan2(vz, vx);
        const n =
          1 +
          Math.sin(vx * 3.1 + seedOffset) * 0.16 +
          Math.cos(vz * 2.7 - seedOffset * 0.7) * 0.18 +
          Math.sin(ang * 3.0 + vy * 2.5 + seedOffset) * 0.12;
        const flatBase = vy < -0.25 ? vy * 0.55 : vy;
        pos.setXYZ(i, vx * n * stretchX, flatBase * n, vz * n * stretchZ);
      }
      geo.computeVertexNormals();
      this.disposableGeos.push(geo);
      return geo;
    };

    const protos = [
      makeRockProto(1.1, 1.25, 0.92),
      makeRockProto(3.7, 0.95, 1.32),
      makeRockProto(7.4, 1.12, 1.08),
    ];

    const perProto = Math.ceil(maxRocks / protos.length);
    const meshes = protos.map((g) => {
      const im = new THREE.InstancedMesh(g, rockMat, perProto);
      im.receiveShadow = true;
      im.castShadow = false;
      return im;
    });
    const counts = [0, 0, 0];

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    let placed = 0;
    let attempts = 0;
    let seed = 44219;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    while (placed < maxRocks && attempts < maxRocks * 25) {
      attempts++;
      const angle = rand() * Math.PI * 2;
      const radius = 900 + rand() * 3900;
      const x = Math.cos(angle) * radius - 100;
      const z = Math.sin(angle) * radius - 450;

      if (Math.abs(x - MAIN_AIRPORT.x) < 320 && Math.abs(z - MAIN_AIRPORT.z) < 900) continue;

      const y = this.terrain.getHeightAt(x, z);
      if (y < -0.5 || y > 4.2) continue;

      const pIdx = placed % protos.length;
      if (counts[pIdx] >= perProto) continue;

      const sx = 2.6 + rand() * 5.8;
      const sy = 1.5 + rand() * 3.4;
      const sz = 2.4 + rand() * 5.5;
      dummy.position.set(x, y + sy * 0.16, z);
      dummy.rotation.set(rand() * 0.25, rand() * Math.PI * 2, rand() * 0.25);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      meshes[pIdx].setMatrixAt(counts[pIdx], dummy.matrix);

      const shade = 0.72 + rand() * 0.34;
      color.setRGB(0.88 * shade, 0.87 * shade, 0.84 * shade);
      meshes[pIdx].setColorAt(counts[pIdx], color);
      counts[pIdx]++;
      placed++;
    }

    meshes.forEach((im, idx) => {
      im.count = counts[idx];
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      this.root.add(im);
    });
  }

  /**
   * Builds 3 distinct realistic instanced vegetation species with vertex-color AO shading & bark PBR:
   * - 7-tier drooping jagged mountain conifers
   * - Forked-branch broadleaf canopy trees with flattened organic foliage pads
   * - Low coastal & treeline scrub bushes
   */
  private buildMultiSpeciesForests(
    coniferMax: number,
    broadleafMax: number,
    shrubMax: number,
    maxAnisotropy: number
  ): void {
    const barkPbr = createBarkPBR(maxAnisotropy);
    this.disposableTextures.push(barkPbr.map, barkPbr.normalMap);

    const paintCrownAO = (g: THREE.BufferGeometry, minY: number, maxY: number, centerOutScale = 0.32) => {
      const pos = g.attributes.position as THREE.BufferAttribute;
      const cols = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);
        const hT = THREE.MathUtils.clamp((vy - minY) / Math.max(0.1, maxY - minY), 0, 1);
        const rT = THREE.MathUtils.clamp(Math.hypot(vx, vz) / 4.0, 0, 1);
        const ao = THREE.MathUtils.clamp(0.46 + hT * 0.48 + rT * centerOutScale, 0.42, 1.08);
        cols[i * 3] = ao * 0.98;
        cols[i * 3 + 1] = ao * 1.02;
        cols[i * 3 + 2] = ao * 0.94;
      }
      g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    };

    // 1. Conifer: 7 asymmetric drooping jagged bough whorls with interior shadow AO
    const whorls: THREE.BufferGeometry[] = [];
    const whorlSpecs = [
      { r: 4.5, h: 4.0, y: 4.6, seg: 10, rot: 0.0 },
      { r: 4.0, h: 3.9, y: 6.4, seg: 10, rot: 0.35 },
      { r: 3.4, h: 3.8, y: 8.2, seg: 9, rot: 0.72 },
      { r: 2.8, h: 3.6, y: 10.0, seg: 9, rot: 1.1 },
      { r: 2.15, h: 3.4, y: 11.7, seg: 8, rot: 1.55 },
      { r: 1.5, h: 3.1, y: 13.3, seg: 8, rot: 1.9 },
      { r: 0.92, h: 2.8, y: 14.8, seg: 7, rot: 2.3 },
    ];
    for (let wi = 0; wi < whorlSpecs.length; wi++) {
      const ws = whorlSpecs[wi];
      const cone = new THREE.ConeGeometry(ws.r, ws.h, ws.seg, 1);
      const pos = cone.attributes.position as THREE.BufferAttribute;
      for (let vi = 0; vi < pos.count; vi++) {
        const vx = pos.getX(vi);
        const vy = pos.getY(vi);
        const vz = pos.getZ(vi);
        if (vy < 0) {
          const ang = Math.atan2(vz, vx);
          const jag = 0.78 + Math.sin(ang * 3.0 + wi * 1.9) * 0.16 + Math.cos(ang * 5.0 - wi) * 0.11;
          pos.setXYZ(vi, vx * jag, vy - Math.max(0, jag - 0.85) * 1.35, vz * jag);
        }
      }
      cone.rotateY(ws.rot);
      cone.translate(0, ws.y, 0);
      paintCrownAO(cone, 2.4, 16.4, 0.28);
      whorls.push(cone);
    }
    const coniferCrownGeo = mergeSimpleGeos(whorls, true, false);
    whorls.forEach((g) => g.dispose());

    const trunkBaseGeo = new THREE.CylinderGeometry(0.42, 0.84, 6.2, 8);
    trunkBaseGeo.translate(0, 3.1, 0);

    // Forked broadleaf trunk + 4 angled diverging main limbs
    const bTrunkParts: THREE.BufferGeometry[] = [];
    const mainStem = new THREE.CylinderGeometry(0.48, 0.88, 5.4, 8);
    mainStem.translate(0, 2.7, 0);
    bTrunkParts.push(mainStem);
    for (let bi = 0; bi < 4; bi++) {
      const ang = (bi / 4) * Math.PI * 2 + 0.35;
      const limb = new THREE.CylinderGeometry(0.18, 0.34, 3.8, 6);
      limb.translate(0, 1.8, 0);
      limb.rotateZ(0.52);
      limb.rotateY(ang);
      limb.translate(0, 4.3, 0);
      bTrunkParts.push(limb);
    }
    const broadTrunkGeo = mergeSimpleGeos(bTrunkParts, false, true);
    bTrunkParts.forEach((g) => g.dispose());

    // 2. Broadleaf: 8 flattened organic canopy pads tucked naturally onto forked limbs
    const bLobes: THREE.BufferGeometry[] = [];
    const lobeSpecs = [
      { r: 3.2, sx: 1.38, sy: 0.58, sz: 1.28, tx: 0, ty: 7.7, tz: 0 },
      { r: 2.6, sx: 1.26, sy: 0.56, sz: 1.18, tx: 2.3, ty: 6.4, tz: 1.3 },
      { r: 2.5, sx: 1.22, sy: 0.58, sz: 1.22, tx: -2.2, ty: 6.6, tz: -1.1 },
      { r: 2.3, sx: 1.18, sy: 0.62, sz: 1.16, tx: 0.6, ty: 9.2, tz: -0.9 },
      { r: 2.3, sx: 1.24, sy: 0.54, sz: 1.10, tx: -1.6, ty: 7.4, tz: 1.9 },
      { r: 2.1, sx: 1.22, sy: 0.54, sz: 1.12, tx: 1.7, ty: 7.1, tz: -1.9 },
      { r: 2.0, sx: 1.32, sy: 0.50, sz: 1.12, tx: -0.4, ty: 5.9, tz: 2.1 },
      { r: 1.95, sx: 1.16, sy: 0.54, sz: 1.15, tx: 1.8, ty: 8.3, tz: 0.9 },
    ];
    for (const ls of lobeSpecs) {
      const g = new THREE.IcosahedronGeometry(ls.r, 1);
      g.scale(ls.sx, ls.sy, ls.sz);
      g.translate(ls.tx, ls.ty, ls.tz);
      paintCrownAO(g, 4.6, 10.6, 0.34);
      bLobes.push(g);
    }
    const broadleafCrownGeo = mergeSimpleGeos(bLobes, true, false);
    bLobes.forEach((g) => g.dispose());

    // 3. Low shrub / scrub bush cluster
    const s1 = new THREE.IcosahedronGeometry(1.9, 1);
    s1.scale(1.35, 0.62, 1.25); s1.translate(0, 0.82, 0); paintCrownAO(s1, 0, 2.2, 0.25);
    const s2 = new THREE.IcosahedronGeometry(1.4, 1);
    s2.scale(1.15, 0.58, 1.05); s2.translate(1.3, 0.6, 0.6); paintCrownAO(s2, 0, 2.0, 0.25);
    const s3 = new THREE.IcosahedronGeometry(1.25, 1);
    s3.scale(1.1, 0.55, 1.05); s3.translate(-1.1, 0.55, -0.5); paintCrownAO(s3, 0, 1.8, 0.25);
    const shrubGeo = mergeSimpleGeos([s1, s2, s3], true, false);
    s1.dispose(); s2.dispose(); s3.dispose();

    this.disposableGeos.push(coniferCrownGeo, trunkBaseGeo, broadTrunkGeo, broadleafCrownGeo, shrubGeo);

    const trunkMat = new THREE.MeshStandardMaterial({
      map: barkPbr.map,
      normalMap: barkPbr.normalMap,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughness: 0.96,
      metalness: 0.0,
    });
    const leafMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.90,
      metalness: 0.0,
    });
    this.disposableMats.push(trunkMat, leafMat);

    const coniferTrunks = new THREE.InstancedMesh(trunkBaseGeo, trunkMat, coniferMax);
    const coniferCrowns = new THREE.InstancedMesh(coniferCrownGeo, leafMat, coniferMax);
    coniferCrowns.castShadow = true;
    coniferCrowns.receiveShadow = true;

    const broadTrunks = new THREE.InstancedMesh(broadTrunkGeo, trunkMat, broadleafMax);
    const broadCrowns = new THREE.InstancedMesh(broadleafCrownGeo, leafMat, broadleafMax);
    broadCrowns.castShadow = true;
    broadCrowns.receiveShadow = true;

    const shrubs = new THREE.InstancedMesh(shrubGeo, leafMat, shrubMax);
    shrubs.receiveShadow = true;
    shrubs.castShadow = false;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const normal = new THREE.Vector3();

    let seed = 918273;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const isClearZone = (x: number, z: number): boolean => {
      if (Math.abs(x - MAIN_AIRPORT.x) < 300 && Math.abs(z - MAIN_AIRPORT.z) < 840) return true;
      if (Math.abs(x - NORTH_AIRSTRIP.x) < 230 && Math.abs(z - NORTH_AIRSTRIP.z) < 640) return true;
      for (const st of SETTLEMENTS) {
        if (Math.hypot(x - st.x, z - st.z) < st.radius * 1.12) return true;
      }
      return false;
    };

    // Place Conifers (prefer higher elevations & clustered groves)
    let cPlaced = 0;
    let attempts = 0;
    while (cPlaced < coniferMax && attempts < coniferMax * 18) {
      attempts++;
      const angle = rand() * Math.PI * 2;
      const radius = 290 + Math.pow(rand(), 1.45) * 3650;
      const x = Math.cos(angle) * radius - 100;
      const z = Math.sin(angle) * radius - 450;
      if (isClearZone(x, z)) continue;

      const groveBias = Math.sin(x * 0.0022) * Math.cos(z * 0.0022);
      if (groveBias < -0.45 && rand() < 0.65) continue;

      const y = this.terrain.getHeightAt(x, z);
      if (y < 14 || y > 280) continue;
      this.terrain.getNormalAt(x, z, normal);
      if (normal.y < 0.78) continue;

      const s = 1.25 + rand() * 0.85;
      dummy.position.set(x, y - 0.5, z);
      dummy.rotation.set((rand() - 0.5) * 0.06, rand() * Math.PI * 2, (rand() - 0.5) * 0.06);
      dummy.scale.set(s, s * (0.95 + rand() * 0.42), s);
      dummy.updateMatrix();
      coniferTrunks.setMatrixAt(cPlaced, dummy.matrix);
      coniferCrowns.setMatrixAt(cPlaced, dummy.matrix);

      // Rich deep alpine pine & spruce greens (no washed-out mint tint)
      color.setHSL(0.29 + rand() * 0.06, 0.28 + rand() * 0.14, 0.13 + rand() * 0.09);
      coniferCrowns.setColorAt(cPlaced, color);
      cPlaced++;
    }

    // Place Broadleaf Trees (valleys & coastal lowlands, tighter grove clustering)
    let bPlaced = 0;
    attempts = 0;
    while (bPlaced < broadleafMax && attempts < broadleafMax * 18) {
      attempts++;
      const angle = rand() * Math.PI * 2;
      const radius = 260 + Math.pow(rand(), 1.55) * 3550;
      const x = Math.cos(angle) * radius - 100;
      const z = Math.sin(angle) * radius - 450;
      if (isClearZone(x, z)) continue;

      const groveBias = Math.cos(x * 0.0024 + 1.1) * Math.sin(z * 0.0021 - 0.7);
      if (groveBias < -0.45 && rand() < 0.6) continue;

      const y = this.terrain.getHeightAt(x, z);
      if (y < 6.0 || y > 165) continue;
      this.terrain.getNormalAt(x, z, normal);
      if (normal.y < 0.82) continue;

      const s = 1.28 + rand() * 0.75;
      dummy.position.set(x, y - 0.45, z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(s * (0.92 + rand() * 0.26), s * (0.86 + rand() * 0.32), s);
      dummy.updateMatrix();
      broadTrunks.setMatrixAt(bPlaced, dummy.matrix);
      broadCrowns.setMatrixAt(bPlaced, dummy.matrix);

      // Deep realistic forest olive/oak/sage variation
      color.setHSL(0.22 + rand() * 0.08, 0.32 + rand() * 0.15, 0.16 + rand() * 0.10);
      broadCrowns.setColorAt(bPlaced, color);
      bPlaced++;
    }

    // Place Ground Scrub Bushes
    let sPlaced = 0;
    attempts = 0;
    while (sPlaced < shrubMax && attempts < shrubMax * 18) {
      attempts++;
      const angle = rand() * Math.PI * 2;
      const radius = 300 + rand() * 3900;
      const x = Math.cos(angle) * radius - 100;
      const z = Math.sin(angle) * radius - 450;
      if (isClearZone(x, z)) continue;

      const y = this.terrain.getHeightAt(x, z);
      if (y < 4.5 || y > 280) continue;
      this.terrain.getNormalAt(x, z, normal);
      if (normal.y < 0.84) continue;

      const s = 1.05 + rand() * 1.15;
      dummy.position.set(x, y - 0.28, z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(s, s * (0.78 + rand() * 0.35), s);
      dummy.updateMatrix();
      shrubs.setMatrixAt(sPlaced, dummy.matrix);

      color.setHSL(0.24 + rand() * 0.08, 0.28 + rand() * 0.14, 0.15 + rand() * 0.09);
      shrubs.setColorAt(sPlaced, color);
      sPlaced++;
    }

    const finalize = (m: THREE.InstancedMesh, count: number) => {
      m.count = count;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.computeBoundingSphere();
    };
    finalize(coniferTrunks, cPlaced);
    finalize(coniferCrowns, cPlaced);
    finalize(broadTrunks, bPlaced);
    finalize(broadCrowns, bPlaced);
    finalize(shrubs, sPlaced);

    this.root.add(coniferTrunks, coniferCrowns, broadTrunks, broadCrowns, shrubs);
  }

  /**
   * Builds soft feathered volumetric-style multi-layer cumulus cloud formations
   * using a custom sunlit/shaded billboard ShaderMaterial (zero faceted polygons).
   */
  private buildVolumetricClouds(clusterCount: number): void {
    const tex = createSoftCloudAlphaTexture();
    this.disposableTextures.push(tex);

    let seed = 1337;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    this.cloudSprites = [];
    // Layer 1: Low puffy cumulus (460m - 820m)
    for (let i = 0; i < clusterCount; i++) {
      const cx = (rand() - 0.5) * 10200;
      const cy = 460 + rand() * 360;
      const cz = (rand() - 0.5) * 10200 - 400;
      const speedScale = 0.72 + rand() * 0.45;
      const puffs = 4 + Math.floor(rand() * 3);
      for (let p = 0; p < puffs; p++) {
        const pyOff = p === 0 ? 32 : (rand() - 0.45) * 44;
        this.cloudSprites.push({
          x: cx + (rand() - 0.5) * 260,
          y: cy + pyOff,
          z: cz + (rand() - 0.5) * 220,
          speedScale,
          shade: Math.max(0, Math.min(1, 0.5 + pyOff / 65)),
        });
      }
    }
    // Layer 2: Higher altocumulus / storm anvil deck (1050m - 1550m)
    const upperClusters = Math.max(12, Math.floor(clusterCount * 0.45));
    for (let i = 0; i < upperClusters; i++) {
      const cx = (rand() - 0.5) * 11400;
      const cy = 1050 + rand() * 480;
      const cz = (rand() - 0.5) * 11400 - 400;
      const speedScale = 1.08 + rand() * 0.35;
      const puffs = 3 + Math.floor(rand() * 3);
      for (let p = 0; p < puffs; p++) {
        const pyOff = (rand() - 0.5) * 70;
        this.cloudSprites.push({
          x: cx + (rand() - 0.5) * 460,
          y: cy + pyOff,
          z: cz + (rand() - 0.5) * 380,
          speedScale,
          shade: Math.max(0, Math.min(1, 0.58 + pyOff / 90)),
        });
      }
    }

    const count = this.cloudSprites.length;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const shades = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const s = this.cloudSprites[i];
      positions[i * 3] = s.x;
      positions[i * 3 + 1] = s.y;
      positions[i * 3 + 2] = s.z;
      sizes[i] = 280 + rand() * 340;
      shades[i] = s.shade;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aShade', new THREE.BufferAttribute(shades, 1));
    this.disposableGeos.push(geo);

    this.cloudMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uMap: { value: tex },
        uTopColor: { value: new THREE.Color(0xfffaf2) },
        uBotColor: { value: new THREE.Color(0x8ea6c4) },
        uOpacity: { value: 0.78 },
        uFogColor: { value: new THREE.Color(0xaed2ee) },
        uFogDensity: { value: 0.00014 },
        uScale: { value: 840.0 },
      },
      vertexShader: `
        attribute float aSize;
        attribute float aShade;
        uniform float uScale;
        varying float vShade;
        varying float vFogDist;

        void main() {
          vShade = aShade;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          vFogDist = -mvPosition.z;
          gl_PointSize = clamp(aSize * (uScale / max(1.0, -mvPosition.z)), 4.0, 560.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform vec3 uTopColor;
        uniform vec3 uBotColor;
        uniform float uOpacity;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        varying float vShade;
        varying float vFogDist;

        void main() {
          vec4 texCol = texture2D(uMap, gl_PointCoord);
          if (texCol.a < 0.02) discard;

          float vert = mix(1.0 - gl_PointCoord.y, vShade, 0.50);
          float lit = smoothstep(0.08, 0.88, vert);
          vec3 cloudCol = mix(uBotColor, uTopColor, lit);
          float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDist * vFogDist * 0.55);
          cloudCol = mix(cloudCol, uFogColor, clamp(fogFactor, 0.0, 0.88));

          // Pure-white RGB texture => tint directly without double-darkening grey smudges
          gl_FragColor = vec4(cloudCol, texCol.a * uOpacity);
        }
      `,
    });
    this.disposableMats.push(this.cloudMat);

    this.cloudsPoints = new THREE.Points(geo, this.cloudMat);
    this.cloudsPoints.frustumCulled = false;
    this.root.add(this.cloudsPoints);
  }

  public setWaypoints(waypoints: Waypoint[]): void {
    for (const g of this.waypointMeshes) {
      this.root.remove(g);
    }
    this.waypointMeshes = [];
    this.activeWaypoints = waypoints;
    if (waypoints.length === 0) return;

    const ringGeo = new THREE.TorusGeometry(28, 1.5, 10, 32);
    const innerGeo = new THREE.TorusGeometry(22, 0.55, 8, 28);
    this.disposableGeos.push(ringGeo, innerGeo);

    waypoints.forEach((wp, idx) => {
      const g = new THREE.Group();
      g.position.set(wp.x, wp.y, wp.z);
      g.add(new THREE.Mesh(ringGeo, this.beaconRingMat), new THREE.Mesh(innerGeo, this.beaconRingMat));
      if (idx + 1 < waypoints.length) {
        g.lookAt(waypoints[idx + 1].x, waypoints[idx + 1].y, waypoints[idx + 1].z);
      }
      this.root.add(g);
      this.waypointMeshes.push(g);
    });
  }

  public highlightWaypointIndex(activeIdx: number): void {
    this.waypointMeshes.forEach((g, idx) => {
      g.visible = idx >= activeIdx;
      g.scale.setScalar(idx === activeIdx ? 1.12 : 0.85);
    });
  }

  public update(dt: number, elapsed: number, weather: WeatherManager, focusPos: THREE.Vector3): void {
    const wind = weather.getWindVector();
    const windNorm = Math.min(1, weather.state.windSpeedMps / 18);
    _windVec2.set(wind.x, wind.z);
    if (_windVec2.lengthSq() > 0.001) _windVec2.normalize();
    else _windVec2.set(0.8, 0.6);

    // Sync drifting terrain cloud shadows
    this.terrain.terrainUniforms.uTime.value = elapsed;
    this.terrain.terrainUniforms.uWindDir.value.copy(_windVec2);
    this.terrain.terrainUniforms.uCloudShadowStrength.value =
      weather.state.isNight ? 0.08 : 0.14 + weather.state.cloudCoverage * 0.28;

    // Sync Gerstner ocean uniforms (including matching cloud shadows & aircraft water shadow)
    const cloudShadow = weather.state.isNight ? 0.08 : 0.14 + weather.state.cloudCoverage * 0.28;
    this.oceanMat.uniforms.uTime.value = elapsed;
    this.oceanMat.uniforms.uSunDir.value.copy(weather.state.sunDirection);
    this.oceanMat.uniforms.uSkyHorizon.value.copy(weather.state.horizonColor);
    this.oceanMat.uniforms.uSkyZenith.value.copy(weather.state.zenithColor);
    this.oceanMat.uniforms.uFogColor.value.copy(weather.fog.color);
    this.oceanMat.uniforms.uFogDensity.value = weather.fog.density;
    this.oceanMat.uniforms.uDayFactor.value = weather.state.isNight ? 0.14 : 1.0;
    this.oceanMat.uniforms.uWindStrength.value = windNorm;
    this.oceanMat.uniforms.uWindDir.value.copy(_windVec2);
    this.oceanMat.uniforms.uCloudShadowStrength.value = cloudShadow;
    this.oceanMat.uniforms.uAircraftPos.value.copy(focusPos);
    this.oceanMat.uniforms.uAircraftAlt.value = Math.max(0, focusPos.y);

    // Keep dense ocean center following player smoothly
    this.oceanMesh.position.x = focusPos.x;
    this.oceanMesh.position.z = focusPos.z;

    // Spin control tower radar bar
    if (this.towerRadar) {
      this.towerRadar.rotation.y = elapsed * 1.15;
    }

    // Animate live airport windsock to match wind direction & strength
    if (this.windsockPivot && this.windsockCone) {
      this.windsockPivot.rotation.y = Math.atan2(wind.x, wind.z);
      const lift = -0.95 + Math.min(0.95, windNorm * 1.15) + Math.sin(elapsed * (3.5 + windNorm * 6)) * 0.06;
      this.windsockCone.rotation.x = lift;
    }

    // Drift soft cumulus billboard clouds & blend lighting tint
    if (this.cloudsPoints && this.cloudMat) {
      const cov = weather.state.cloudCoverage;
      this.cloudMat.uniforms.uOpacity.value = weather.state.isNight
        ? 0.22 + cov * 0.18
        : 0.36 + cov * 0.44;
      this.cloudMat.uniforms.uFogColor.value.copy(weather.fog.color);
      this.cloudMat.uniforms.uFogDensity.value = weather.fog.density;

      if (weather.state.isNight) {
        _cloudTopTint.setHex(0x283a54);
        _cloudBotTint.setHex(0x101a2a);
      } else if (weather.state.preset === 'golden_hour') {
        _cloudTopTint.setHex(0xffd2a6);
        _cloudBotTint.setHex(0x6e6a86);
      } else if (weather.state.preset === 'storm') {
        _cloudTopTint.setHex(0x8fa0b5);
        _cloudBotTint.setHex(0x475569);
      } else if (weather.state.preset === 'overcast_wind') {
        _cloudTopTint.setHex(0xdce4ee);
        _cloudBotTint.setHex(0x7c8ea6);
      } else {
        // Crisp sunlit ivory tops & soft sky-slate undersides in daylight
        _cloudTopTint.copy(weather.state.horizonColor).lerp(_tmpColor.setHex(0xfffaf2), 0.85);
        _cloudBotTint.setHex(0x8da7c6);
      }
      this.cloudMat.uniforms.uTopColor.value.copy(_cloudTopTint);
      this.cloudMat.uniforms.uBotColor.value.copy(_cloudBotTint);

      const posAttr = this.cloudsPoints.geometry.attributes.position as THREE.BufferAttribute;
      if (dt > 0) {
        for (let i = 0; i < this.cloudSprites.length; i++) {
          const s = this.cloudSprites[i];
          s.x += wind.x * dt * 1.45 * s.speedScale;
          s.z += wind.z * dt * 1.45 * s.speedScale;
          if (s.x > 5200) s.x -= 10400;
          if (s.x < -5200) s.x += 10400;
          if (s.z > 5000) s.z -= 10400;
          if (s.z < -5800) s.z += 10400;
          posAttr.setXYZ(i, s.x, s.y, s.z);
        }
        posAttr.needsUpdate = true;
      }
    }

    // Airport lights & flashing REIL threshold strobes
    const nightGlow = weather.state.isNight || weather.state.rainIntensity > 0.3 ? 2.1 : 0.32;
    for (const mat of this.runwayNightLights) {
      mat.emissiveIntensity = nightGlow;
    }
    const reilFlash = Math.sin(elapsed * 9.0) > 0.84;
    for (const mat of this.reilMats) {
      mat.emissiveIntensity = reilFlash ? 4.2 : 0.2;
    }

    // Rotate active navigation rings
    for (let i = 0; i < this.waypointMeshes.length; i++) {
      if (this.waypointMeshes[i].visible) {
        this.waypointMeshes[i].children[1].rotation.z = elapsed * 1.4 + i;
      }
    }
  }

  public dispose(): void {
    this.disposableGeos.forEach((g) => g.dispose());
    this.disposableMats.forEach((m) => m.dispose());
    this.disposableTextures.forEach((t) => t.dispose());
  }
}
