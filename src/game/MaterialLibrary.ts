import * as THREE from 'three';

/**
 * Deterministic fast hash for repeatable procedural textures (zero external asset dependencies).
 */
function hash2(x: number, y: number, seed = 17): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoise2D(x: number, y: number, seed = 17): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, seed);
  const b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed);
  const d = hash2(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm2D(x: number, y: number, octaves = 4, seed = 17): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    val += amp * valueNoise2D(x * freq, y * freq, seed + i * 31);
    norm += amp;
    freq *= 2.02;
    amp *= 0.5;
  }
  return val / norm;
}

/**
 * Converts a 2D grayscale height buffer into a tangent-space RGB normal DataTexture (linear space).
 */
export function heightFieldToNormalTexture(
  heights: Float32Array,
  size: number,
  strength: number,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const at = (x: number, y: number) => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return heights[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);
      const idx = (y * size + x) * 4;
      data[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates an outdoor aviation sky+horizon+sun+ground PMREM environment map
 * so aircraft fuselages, titanium exhaust nozzles, canopies, and glass terminals
 * reflect realistic daylight sky & warm sunlight instead of a grey indoor studio box.
 */
export function buildAviationEnvironmentMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  const envScene = new THREE.Scene();

  const domeGeo = new THREE.SphereGeometry(40, 32, 20);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float up = clamp(d.y, 0.0, 1.0);
        float dn = clamp(-d.y, 0.0, 1.0);

        // Rich azure zenith -> crisp bright atmospheric horizon -> earthy olive ground bounce
        vec3 zenith = vec3(0.08, 0.24, 0.62);
        vec3 horizon = vec3(0.68, 0.80, 0.94);
        vec3 ground = vec3(0.09, 0.11, 0.08);
        vec3 col = d.y >= 0.0
          ? mix(horizon, zenith, pow(up, 0.55))
          : mix(horizon * 0.45, ground, pow(dn, 0.45));

        // Crisp warm solar softbox reflection disk for aviation aluminum & canopy specular streaks
        vec3 sunDir = normalize(vec3(0.55, 0.62, -0.56));
        float sunDot = max(dot(d, sunDir), 0.0);
        col += vec3(1.0, 0.93, 0.80) * (pow(sunDot, 16.0) * 0.95 + smoothstep(0.96, 0.996, sunDot) * 4.2);

        // Opposite cool sky bounce highlight
        vec3 fillDir = normalize(vec3(-0.65, 0.35, 0.6));
        col += vec3(0.45, 0.62, 0.88) * pow(max(dot(d, fillDir), 0.0), 4.0) * 0.45;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const dome = new THREE.Mesh(domeGeo, domeMat);
  envScene.add(dome);

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const rt = pmrem.fromScene(envScene, 0.02);
  domeGeo.dispose();
  domeMat.dispose();
  pmrem.dispose();
  return rt.texture;
}

/**
 * Generates a pure-white RGB, multi-lobe feathered FBM alpha cumulus cloud texture.
 * Keeping RGB pure white avoids double-darkening when tinted by sunlit/shadowed shader colors.
 */
export function createSoftCloudAlphaTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x / size) * 2 - 1;
      const ny = (y / size) * 2 - 1;
      // Slightly wider flat-bottomed cumulus silhouette
      const dist = Math.hypot(nx * 0.92, (ny + (ny > 0 ? 0.14 : -0.02)) * 1.15);
      const radial = Math.max(0, 1 - dist);
      const f = fbm2D(x * 0.032 + 11.3, y * 0.032 + 4.7, 5, 101);
      const fDetail = fbm2D(x * 0.085, y * 0.085, 3, 211);
      const shape = radial * 1.25 + (f - 0.48) * 0.85 + (fDetail - 0.5) * 0.25;
      const alpha = Math.max(0, Math.min(1, (shape - 0.28) * 2.15));
      // Smooth cubic falloff
      const smooth = alpha * alpha * (3 - 2 * alpha);

      const idx = (y * size + x) * 4;
      d[idx] = 255;
      d[idx + 1] = 255;
      d[idx + 2] = 255;
      d[idx + 3] = Math.round(smooth * 255);
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

/**
 * Generates a soft elliptical ground contact shadow CanvasTexture for grounded aircraft landing gear.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Soft fuselage oval + subtle wingspan cross shadow
  const drawBlob = (cx: number, cy: number, rx: number, ry: number, alpha: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(rx, ry);
    const g = ctx.createRadialGradient(0, 0, 0.08, 0, 0, 1);
    g.addColorStop(0, `rgba(6, 10, 16, ${alpha})`);
    g.addColorStop(0.55, `rgba(8, 12, 18, ${alpha * 0.48})`);
    g.addColorStop(1, 'rgba(8, 12, 18, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  drawBlob(128, 128, 34, 96, 0.58); // fuselage belly
  drawBlob(128, 134, 98, 28, 0.44); // wings shadow
  drawBlob(128, 198, 46, 14, 0.30); // horizontal tail
  // Tight contact puddles beneath nose + main wheels
  drawBlob(128, 72, 12, 12, 0.62);
  drawBlob(106, 136, 13, 13, 0.62);
  drawBlob(150, 136, 13, 13, 0.62);

  const tex = new THREE.CanvasTexture(c);
  tex.generateMipmaps = true;
  return tex;
}

/**
 * Generates corrugated architectural steel PBR textures (albedo, normal, roughness) for airport hangars.
 */
export function createCorrugatedMetalPBR(maxAnisotropy: number, baseHex = '#6c7684'): {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 256;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const cCtx = cCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  const heights = new Float32Array(size * size);
  const base = new THREE.Color(baseHex);
  const br = Math.round(base.r * 255);
  const bg = Math.round(base.g * 255);
  const bb = Math.round(base.b * 255);

  const img = cCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const grime = Math.pow(y / size, 2.2) * 0.24; // subtle weathering at base
    for (let x = 0; x < size; x++) {
      const rib = Math.sin((x / size) * Math.PI * 2 * 24) * 0.5 + 0.5;
      const seamH = y % 64 < 2 ? -0.35 : 0;
      const noise = (fbm2D(x * 0.06, y * 0.06, 3, 55) - 0.5) * 0.16;
      heights[y * size + x] = rib * 0.65 + seamH + noise;

      const shade = 0.88 + rib * 0.18 + noise - grime;
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.max(0, Math.min(255, Math.round(br * shade)));
      img.data[idx + 1] = Math.max(0, Math.min(255, Math.round(bg * shade)));
      img.data[idx + 2] = Math.max(0, Math.min(255, Math.round(bb * shade)));
      img.data[idx + 3] = 255;

      const rough = Math.max(70, Math.min(240, Math.round((0.46 + grime * 0.8 + (1 - rib) * 0.12 - noise * 0.3) * 255)));
      rImg.data[idx] = rough;
      rImg.data[idx + 1] = rough;
      rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;
    }
  }
  cCtx.putImageData(img, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const map = new THREE.CanvasTexture(cCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 1);
  map.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(3, 1);
  roughnessMap.anisotropy = maxAnisotropy;

  const normalMap = heightFieldToNormalTexture(heights, size, 2.2, maxAnisotropy, 3, 1);
  return { map, normalMap, roughnessMap };
}

/**
 * Generates weathered architectural precast concrete PBR maps for terminals, tower shafts, and foundations.
 */
export function createConcretePanelPBR(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 256;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const cCtx = cCanvas.getContext('2d')!;
  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;
  const heights = new Float32Array(size * size);
  const img = cCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const seam = x % 64 < 2 || y % 64 < 2;
      const panelHash = hash2(Math.floor(x / 64), Math.floor(y / 64), 71) - 0.5;
      const grit = fbm2D(x * 0.11, y * 0.11, 4, 89);
      const stain = fbm2D(x * 0.03, y * 0.015, 3, 97);
      const val = (0.58 + panelHash * 0.07 + (grit - 0.5) * 0.14 - Math.max(0, stain - 0.55) * 0.25) * (seam ? 0.65 : 1);
      heights[y * size + x] = grit * 0.4 + (seam ? -0.5 : 0);

      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round(Math.max(0, Math.min(1, val * 0.98)) * 255);
      img.data[idx + 1] = Math.round(Math.max(0, Math.min(1, val * 0.97)) * 255);
      img.data[idx + 2] = Math.round(Math.max(0, Math.min(1, val * 0.93)) * 255);
      img.data[idx + 3] = 255;

      const rv = Math.round(Math.max(165, Math.min(248, (0.82 + (grit - 0.5) * 0.18) * 255)));
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;
    }
  }
  cCtx.putImageData(img, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const map = new THREE.CanvasTexture(cCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  map.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2, 2);
  roughnessMap.anisotropy = maxAnisotropy;

  const normalMap = heightFieldToNormalTexture(heights, size, 1.8, maxAnisotropy, 2, 2);
  return { map, normalMap, roughnessMap };
}

/**
 * Generates dark architectural curtain-wall glazing with crisp dark aluminum mullions & interior depth variation.
 */
export function createCurtainWallGlassPBR(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#0e1d2e';
  ctx.fillRect(0, 0, size, size);

  const cols = 8;
  const rows = 4;
  const pw = size / cols;
  const ph = size / rows;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const h = hash2(col, r, 33);
      const lit = h > 0.72;
      ctx.fillStyle = lit
        ? `rgba(215, 195, 150, ${0.22 + (h - 0.72) * 0.6})`
        : `rgba(38, 66, 98, ${0.25 + h * 0.35})`;
      ctx.fillRect(col * pw + 3, r * ph + 3, pw - 6, ph - 6);
    }
  }
  ctx.strokeStyle = '#141a22';
  ctx.lineWidth = 4;
  for (let i = 0; i <= cols; i++) {
    ctx.beginPath(); ctx.moveTo(i * pw, 0); ctx.lineTo(i * pw, size); ctx.stroke();
  }
  for (let j = 0; j <= rows; j++) {
    ctx.beginPath(); ctx.moveTo(0, j * ph); ctx.lineTo(size, j * ph); ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates a high-resolution 1024x1024 aerospace skin PBR set (albedo, tangent-space normal,
 * roughness, metalness, AO) with recessed seams, flush rivets, hatches, stencil marks & airflow streaks.
 */
export function createAircraftSkinPBR(maxAnisotropy: number, darkLivery: boolean): {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.CanvasTexture;
  metalnessMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
} {
  const size = 1024;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size; cCanvas.height = size;
  const cCtx = cCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size; rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  const mCanvas = document.createElement('canvas');
  mCanvas.width = size; mCanvas.height = size;
  const mCtx = mCanvas.getContext('2d')!;

  const aCanvas = document.createElement('canvas');
  aCanvas.width = size; aCanvas.height = size;
  const aCtx = aCanvas.getContext('2d')!;

  const heights = new Float32Array(size * size);
  heights.fill(0.5);

  const baseVal = darkLivery ? 204 : 228;
  cCtx.fillStyle = `rgb(${baseVal},${baseVal + 2},${baseVal + 5})`;
  cCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#5e5e5e';
  rCtx.fillRect(0, 0, size, size);
  // Painted fuselage base has moderate metallic sheen; exposed leading/access strips brighter
  mCtx.fillStyle = darkLivery ? '#8c8c8c' : '#646464';
  mCtx.fillRect(0, 0, size, size);
  aCtx.fillStyle = '#ffffff';
  aCtx.fillRect(0, 0, size, size);

  const cols = [0, 128, 256, 384, 512, 640, 768, 896, 1024];
  const rows = [0, 112, 240, 368, 512, 656, 784, 904, 1024];

  // Subtle individual alloy/composite panel variation across albedo, roughness & metalness
  for (let r = 0; r < rows.length - 1; r++) {
    for (let c = 0; c < cols.length - 1; c++) {
      const n = (hash2(c, r, 13) - 0.5) * 14;
      const v = Math.round(baseVal + n);
      cCtx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
      cCtx.fillRect(cols[c], rows[r], cols[c + 1] - cols[c], rows[r + 1] - rows[r]);

      const rv = Math.round(68 + hash2(c, r, 29) * 44);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(cols[c], rows[r], cols[c + 1] - cols[c], rows[r + 1] - rows[r]);

      const mv = Math.round((darkLivery ? 128 : 90) + hash2(c, r, 53) * 42);
      mCtx.fillStyle = `rgb(${mv},${mv},${mv})`;
      mCtx.fillRect(cols[c], rows[r], cols[c + 1] - cols[c], rows[r + 1] - rows[r]);
    }
  }

  // Fine directional brushed aluminum grain + subtle airflow oil/hydraulic streaks
  for (let y = 0; y < size; y += 2) {
    const g = Math.sin(y * 0.24) * 0.5 + 0.5;
    cCtx.fillStyle = g > 0.5 ? 'rgba(255,255,255,0.028)' : 'rgba(18,28,42,0.028)';
    cCtx.fillRect(0, y, size, 1);
  }
  for (let s = 0; s < 36; s++) {
    const sx = (s * 29 + 11) % size;
    const len = 110 + (s % 6) * 48;
    const grad = cCtx.createLinearGradient(sx, 0, sx, len);
    grad.addColorStop(0, 'rgba(24,32,44,0.12)');
    grad.addColorStop(1, 'rgba(24,32,44,0)');
    cCtx.fillStyle = grad;
    cCtx.fillRect(sx, 0, 3 + (s % 4) * 3, len);
  }

  const drawSeamLine = (x0: number, y0: number, x1: number, y1: number) => {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let i = 0; i <= steps; i++) {
      const px = Math.round(x0 + ((x1 - x0) * i) / steps) % size;
      const py = Math.round(y0 + ((y1 - y0) * i) / steps) % size;
      heights[py * size + px] = 0.06;
      if (px + 1 < size) heights[py * size + (px + 1)] = 0.22;
      if (py + 1 < size) heights[(py + 1) * size + px] = 0.22;
    }
  };

  cCtx.strokeStyle = 'rgba(26, 36, 52, 0.44)';
  cCtx.lineWidth = 1.8;
  rCtx.strokeStyle = '#c4c4c4';
  rCtx.lineWidth = 3.0;
  mCtx.strokeStyle = '#2a2a2a';
  mCtx.lineWidth = 2.6;
  aCtx.strokeStyle = 'rgba(115, 115, 115, 0.9)';
  aCtx.lineWidth = 3.8;

  for (const x of cols.slice(0, -1)) {
    cCtx.beginPath(); cCtx.moveTo(x, 0); cCtx.lineTo(x, size); cCtx.stroke();
    rCtx.beginPath(); rCtx.moveTo(x, 0); rCtx.lineTo(x, size); rCtx.stroke();
    mCtx.beginPath(); mCtx.moveTo(x, 0); mCtx.lineTo(x, size); mCtx.stroke();
    aCtx.beginPath(); aCtx.moveTo(x, 0); aCtx.lineTo(x, size); aCtx.stroke();
    drawSeamLine(x, 0, x, size - 1);
  }
  for (const y of rows.slice(0, -1)) {
    cCtx.beginPath(); cCtx.moveTo(0, y); cCtx.lineTo(size, y); cCtx.stroke();
    rCtx.beginPath(); rCtx.moveTo(0, y); rCtx.lineTo(size, y); rCtx.stroke();
    mCtx.beginPath(); mCtx.moveTo(0, y); mCtx.lineTo(size, y); mCtx.stroke();
    aCtx.beginPath(); aCtx.moveTo(0, y); aCtx.lineTo(size, y); aCtx.stroke();
    drawSeamLine(0, y, size - 1, y);

    // Dense flush rivets & Dzus fasteners along panel seams
    cCtx.fillStyle = 'rgba(32,42,58,0.46)';
    for (let rx = 10; rx < size; rx += 16) {
      const y1 = (y + 6) % size;
      const y2 = (y - 7 + size) % size;
      cCtx.fillRect(rx, y1, 2, 2);
      cCtx.fillRect(rx, y2, 2, 2);
      heights[y1 * size + rx] = 0.18;
      heights[y2 * size + rx] = 0.18;
    }
  }

  // Avionics inspection hatches, bare-metal latch strips & warning stencil callouts
  const hatches = [
    { x: 40, y: 138, w: 66, h: 52, bare: true },
    { x: 294, y: 268, w: 72, h: 54, bare: false },
    { x: 164, y: 404, w: 58, h: 46, bare: true },
    { x: 548, y: 148, w: 68, h: 50, bare: false },
    { x: 676, y: 548, w: 62, h: 44, bare: true },
    { x: 816, y: 274, w: 66, h: 48, bare: false },
  ];
  for (const h of hatches) {
    if (h.bare) {
      mCtx.fillStyle = '#cfcfcf';
      mCtx.fillRect(h.x, h.y, h.w, h.h);
      rCtx.fillStyle = '#404040';
      rCtx.fillRect(h.x, h.y, h.w, h.h);
    }
    cCtx.strokeStyle = 'rgba(22,32,46,0.58)';
    cCtx.lineWidth = 1.8;
    cCtx.strokeRect(h.x, h.y, h.w, h.h);
    aCtx.strokeStyle = '#888888';
    aCtx.strokeRect(h.x, h.y, h.w, h.h);
    drawSeamLine(h.x, h.y, h.x + h.w, h.y);
    drawSeamLine(h.x, h.y + h.h, h.x + h.w, h.y + h.h);
    // Corner screws
    cCtx.fillStyle = 'rgba(18,24,34,0.65)';
    for (const [cx, cy] of [[h.x + 5, h.y + 5], [h.x + h.w - 7, h.y + 5], [h.x + 5, h.y + h.h - 7], [h.x + h.w - 7, h.y + h.h - 7]]) {
      cCtx.fillRect(cx, cy, 3, 3);
    }
    // Crisp micro warning stencil bar
    cCtx.fillStyle = 'rgba(185,42,42,0.62)';
    cCtx.fillRect(h.x + 6, h.y - 11, 28, 4);
    cCtx.fillStyle = 'rgba(24,30,40,0.45)';
    cCtx.fillRect(h.x + 6, h.y - 5, 42, 2);
  }

  const map = new THREE.CanvasTexture(cCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping; map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping; roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = maxAnisotropy;

  const metalnessMap = new THREE.CanvasTexture(mCanvas);
  metalnessMap.wrapS = THREE.RepeatWrapping; metalnessMap.wrapT = THREE.RepeatWrapping;
  metalnessMap.anisotropy = maxAnisotropy;

  const aoMap = new THREE.CanvasTexture(aCanvas);
  aoMap.wrapS = THREE.RepeatWrapping; aoMap.wrapT = THREE.RepeatWrapping;
  aoMap.anisotropy = maxAnisotropy;

  const normalMap = heightFieldToNormalTexture(heights, size, 2.8, maxAnisotropy, 1, 1);
  return { map, normalMap, roughnessMap, metalnessMap, aoMap };
}

/**
 * Generates weathered mineral asphalt normal + roughness maps for runway surfaces.
 */
export function createRunwayAsphaltDetailPBR(maxAnisotropy: number): {
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 256;
  const heights = new Float32Array(size * size);
  const rCanvas = document.createElement('canvas');
  rCanvas.width = size; rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const coarse = fbm2D(x * 0.05, y * 0.05, 3, 211);
      const grit = hash2(x, y, 307);
      const h = coarse * 0.45 + grit * 0.55;
      heights[y * size + x] = h;
      const rv = Math.round(Math.max(150, Math.min(248, (0.72 + (coarse - 0.5) * 0.25 + (grit - 0.5) * 0.16) * 255)));
      const idx = (y * size + x) * 4;
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;
    }
  }
  rCtx.putImageData(rImg, 0, 0);

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping; roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(3, 28);
  roughnessMap.anisotropy = maxAnisotropy;

  const normalMap = heightFieldToNormalTexture(heights, size, 2.2, maxAnisotropy, 3, 28);
  return { normalMap, roughnessMap };
}

/**
 * Generates rough fractured coastal granite / basalt rock PBR textures for instanced boulders.
 */
export function createGraniteRockPBR(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 256;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size; cCanvas.height = size;
  const cCtx = cCanvas.getContext('2d')!;
  const rCanvas = document.createElement('canvas');
  rCanvas.width = size; rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;
  const heights = new Float32Array(size * size);
  const cImg = cCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const f = fbm2D(x * 0.045, y * 0.045, 5, 409);
      const ridge = 1 - Math.abs(fbm2D(x * 0.08, y * 0.08, 3, 521) * 2 - 1);
      const moss = Math.max(0, fbm2D(x * 0.035 + 7, y * 0.035 - 3, 3, 613) - 0.62) * 2.2;
      const h = f * 0.6 + ridge * 0.4;
      heights[y * size + x] = h;

      const base = 0.28 + h * 0.26;
      const idx = (y * size + x) * 4;
      cImg.data[idx] = Math.round(Math.min(1, base * (1 - moss * 0.4) + moss * 0.14) * 255);
      cImg.data[idx + 1] = Math.round(Math.min(1, base * (1 - moss * 0.2) + moss * 0.20) * 255);
      cImg.data[idx + 2] = Math.round(Math.min(1, base * (1 - moss * 0.4) + moss * 0.09) * 255);
      cImg.data[idx + 3] = 255;

      const rv = Math.round(Math.max(185, Math.min(252, (0.88 + (1 - ridge) * 0.1) * 255)));
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;
    }
  }
  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const map = new THREE.CanvasTexture(cCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping; map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping; roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = maxAnisotropy;

  const normalMap = heightFieldToNormalTexture(heights, size, 3.8, maxAnisotropy, 1, 1);
  return { map, normalMap, roughnessMap };
}

/**
 * Generates vertical fissured tree bark PBR maps for realistic instanced trunks & limbs.
 */
export function createBarkPBR(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
} {
  const size = 128;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size; cCanvas.height = size;
  const cCtx = cCanvas.getContext('2d')!;
  const heights = new Float32Array(size * size);
  const cImg = cCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const furrow = fbm2D(x * 0.28, y * 0.045, 4, 733);
      heights[y * size + x] = furrow;
      const shade = 0.24 + furrow * 0.34;
      const idx = (y * size + x) * 4;
      cImg.data[idx] = Math.round(shade * 1.15 * 255);
      cImg.data[idx + 1] = Math.round(shade * 0.85 * 255);
      cImg.data[idx + 2] = Math.round(shade * 0.62 * 255);
      cImg.data[idx + 3] = 255;
    }
  }
  cCtx.putImageData(cImg, 0, 0);

  const map = new THREE.CanvasTexture(cCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping; map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  const normalMap = heightFieldToNormalTexture(heights, size, 3.2, maxAnisotropy, 1, 2);
  return { map, normalMap };
}

