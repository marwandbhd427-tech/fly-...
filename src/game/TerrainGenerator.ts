import * as THREE from 'three';

export interface AirportDefinition {
  id: string;
  name: string;
  icao: string;
  x: number;
  z: number;
  elevation: number;
  length: number;
  width: number;
  headingRad: number; // 0 = aligned with Z axis (-Z is North)
}

export interface SettlementDefinition {
  id: string;
  name: string;
  x: number;
  z: number;
  radius: number;
}

export const MAIN_AIRPORT: AirportDefinition = {
  id: 'skyforce_intl',
  name: 'Skyforce Coastal Airfield',
  icao: 'KISF',
  x: 0,
  z: 0,
  elevation: 7.0,
  length: 1100,
  width: 48,
  headingRad: 0,
};

export const NORTH_AIRSTRIP: AirportDefinition = {
  id: 'aurora_strip',
  name: 'Aurora Ridge Airstrip',
  icao: 'KAUR',
  x: 2150,
  z: -2450,
  elevation: 18.0,
  length: 820,
  width: 38,
  headingRad: 0,
};

export const SETTLEMENTS: SettlementDefinition[] = [
  { id: 'harbor_town', name: 'Port Meridian', x: -620, z: 360, radius: 220 },
  { id: 'valley_village', name: 'Cedar Creek', x: -1350, z: -1280, radius: 190 },
  { id: 'east_cove', name: 'Azure Cove', x: 1880, z: -1820, radius: 180 },
];

export class TerrainGenerator {
  public readonly worldSize = 14000; // 14 km x 14 km playable ocean + archipelago
  public readonly islandRadius = 4600;
  private readonly perm: Uint8Array;

  constructor(seed = 4219) {
    this.perm = new Uint8Array(512);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    let s = seed >>> 0;
    for (let i = 255; i > 0; i--) {
      s = (s * 1664525 + 1013904223) >>> 0;
      const j = s % (i + 1);
      const tmp = p[i];
      p[i] = p[j];
      p[j] = tmp;
    }
    for (let i = 0; i < 512; i++) {
      this.perm[i] = p[i & 255];
    }
  }

  private fade(t: number): number {
    return t * t * t * (t * (t * 6 - 15) + 10);
  }

  private lerp(a: number, b: number, t: number): number {
    return a + (b - a) * t;
  }

  private grad(hash: number, x: number, y: number): number {
    const h = hash & 7;
    const u = h < 4 ? x : y;
    const v = h < 4 ? y : x;
    return ((h & 1) !== 0 ? -u : u) + ((h & 2) !== 0 ? -2.0 * v : 2.0 * v);
  }

  private noise2D(x: number, y: number): number {
    const X = Math.floor(x) & 255;
    const Y = Math.floor(y) & 255;
    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);
    const u = this.fade(xf);
    const v = this.fade(yf);

    const aa = this.perm[this.perm[X] + Y];
    const ab = this.perm[this.perm[X] + Y + 1];
    const ba = this.perm[this.perm[X + 1] + Y];
    const bb = this.perm[this.perm[X + 1] + Y + 1];

    const x1 = this.lerp(this.grad(aa, xf, yf), this.grad(ba, xf - 1, yf), u);
    const x2 = this.lerp(this.grad(ab, xf, yf - 1), this.grad(bb, xf - 1, yf - 1), u);
    return this.lerp(x1, x2, v) * 0.5; // approx [-1, 1]
  }

  private fbm(x: number, y: number, octaves = 5): number {
    let val = 0;
    let amp = 0.5;
    let freq = 1;
    for (let i = 0; i < octaves; i++) {
      val += amp * this.noise2D(x * freq, y * freq);
      freq *= 2.03;
      amp *= 0.5;
    }
    return val;
  }

  private ridged(x: number, y: number, octaves = 4): number {
    let val = 0;
    let amp = 0.5;
    let freq = 1;
    let weight = 1;
    for (let i = 0; i < octaves; i++) {
      let n = 1.0 - Math.abs(this.noise2D(x * freq, y * freq));
      n = n * n * weight;
      weight = Math.min(1, Math.max(0, n * 1.8));
      val += n * amp;
      freq *= 2.1;
      amp *= 0.5;
    }
    return val;
  }

  private smoothstep(edge0: number, edge1: number, x: number): number {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  }

  private flattenZone(
    baseHeight: number,
    x: number,
    z: number,
    cx: number,
    cz: number,
    halfW: number,
    halfL: number,
    blendMargin: number,
    targetElev: number
  ): number {
    const dx = Math.max(0, Math.abs(x - cx) - halfW);
    const dz = Math.max(0, Math.abs(z - cz) - halfL);
    const dist = Math.hypot(dx, dz);
    if (dist >= blendMargin) return baseHeight;
    const t = this.smoothstep(0, blendMargin, dist);
    return this.lerp(targetElev, baseHeight, t);
  }

  /**
   * Exact deterministic world height at any (x, z) coordinate in meters.
   * Sea level is y = 0.
   */
  public getHeightAt(x: number, z: number): number {
    // Organic archipelago shape: main central/western island + eastern peninsula
    const dxMain = (x + 200) / 3600;
    const dzMain = (z + 400) / 3900;
    const distMain = Math.hypot(dxMain, dzMain);

    const dxEast = (x - 2200) / 1600;
    const dzEast = (z + 2100) / 1550;
    const distEast = Math.hypot(dxEast, dzEast);

    const dxSouth = (x - 1400) / 1200;
    const dzSouth = (z - 1600) / 1100;
    const distSouth = Math.hypot(dxSouth, dzSouth);

    const warp = this.fbm(x * 0.00028 + 3.1, z * 0.00028 - 1.7, 3) * 0.28;
    const mainMask = 1.0 - this.smoothstep(0.42, 1.05, distMain + warp);
    const eastMask = 1.0 - this.smoothstep(0.35, 0.98, distEast + warp * 0.7);
    const southMask = 1.0 - this.smoothstep(0.3, 0.92, distSouth - warp * 0.6);

    const islandMask = Math.max(mainMask, eastMask * 0.92, southMask * 0.85);
    if (islandMask <= 0.001) {
      return -22;
    }

    // Rolling valley floor & hills
    const hills = (this.fbm(x * 0.00055 + 11.2, z * 0.00055 + 5.4, 5) * 0.5 + 0.5) * 165;

    // Dramatic mountain ridges concentrated northwest and central-north
    const ridgeBase = this.ridged(x * 0.00042 - 4.2, z * 0.00042 + 8.9, 4);
    const peakNorthMask = 1.0 - this.smoothstep(300, 2100, Math.hypot(x + 950, z + 2100));
    const peakWestMask = 1.0 - this.smoothstep(250, 1800, Math.hypot(x + 2100, z + 600));
    const peakEastMask = 1.0 - this.smoothstep(200, 1350, Math.hypot(x - 2850, z + 2950));
    const mountainFactor = Math.min(1, peakNorthMask * 1.15 + peakWestMask * 0.95 + peakEastMask * 0.8);

    const mountains = ridgeBase * 680 * mountainFactor;

    // Coastal shelf shaping: smooth beaches near shoreline
    let h = -18 + islandMask * (24 + hills * 0.62 + mountains);

    // Subtle multi-scale micro-detail above shoreline
    if (h > 1.5) {
      const micro = this.fbm(x * 0.0024, z * 0.0024, 2) * 5.2;
      const ridgeCrease = mountainFactor * (this.ridged(x * 0.0012 + 2.3, z * 0.0012 - 1.9, 2) - 0.35) * 28;
      h += micro + Math.max(0, ridgeCrease);
    }

    // Flatten main coastal airport & approach corridor
    h = this.flattenZone(h, x, z, MAIN_AIRPORT.x, MAIN_AIRPORT.z, 175, 680, 280, MAIN_AIRPORT.elevation);

    // Flatten northern ridge airstrip
    h = this.flattenZone(h, x, z, NORTH_AIRSTRIP.x, NORTH_AIRSTRIP.z, 130, 510, 240, NORTH_AIRSTRIP.elevation);

    // Flatten settlement pads gently
    for (const st of SETTLEMENTS) {
      h = this.flattenZone(h, x, z, st.x, st.z, st.radius * 0.6, st.radius * 0.6, 150, 9.5);
    }

    return h;
  }

  /**
   * Generates a compact 128x128 heightmap DataTexture covering the primary island mesh
   * so the ocean shader can render turquoise shallow reefs and animated shoreline surf foam.
   * Channel R encodes elevation clamped to [-22, 42] mapped to [0, 255].
   */
  public buildHeightmapTexture(size = 128): {
    texture: THREE.DataTexture;
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  } {
    const span = 10800;
    const offsetZ = -400;
    const minX = -span * 0.5;
    const maxX = span * 0.5;
    const minZ = offsetZ - span * 0.5;
    const maxZ = offsetZ + span * 0.5;

    const data = new Uint8Array(size * size * 4);
    for (let j = 0; j < size; j++) {
      const tz = j / (size - 1);
      const wz = minZ + tz * span;
      for (let i = 0; i < size; i++) {
        const tx = i / (size - 1);
        const wx = minX + tx * span;
        const h = this.getHeightAt(wx, wz);
        const norm = Math.max(0, Math.min(1, (h + 22) / 64));
        const val = Math.round(norm * 255);
        const idx = (j * size + i) * 4;
        data[idx] = val;
        data[idx + 1] = val;
        data[idx + 2] = val;
        data[idx + 3] = 255;
      }
    }

    const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.needsUpdate = true;

    return { texture, minX, maxX, minZ, maxZ };
  }

  public getNormalAt(x: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
    const eps = 2.0;
    const hL = this.getHeightAt(x - eps, z);
    const hR = this.getHeightAt(x + eps, z);
    const hD = this.getHeightAt(x, z - eps);
    const hU = this.getHeightAt(x, z + eps);
    out.set(hL - hR, 2 * eps, hD - hU).normalize();
    return out;
  }

  public terrainUniforms: {
    uTime: { value: number };
    uWindDir: { value: THREE.Vector2 };
    uCloudShadowStrength: { value: number };
  } = {
    uTime: { value: 0 },
    uWindDir: { value: new THREE.Vector2(0.8, 0.4) },
    uCloudShadowStrength: { value: 0.28 },
  };

  /**
   * Builds the primary island terrain mesh with a world-space multi-biome PBR shader
   * (rock striations, grass/forest mottling, wet shoreline darkening, alpine snow sparkle,
   * and drifting cloud shadow projection) plus distant outer horizon ridges.
   */
  public buildTerrainMeshes(
    detailTexture: THREE.CanvasTexture,
    bumpTexture: THREE.CanvasTexture,
    highDetailSegments = 220
  ): THREE.Group {
    const group = new THREE.Group();
    group.name = 'IslandTerrain';

    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: detailTexture,
      bumpMap: bumpTexture,
      bumpScale: 3.4,
      roughness: 0.94,
      metalness: 0.01,
    });

    const uniforms = this.terrainUniforms;
    terrainMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uniforms.uTime;
      shader.uniforms.uWindDir = uniforms.uWindDir;
      shader.uniforms.uCloudShadowStrength = uniforms.uCloudShadowStrength;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vTerrainWorldPos;
           varying vec3 vTerrainWorldNormal;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           vec4 twp = modelMatrix * vec4(transformed, 1.0);
           vTerrainWorldPos = twp.xyz;
           vTerrainWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uTime;
           uniform vec2 uWindDir;
           uniform float uCloudShadowStrength;
           varying vec3 vTerrainWorldPos;
           varying vec3 vTerrainWorldNormal;
           float tHash(vec2 p) {
             return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
           }
           float tNoise(vec2 p) {
             vec2 i = floor(p);
             vec2 f = fract(p);
             f = f * f * (3.0 - 2.0 * f);
             float a = tHash(i);
             float b = tHash(i + vec2(1.0, 0.0));
             float c = tHash(i + vec2(0.0, 1.0));
             float d = tHash(i + vec2(1.0, 1.0));
             return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
           }`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           {
             vec2 wp = vTerrainWorldPos.xz;
             float h = vTerrainWorldPos.y;
             float slope = 1.0 - clamp(vTerrainWorldNormal.y, 0.0, 1.0);

             // Multi-scale world-space ground variation (breaks up vertex color smoothness with zero banding)
             float nMacro = tNoise(wp * 0.0021);
             float nMid = tNoise(wp * 0.0115);
             float nFine = tNoise(wp * 0.048);
             float nMicro = tNoise(wp * 0.14);
             float ridge = 1.0 - abs(nMid * 2.0 - 1.0);
             float detailMul = 0.78 + nMacro * 0.18 + nMid * 0.14 + nFine * 0.09 + nMicro * 0.05;
             diffuseColor.rgb *= detailMul;

             // Realistic fractured granite / alpine basalt rock with sharp vertical fissures & scree fans
             if (slope > 0.11) {
               float f1 = tNoise(wp * 0.018 + vec2(h * 0.012, -h * 0.008));
               float f2 = tNoise(wp * 0.056 + vec2(-h * 0.018, h * 0.014));
               float fissure = 1.0 - abs(f1 * 2.0 - 1.0);
               float rockFbm = clamp(ridge * 0.42 + fissure * 0.36 + f2 * 0.22, 0.0, 1.0);
               vec3 darkBasalt = vec3(0.065, 0.072, 0.082);
               vec3 midSlate = vec3(0.16, 0.165, 0.17);
               vec3 warmGranite = vec3(0.27, 0.245, 0.22);
               vec3 cliffCol = mix(darkBasalt, midSlate, smoothstep(0.18, 0.56, rockFbm));
               cliffCol = mix(cliffCol, warmGranite, smoothstep(0.58, 0.90, rockFbm));
               // Subtle alpine lichen/moss in sheltered rock pockets below treeline
               if (h < 275.0) {
                 float lichen = smoothstep(0.56, 0.80, nMacro * 0.62 + nMid * 0.38) * (1.0 - smoothstep(0.42, 0.68, slope));
                 cliffCol = mix(cliffCol, vec3(0.11, 0.15, 0.08), lichen * 0.48);
               }
               // Scree/talus apron fan softening transition between cliffs and meadows
               float screeBand = smoothstep(0.11, 0.26, slope) * (1.0 - smoothstep(0.28, 0.48, slope));
               cliffCol = mix(cliffCol, vec3(0.20, 0.19, 0.17), screeBand * 0.35);
               float rockW = smoothstep(0.11, 0.38, slope + (fissure - 0.5) * 0.16);
               diffuseColor.rgb = mix(diffuseColor.rgb, cliffCol, rockW * 0.88);
             }

             // Natural forest-floor / dry golden meadow mottling on valleys & gentle hills
             if (h > 4.0 && h < 230.0 && slope < 0.28) {
               float forestPatch = smoothstep(0.36, 0.74, nMacro * 0.68 + nMid * 0.32);
               diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.68, 0.82, 0.60), forestPatch * 0.42);
               float dryGrass = smoothstep(0.62, 0.88, nMacro * 0.5 + nMid * 0.5) * (1.0 - smoothstep(90.0, 190.0, h));
               diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.22, 0.20, 0.11), dryGrass * 0.25);
             }

             // Wet coastal shoreline darkening near sea level
             if (h > -1.0 && h < 2.2) {
               float wet = 1.0 - smoothstep(-0.1, 2.2, h);
               diffuseColor.rgb *= mix(1.0, 0.52, wet);
             }

             // Natural alpine snow dusting with crevice pooling and crisp cornice breakup
             if (h > 335.0) {
               float snowNoise = nMacro * 0.5 + nMid * 0.32 + nFine * 0.18;
               float crevicePool = smoothstep(0.45, 0.72, ridge) * 0.18;
               float snowMask = smoothstep(345.0, 495.0, h + (snowNoise - 0.48 + crevicePool) * 145.0)
                              * (1.0 - smoothstep(0.32, 0.64, slope));
               vec3 snowShade = vec3(0.60, 0.69, 0.82);
               vec3 snowLit = vec3(0.89, 0.92, 0.96);
               vec3 snowCol = mix(snowShade, snowLit, smoothstep(0.26, 0.78, nMid));
               diffuseColor.rgb = mix(diffuseColor.rgb, snowCol, snowMask * 0.90);
             }

             // Drifting soft cloud shadows across valleys & peaks
             vec2 cUv = wp * 0.00038 - uWindDir * uTime * 0.007;
             float cloudN = tNoise(cUv) * 0.62 + tNoise(cUv * 2.2 + 4.3) * 0.38;
             float shadowMask = smoothstep(0.46, 0.74, cloudN) * uCloudShadowStrength;
             diffuseColor.rgb *= (1.0 - shadowMask);
           }`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
           // Wet shoreline sand becomes glossy; alpine snow gets subtle sheen
           if (vTerrainWorldPos.y > -0.5 && vTerrainWorldPos.y < 1.8) {
             roughnessFactor = mix(roughnessFactor, 0.24, 1.0 - smoothstep(-0.1, 1.8, vTerrainWorldPos.y));
           } else if (vTerrainWorldPos.y > 390.0) {
             roughnessFactor = mix(roughnessFactor, 0.55, smoothstep(390.0, 510.0, vTerrainWorldPos.y));
           }`
        );
    };
    terrainMat.customProgramCacheKey = () => 'skyforce_terrain_v3';

    // Primary island mesh: 10,800m x 10,800m centered at (0, -400)
    const span = 10800;
    const cols = highDetailSegments + 1;
    const cellStep = span / highDetailSegments;
    const geo = new THREE.PlaneGeometry(span, span, highDetailSegments, highDetailSegments);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const heights = new Float32Array(pos.count);
    const colors = new Float32Array(pos.count * 3);
    const cWetSand = new THREE.Color(0x6e6047);
    const cSand = new THREE.Color(0xb8a47c);
    const cGrassLow = new THREE.Color(0x3a592b);
    const cMeadow = new THREE.Color(0x4f6834);
    const cForest = new THREE.Color(0x213a1c);
    const cTalus = new THREE.Color(0x55524c);
    const cRock = new THREE.Color(0x3a3e44);
    const cSnow = new THREE.Color(0xdbe6f0);
    const cSeabed = new THREE.Color(0x0e3340);
    const cAirport = new THREE.Color(0x3e5430);
    const tmpColor = new THREE.Color();

    const offsetZ = -400;

    // Pass 1: Evaluate deterministic height once per vertex (cuts startup noise calls by ~3x)
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i);
      const wz = pos.getZ(i) + offsetZ;
      pos.setZ(i, wz);
      const h = this.getHeightAt(wx, wz);
      heights[i] = h;
      pos.setY(i, h);
    }

    // Pass 2: Compute slope & realistic biome vertex colors from cached height grid
    for (let row = 0; row < cols; row++) {
      for (let col = 0; col < cols; col++) {
        const i = row * cols + col;
        const wx = pos.getX(i);
        const wz = pos.getZ(i);
        const h = heights[i];

        const hL = heights[row * cols + Math.max(0, col - 1)];
        const hR = heights[row * cols + Math.min(cols - 1, col + 1)];
        const hU = heights[Math.max(0, row - 1) * cols + col];
        const hD = heights[Math.min(cols - 1, row + 1) * cols + col];
        const slope = Math.hypot((hR - hL) / (2 * cellStep), (hD - hU) / (2 * cellStep));

        if (h < -0.5) {
          const depthT = Math.max(0, Math.min(1, (h + 12) / 11.5));
          tmpColor.copy(cSeabed).lerp(cWetSand, depthT * depthT);
        } else if (h < 4.0) {
          if (h < 1.1) {
            tmpColor.copy(cWetSand).lerp(cSand, Math.max(0, (h + 0.5) / 1.6));
          } else if (h < 2.6) {
            tmpColor.copy(cSand);
          } else {
            tmpColor.copy(cSand).lerp(cGrassLow, (h - 2.6) / 1.4);
          }
          // Coastal rocky headlands on steep shores
          const cliffShore = this.smoothstep(0.28, 0.58, slope);
          if (cliffShore > 0) tmpColor.lerp(cRock, cliffShore * 0.85);
        } else {
          // Rolling meadow / forest transition
          const elevT = Math.min(1, Math.max(0, (h - 10) / 170));
          const meadowPatch = this.noise2D(wx * 0.0011 + 5.2, wz * 0.0011 - 3.7) * 0.5 + 0.5;
          tmpColor.copy(cGrassLow).lerp(cMeadow, meadowPatch * 0.55).lerp(cForest, elevT * 0.86);

          // Airport mown turf apron tint
          const distMainAp = Math.max(Math.abs(wx - MAIN_AIRPORT.x) - 180, Math.abs(wz - MAIN_AIRPORT.z) - 660);
          if (distMainAp < 120) {
            tmpColor.lerp(cAirport, (1 - Math.max(0, distMainAp) / 120) * 0.68);
          }
          const distNorthAp = Math.max(Math.abs(wx - NORTH_AIRSTRIP.x) - 140, Math.abs(wz - NORTH_AIRSTRIP.z) - 500);
          if (distNorthAp < 100) {
            tmpColor.lerp(cAirport, (1 - Math.max(0, distNorthAp) / 100) * 0.58);
          }

          // Alpine scree / talus transition before steep granite cliffs
          const talusBlend = this.smoothstep(150, 270, h) * 0.65 + this.smoothstep(0.20, 0.44, slope) * 0.55;
          if (talusBlend > 0) {
            tmpColor.lerp(cTalus, Math.min(1, talusBlend));
          }

          const rockBlend = this.smoothstep(0.28, 0.62, slope) + this.smoothstep(240, 420, h) * 0.72;
          if (rockBlend > 0) {
            tmpColor.lerp(cRock, Math.min(1, rockBlend));
          }

          // Noise-modulated snowline above 390m (handled softly in shader too)
          if (h > 410) {
            const snowBlend =
              this.smoothstep(410, 540, h) * (1 - this.smoothstep(0.45, 0.95, slope) * 0.78);
            tmpColor.lerp(cSnow, Math.max(0, Math.min(1, snowBlend)));
          }
        }

        // Subtle organic multi-scale surface variation
        const tint =
          0.92 +
          0.1 * (this.noise2D(wx * 0.0042, wz * 0.0042) * 0.5 + 0.5) +
          0.06 * (this.noise2D(wx * 0.011 + 17.3, wz * 0.011 - 9.1) * 0.5 + 0.5);
        colors[i * 3] = Math.min(1, tmpColor.r * tint);
        colors[i * 3 + 1] = Math.min(1, tmpColor.g * tint);
        colors[i * 3 + 2] = Math.min(1, tmpColor.b * tint);
      }
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    // Scale UVs so detail texture repeats cleanly across the island
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * 96, uv.getY(i) * 96);
    }

    const mesh = new THREE.Mesh(geo, terrainMat);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    group.add(mesh);

    // Distant horizon silhouette islands so ocean never feels empty
    const distIslandMat = new THREE.MeshStandardMaterial({
      color: 0x3b4d5a,
      roughness: 0.95,
      metalness: 0.0,
    });
    const distantSpecs = [
      { x: -7800, z: -6900, rx: 1450, ry: 520, rz: 1050 },
      { x: 7600, z: -6200, rx: 1650, ry: 440, rz: 1180 },
      { x: 8400, z: 3200, rx: 1320, ry: 340, rz: 960 },
      { x: -7200, z: 6800, rx: 1580, ry: 390, rz: 1120 },
      { x: -1200, z: -9600, rx: 2100, ry: 610, rz: 1200 },
    ];
    for (const d of distantSpecs) {
      const iGeo = new THREE.ConeGeometry(1, 1, 16, 4);
      const posI = iGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < posI.count; i++) {
        const vx = posI.getX(i);
        const vy = posI.getY(i);
        const vz = posI.getZ(i);
        const n = 0.72 + 0.36 * (this.noise2D(vx * 3.1 + d.x * 0.01, vz * 3.1 + d.z * 0.01) * 0.5 + 0.5);
        posI.setXYZ(i, vx * d.rx * n, (vy + 0.5) * d.ry * (vy > -0.45 ? n : 1), vz * d.rz * n);
      }
      iGeo.computeVertexNormals();
      const dMesh = new THREE.Mesh(iGeo, distIslandMat);
      dMesh.position.set(d.x, -18, d.z);
      group.add(dMesh);
    }

    return group;
  }

  public static createTerrainDetailTextures(maxAnisotropy: number): {
    colorMap: THREE.CanvasTexture;
    bumpMap: THREE.CanvasTexture;
  } {
    const size = 256;
    const colorCanvas = document.createElement('canvas');
    colorCanvas.width = size;
    colorCanvas.height = size;
    const cCtx = colorCanvas.getContext('2d')!;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bCtx = bumpCanvas.getContext('2d')!;

    const cImg = cCtx.createImageData(size, size);
    const bImg = bCtx.createImageData(size, size);

    // Seamless periodic value noise (completely eliminates parallel diagonal sine stripes on hills)
    const pHash = (ix: number, iy: number, period: number, seed: number) => {
      const wx = ((ix % period) + period) % period;
      const wy = ((iy % period) + period) % period;
      let h = (Math.imul(wx, 374761393) + Math.imul(wy, 668265263) + Math.imul(seed, 1442695041)) | 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    };
    const pNoise = (u: number, v: number, period: number, seed: number) => {
      const x = u * period;
      const y = v * period;
      const xi = Math.floor(x);
      const yi = Math.floor(y);
      const xf = x - xi;
      const yf = y - yi;
      const sx = xf * xf * (3 - 2 * xf);
      const sy = yf * yf * (3 - 2 * yf);
      const a = pHash(xi, yi, period, seed);
      const b = pHash(xi + 1, yi, period, seed);
      const c = pHash(xi, yi + 1, period, seed);
      const d = pHash(xi + 1, yi + 1, period, seed);
      return (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy) - 0.5;
    };

    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const n =
          pNoise(u, v, 4, 17) * 0.55 +
          pNoise(u, v, 9, 43) * 0.35 +
          pNoise(u, v, 19, 89) * 0.24 +
          pNoise(u, v, 41, 131) * 0.16;

        const cVal = Math.max(198, Math.min(255, Math.round(234 + n * 42)));
        const bVal = Math.max(0, Math.min(255, Math.round(128 + n * 120)));
        const idx = (y * size + x) * 4;
        cImg.data[idx] = cVal;
        cImg.data[idx + 1] = Math.max(196, Math.min(255, cVal + 1));
        cImg.data[idx + 2] = Math.max(190, Math.min(255, cVal - 2));
        cImg.data[idx + 3] = 255;

        bImg.data[idx] = bVal;
        bImg.data[idx + 1] = bVal;
        bImg.data[idx + 2] = bVal;
        bImg.data[idx + 3] = 255;
      }
    }

    cCtx.putImageData(cImg, 0, 0);
    bCtx.putImageData(bImg, 0, 0);

    const colorMap = new THREE.CanvasTexture(colorCanvas);
    colorMap.colorSpace = THREE.SRGBColorSpace;
    colorMap.wrapS = THREE.RepeatWrapping;
    colorMap.wrapT = THREE.RepeatWrapping;
    colorMap.anisotropy = maxAnisotropy;

    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.anisotropy = maxAnisotropy;

    return { colorMap, bumpMap };
  }
}
