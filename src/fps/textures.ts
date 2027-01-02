import * as THREE from 'three';

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
}

interface SurfaceCanvasMaps {
  roughC: HTMLCanvasElement;
  bumpC: HTMLCanvasElement;
  normalC: HTMLCanvasElement;
}

interface PbrCanvasMaps extends SurfaceCanvasMaps {
  albedoC: HTMLCanvasElement;
}

const canvasCache = new Map<string, HTMLCanvasElement>();
const surfaceCache = new Map<string, SurfaceCanvasMaps>();
const pbrMapsCache = new Map<string, PbrCanvasMaps>();

/** Clear all memoized procedural HTMLCanvasElement bitmaps (intended for tests). */
export function clearProceduralCanvasCache(): void {
  canvasCache.clear();
  surfaceCache.clear();
  pbrMapsCache.clear();
}

function getOrCreateCanvas(key: string, build: () => HTMLCanvasElement): HTMLCanvasElement {
  let c = canvasCache.get(key);
  if (!c) {
    c = build();
    canvasCache.set(key, c);
  }
  return c;
}

function getOrCreateSurfaceMaps(key: string, build: () => SurfaceCanvasMaps): SurfaceCanvasMaps {
  let entry = surfaceCache.get(key);
  if (!entry) {
    entry = build();
    surfaceCache.set(key, entry);
  }
  return entry;
}

function getOrCreatePbrCanvases(key: string, build: () => PbrCanvasMaps): PbrCanvasMaps {
  let entry = pbrMapsCache.get(key);
  if (!entry) {
    entry = build();
    pbrMapsCache.set(key, entry);
  }
  return entry;
}

function finalizePbrSet(maps: PbrCanvasMaps, repeatX: number, repeatY: number): PbrTextureSet {
  return {
    map: finalizeTexture(maps.albedoC, repeatX, repeatY, true),
    roughnessMap: finalizeTexture(maps.roughC, repeatX, repeatY, false),
    bumpMap: finalizeTexture(maps.bumpC, repeatX, repeatY, false),
    normalMap: finalizeTexture(maps.normalC, repeatX, repeatY, false),
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  isColor = true,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Convert a grayscale height/bump canvas into a crisp tangent-space RGB normal map. */
function bumpToNormalCanvas(bumpCanvas: HTMLCanvasElement, strength = 2.4): HTMLCanvasElement {
  const w = bumpCanvas.width;
  const h = bumpCanvas.height;
  const srcCtx = bumpCanvas.getContext('2d')!;
  const src = srcCtx.getImageData(0, 0, w, h).data;
  const [outC, outCtx] = makeCanvas(w, h);
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const nz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, nz);

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  outCtx.putImageData(outImg, 0, 0);
  return outC;
}

/** Deterministic pseudo-random for crisp repeatable procedural grain. */
function hash2(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/** Clean satin-matte clinical terrazzo/linoleum with waxed traffic specular sheen and mineral flecks. */
export function createFloorTextures(tintHex = 0xdbece8, repeatX = 12, repeatY = 12): PbrTextureSet {
  const size = 512;
  const tile = size / 4;
  const normalizedTint = new THREE.Color(tintHex).getHex();

  const surface = getOrCreateSurfaceMaps('floor:surface', () => {
    const [roughC, rCtx] = makeCanvas(size, size);
    const [bumpC, bCtx] = makeCanvas(size, size);

    for (let gy = 0; gy < 4; gy++) {
      for (let gx = 0; gx < 4; gx++) {
        // Strong waxed specular vs scuffed matte roughness contrast (55..220)
        const isWaxedLane = (gx === 1 || gx === 2) || ((gx + gy) % 2 === 0);
        const rv = isWaxedLane
          ? Math.round(62 + hash2(gx + 3, gy) * 32)
          : Math.round(168 + hash2(gx, gy) * 52);
        rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
        rCtx.fillRect(gx * tile, gy * tile, tile, tile);

        bCtx.fillStyle = 'rgb(165,165,165)';
        bCtx.fillRect(gx * tile, gy * tile, tile, tile);
      }
    }

    // Glossy damp/wax streaks + darker rubber boot scuff arcs
    for (let i = 0; i < 28; i++) {
      const x1 = hash2(i, 1.3) * size;
      const y1 = hash2(2.7, i) * size;
      const len = 18 + hash2(i, 4.1) * 52;
      const ang = hash2(i, 9.2) * Math.PI * 2;
      const isWet = i % 3 === 0;

      rCtx.strokeStyle = isWet ? 'rgba(55,55,55,0.65)' : 'rgba(220,220,220,0.42)';
      rCtx.lineWidth = isWet ? 6 : 3;
      rCtx.beginPath();
      rCtx.moveTo(x1, y1);
      rCtx.lineTo(x1 + Math.cos(ang) * len, y1 + Math.sin(ang) * len);
      rCtx.stroke();
    }

    // Crisp dark matte tile grout lines
    rCtx.strokeStyle = 'rgb(240,240,240)';
    rCtx.lineWidth = 3;
    bCtx.strokeStyle = 'rgb(75,75,75)';
    bCtx.lineWidth = 3;

    for (let i = 0; i <= 4; i++) {
      const p = i * tile;
      for (const ctx of [rCtx, bCtx]) {
        ctx.beginPath();
        ctx.moveTo(p, 0);
        ctx.lineTo(p, size);
        ctx.moveTo(0, p);
        ctx.lineTo(size, p);
        ctx.stroke();
      }
    }

    return {
      roughC,
      bumpC,
      normalC: bumpToNormalCanvas(bumpC, 2.8),
    };
  });

  const albedoC = getOrCreateCanvas(`floor:albedo:${normalizedTint}`, () => {
    const [c, aCtx] = makeCanvas(size, size);

    // Deep gritty dark clinical terrazzo so flashlight & lights carve dramatic reflections
    const base = new THREE.Color(normalizedTint).lerp(new THREE.Color(0x3a4950), 0.58);
    const light = base.clone().multiplyScalar(1.06);
    const dark = base.clone().multiplyScalar(0.88);

    for (let gy = 0; gy < 4; gy++) {
      for (let gx = 0; gx < 4; gx++) {
        const alt = (gx + gy) % 2 === 0;
        const jitter = 0.92 + hash2(gx * 7, gy * 11) * 0.16;
        const col = (alt ? light : dark).clone().multiplyScalar(jitter);
        aCtx.fillStyle = `#${col.getHexString()}`;
        aCtx.fillRect(gx * tile, gy * tile, tile, tile);

        // Denser terrazzo mineral flecks
        for (let i = 0; i < 120; i++) {
          const sx = gx * tile + hash2(gx * 97 + i, gy * 13) * tile;
          const sy = gy * tile + hash2(gx * 31, gy * 83 + i) * tile;
          const alpha = 0.035 + hash2(i, gx + gy) * 0.065;
          aCtx.fillStyle = i % 3 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(20,32,38,${alpha})`;
          aCtx.fillRect(sx, sy, 2, 2);
        }
      }
    }

    // Glossy damp/wax streaks + darker rubber boot scuff arcs
    for (let i = 0; i < 28; i++) {
      const x1 = hash2(i, 1.3) * size;
      const y1 = hash2(2.7, i) * size;
      const len = 18 + hash2(i, 4.1) * 52;
      const ang = hash2(i, 9.2) * Math.PI * 2;
      const isWet = i % 3 === 0;
      aCtx.strokeStyle = isWet ? 'rgba(12,22,28,0.08)' : 'rgba(14,20,24,0.095)';
      aCtx.lineWidth = isWet ? 5 : 2.5;
      aCtx.beginPath();
      aCtx.moveTo(x1, y1);
      aCtx.lineTo(x1 + Math.cos(ang) * len, y1 + Math.sin(ang) * len);
      aCtx.stroke();
    }

    // Crisp dark matte tile grout lines
    aCtx.strokeStyle = 'rgba(8, 15, 19, 0.58)';
    aCtx.lineWidth = 3;
    for (let i = 0; i <= 4; i++) {
      const p = i * tile;
      aCtx.beginPath();
      aCtx.moveTo(p, 0);
      aCtx.lineTo(p, size);
      aCtx.moveTo(0, p);
      aCtx.lineTo(size, p);
      aCtx.stroke();
    }

    return c;
  });

  return finalizePbrSet({ albedoC, ...surface }, repeatX, repeatY);
}

/** Architectural clinic drywall with recessed chair rail, muted slate-sage wainscot, vertical panel seams, and grime. */
export function createWallTextures(repeatX = 4): PbrTextureSet {
  const maps = getOrCreatePbrCanvases('wall', () => {
    const size = 512;
    const [albedoC, aCtx] = makeCanvas(size, size);
    const [roughC, rCtx] = makeCanvas(size, size);
    const [bumpC, bCtx] = makeCanvas(size, size);

    // Readable moody clinical drywall with gentle ceiling/floor AO (no crushed black voids)
    const grad = aCtx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, '#506470');
    grad.addColorStop(0.12, '#7b919d');
    grad.addColorStop(0.56, '#879ea9');
    grad.addColorStop(0.585, '#3e515c');
    grad.addColorStop(0.615, '#556c78');
    grad.addColorStop(0.625, '#617a86');
    grad.addColorStop(0.88, '#4a5f6b');
    grad.addColorStop(0.93, '#2b3942');
    grad.addColorStop(1, '#202c34');
    aCtx.fillStyle = grad;
    aCtx.fillRect(0, 0, size, size);

    // Matte paint upper, satin vinyl wainscot lower
    rCtx.fillStyle = 'rgb(225,225,225)';
    rCtx.fillRect(0, 0, size, size * 0.6);
    rCtx.fillStyle = 'rgb(160,160,160)';
    rCtx.fillRect(0, size * 0.6, size, size * 0.33);
    rCtx.fillStyle = 'rgb(115,115,115)';
    rCtx.fillRect(0, size * 0.93, size, size * 0.07);

    // Stronger normal bevel contrast on chair rail & rubber cove base
    bCtx.fillStyle = 'rgb(128,128,128)';
    bCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = 'rgb(245,245,245)';
    bCtx.fillRect(0, size * 0.58, size, 17);
    bCtx.fillStyle = 'rgb(75,75,75)';
    bCtx.fillRect(0, size * 0.613, size, 4);
    bCtx.fillStyle = 'rgb(228,228,228)';
    bCtx.fillRect(0, size * 0.928, size, size * 0.072);

    // Faint vertical drywall panel joints every 128px
    for (let x = 0; x < size; x += 128) {
      aCtx.fillStyle = 'rgba(10,16,20,0.2)';
      aCtx.fillRect(x, 0, 2, size);
      bCtx.fillStyle = 'rgb(96,96,96)';
      bCtx.fillRect(x, 0, 2, size);
    }

    // Subtle ceiling leak stains & lower wainscot scuffs
    for (let i = 0; i < 24; i++) {
      const sx = hash2(i, 6.1) * size;
      const w = 4 + hash2(i, 8.4) * 14;
      const h = 30 + hash2(2.1, i) * 60;
      const stain = aCtx.createLinearGradient(0, 0, 0, h);
      stain.addColorStop(0, 'rgba(12,18,22,0.24)');
      stain.addColorStop(1, 'rgba(12,18,22,0)');
      aCtx.fillStyle = stain;
      aCtx.fillRect(sx, 0, w, h);

      const scX = hash2(i, 11.7) * size;
      const scY = size * 0.64 + hash2(3.5, i) * (size * 0.25);
      aCtx.strokeStyle = 'rgba(10,15,18,0.16)';
      aCtx.lineWidth = 2;
      aCtx.beginPath();
      aCtx.moveTo(scX, scY);
      aCtx.lineTo(scX + (hash2(i, 0.4) - 0.5) * 32, scY + hash2(0.9, i) * 10);
      aCtx.stroke();
    }

    for (let i = 0; i < 750; i++) {
      const x = hash2(i, 0.7) * size;
      const y = hash2(1.9, i) * size;
      const v = Math.round(118 + hash2(i, 3.3) * 28);
      bCtx.fillStyle = `rgb(${v},${v},${v})`;
      bCtx.fillRect(x, y, 2, 2);
      aCtx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.025)' : 'rgba(255,255,255,0.02)';
      aCtx.fillRect(x, y, 3, 3);
    }

    return {
      albedoC,
      roughC,
      bumpC,
      normalC: bumpToNormalCanvas(bumpC, 3.1),
    };
  });

  return finalizePbrSet(maps, repeatX, 1);
}

/** Warm architectural walnut/oak wood grain with vertical slat seams for reception desks & trim. */
export function createWoodTexture(repeatX = 2, repeatY = 1): PbrTextureSet {
  const maps = getOrCreatePbrCanvases('wood', () => {
    const size = 256;
    const [albedoC, aCtx] = makeCanvas(size, size);
    const [roughC, rCtx] = makeCanvas(size, size);
    const [bumpC, bCtx] = makeCanvas(size, size);

    aCtx.fillStyle = '#5c402c';
    aCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = 'rgb(155,155,155)';
    rCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = 'rgb(135,135,135)';
    bCtx.fillRect(0, 0, size, size);

    // Organic wood grain streaks
    for (let i = 0; i < 160; i++) {
      const y = hash2(i, 4.7) * size;
      const h = 1 + hash2(2.3, i) * 4;
      const dark = i % 2 === 0;
      aCtx.fillStyle = dark ? 'rgba(34, 20, 11, 0.22)' : 'rgba(138, 98, 66, 0.16)';
      aCtx.fillRect(0, y, size, h);
      rCtx.fillStyle = dark ? 'rgba(185,185,185,0.28)' : 'rgba(130,130,130,0.22)';
      rCtx.fillRect(0, y, size, h);
    }

    // Subtle modern architectural vertical slat grooves
    const slats = 8;
    const slatW = size / slats;
    aCtx.fillStyle = 'rgba(22, 13, 8, 0.42)';
    bCtx.fillStyle = 'rgb(55,55,55)';
    for (let i = 0; i < slats; i++) {
      const x = i * slatW;
      aCtx.fillRect(x, 0, 2, size);
      bCtx.fillRect(x, 0, 3, size);
    }

    return {
      albedoC,
      roughC,
      bumpC,
      normalC: bumpToNormalCanvas(bumpC, 2.2),
    };
  });

  return finalizePbrSet(maps, repeatX, repeatY);
}

/** Woven muted clinical upholstery fabric texture for modern waiting-room chairs. */
export function createFabricTexture(baseHex = '#2c4252', repeatX = 2, repeatY = 2): PbrTextureSet {
  const size = 128;
  const surface = getOrCreateSurfaceMaps('fabric:surface', () => {
    const [roughC, rCtx] = makeCanvas(size, size);
    const [bumpC, bCtx] = makeCanvas(size, size);

    rCtx.fillStyle = 'rgb(218,218,218)';
    rCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = 'rgb(128,128,128)';
    bCtx.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y += 4) {
      for (let x = 0; x < size; x += 4) {
        const alt = ((x + y) / 4) % 2 === 0;
        bCtx.fillStyle = alt ? 'rgb(155,155,155)' : 'rgb(102,102,102)';
        bCtx.fillRect(x, y, 2, 2);
      }
    }

    return {
      roughC,
      bumpC,
      normalC: bumpToNormalCanvas(bumpC, 1.8),
    };
  });

  const albedoC = getOrCreateCanvas(`fabric:albedo:${baseHex}`, () => {
    const [c, aCtx] = makeCanvas(size, size);
    aCtx.fillStyle = baseHex;
    aCtx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 4) {
      for (let x = 0; x < size; x += 4) {
        const alt = ((x + y) / 4) % 2 === 0;
        aCtx.fillStyle = alt ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
        aCtx.fillRect(x, y, 2, 2);
      }
    }
    return c;
  });

  return finalizePbrSet({ albedoC, ...surface }, repeatX, repeatY);
}

/** Acoustic drop-ceiling 2x4 tile grid. */
export function createCeilingTextures(repeatX = 16, repeatY = 10): PbrTextureSet {
  const maps = getOrCreatePbrCanvases('ceiling', () => {
    const size = 256;
    const [albedoC, aCtx] = makeCanvas(size, size);
    const [roughC, rCtx] = makeCanvas(size, size);
    const [bumpC, bCtx] = makeCanvas(size, size);

    aCtx.fillStyle = '#7c8f99';
    aCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = 'rgb(235,235,235)';
    rCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = 'rgb(140,140,140)';
    bCtx.fillRect(0, 0, size, size);

    for (let i = 0; i < 420; i++) {
      const x = hash2(i, 5.1) * size;
      const y = hash2(7.3, i) * size;
      aCtx.fillStyle = 'rgba(28,40,48,0.12)';
      aCtx.fillRect(x, y, 2, 2);
      bCtx.fillStyle = 'rgb(122,122,122)';
      bCtx.fillRect(x, y, 2, 2);
    }

    aCtx.strokeStyle = '#3b4c56';
    aCtx.lineWidth = 7;
    rCtx.strokeStyle = 'rgb(95,95,95)';
    rCtx.lineWidth = 6;
    bCtx.strokeStyle = 'rgb(230,230,230)';
    bCtx.lineWidth = 6;
    for (const ctx of [aCtx, rCtx, bCtx]) {
      ctx.strokeRect(0, 0, size, size / 2);
      ctx.strokeRect(0, size / 2, size, size / 2);
    }

    return {
      albedoC,
      roughC,
      bumpC,
      normalC: bumpToNormalCanvas(bumpC, 2.5),
    };
  });

  return finalizePbrSet(maps, repeatX, repeatY);
}

/** Gritty outdoor ambulance-bay asphalt with painted hazard striping. */
export function createAsphaltTextures(repeatX = 4, repeatY = 3): PbrTextureSet {
  const maps = getOrCreatePbrCanvases('asphalt', () => {
    const size = 256;
    const [albedoC, aCtx] = makeCanvas(size, size);
    const [roughC, rCtx] = makeCanvas(size, size);
    const [bumpC, bCtx] = makeCanvas(size, size);

    aCtx.fillStyle = '#1f262b';
    aCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = 'rgb(210,210,210)';
    rCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = 'rgb(128,128,128)';
    bCtx.fillRect(0, 0, size, size);

    for (let i = 0; i < 1200; i++) {
      const x = hash2(i, 1.7) * size;
      const y = hash2(5.3, i) * size;
      const v = Math.round(90 + hash2(i, 8.9) * 80);
      aCtx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.16)';
      aCtx.fillRect(x, y, 2, 2);
      bCtx.fillStyle = `rgb(${v},${v},${v})`;
      bCtx.fillRect(x, y, 2, 2);
    }

    return {
      albedoC,
      roughC,
      bumpC,
      normalC: bumpToNormalCanvas(bumpC, 3.0),
    };
  });

  return finalizePbrSet(maps, repeatX, repeatY);
}

/** Organic bumpy normal texture for 3D microbes & bosses. */
export function createOrganicNormalTexture(): THREE.CanvasTexture {
  const c = getOrCreateCanvas('organic:normal', () => {
    const size = 256;
    const [bumpC, ctx] = makeCanvas(size, size);
    ctx.fillStyle = 'rgb(128,128,128)';
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 160; i++) {
      const x = hash2(i, 2.1) * size;
      const y = hash2(8.4, i) * size;
      const r = 6 + hash2(i, 6.7) * 18;
      const grad = ctx.createRadialGradient(x, y, 1, x, y, r);
      const peak = i % 3 === 0 ? 235 : 40;
      grad.addColorStop(0, `rgba(${peak},${peak},${peak},0.75)`);
      grad.addColorStop(1, 'rgba(128,128,128,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    return bumpToNormalCanvas(bumpC, 3.2);
  });

  return finalizeTexture(c, 2, 2, false);
}

/** Organic bumpy bump+roughness texture for 3D microbes & bosses. */
export function createOrganicBumpTexture(): THREE.CanvasTexture {
  const c = getOrCreateCanvas('organic:bump', () => {
    const size = 256;
    const [bumpC, ctx] = makeCanvas(size, size);
    ctx.fillStyle = 'rgb(128,128,128)';
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 160; i++) {
      const x = hash2(i, 2.1) * size;
      const y = hash2(8.4, i) * size;
      const r = 6 + hash2(i, 6.7) * 18;
      const grad = ctx.createRadialGradient(x, y, 1, x, y, r);
      const peak = i % 3 === 0 ? 235 : 40;
      grad.addColorStop(0, `rgba(${peak},${peak},${peak},0.75)`);
      grad.addColorStop(1, 'rgba(128,128,128,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    return bumpC;
  });

  return finalizeTexture(c, 2, 2, false);
}

/** Crisp emissive signage texture (wall signs, EXIT sign, door price plaques). */
export function createSignTexture(
  title: string,
  subtitle = '',
  bg = '#0d2329',
  fg = '#7fffd4',
  accent = '#22d3ee',
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 160);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 160);

  ctx.strokeStyle = accent;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 144);

  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 42px system-ui, -apple-system, sans-serif';
  ctx.fillText(title, 256, subtitle ? 64 : 82, 468);

  if (subtitle) {
    ctx.fillStyle = accent;
    ctx.font = '700 26px system-ui, -apple-system, sans-serif';
    ctx.fillText(subtitle, 256, 118, 468);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Framed urgent-care medical wall posters & illuminated X-Ray radiograph lightbox. */
export function createPosterTexture(variant: 'hands' | 'pain' | 'copay' | 'xray'): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 340);

  if (variant === 'xray') {
    // Glowing blue-black chest X-ray film
    ctx.fillStyle = '#04121f';
    ctx.fillRect(0, 0, 256, 340);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, 244, 328);

    // Spine column
    ctx.fillStyle = 'rgba(186, 230, 253, 0.72)';
    for (let y = 55; y < 270; y += 20) {
      ctx.fillRect(118, y, 20, 14);
    }
    // Ribcage arcs
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.62)';
    ctx.lineWidth = 9;
    for (let i = 0; i < 6; i++) {
      const ry = 85 + i * 26;
      const rw = 58 + Math.sin((i / 5) * Math.PI) * 32;
      ctx.beginPath();
      ctx.arc(128, ry, rw, Math.PI * 0.12, Math.PI * 0.88);
      ctx.stroke();
    }
    // Glowing lung anomaly dot (Eugeneicks easter egg)
    const g = ctx.createRadialGradient(154, 150, 2, 154, 150, 24);
    g.addColorStop(0, 'rgba(127, 255, 212, 0.95)');
    g.addColorStop(1, 'rgba(127, 255, 212, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(154, 150, 24, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#7dd3fc';
    ctx.font = '700 13px monospace';
    ctx.fillText('PT: EUGENELAND // CHEST PA', 18, 315);
  } else if (variant === 'hands') {
    ctx.fillStyle = '#eef8f6';
    ctx.fillRect(0, 0, 256, 340);
    ctx.fillStyle = '#0f766e';
    ctx.fillRect(0, 0, 256, 68);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = '900 22px system-ui, sans-serif';
    ctx.fillText('WASH YOUR HANDS', 128, 42);

    // Soap droplet & bubbles graphic
    ctx.fillStyle = '#0ea5e9';
    ctx.beginPath();
    ctx.arc(128, 155, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7fffd4';
    for (const [bx, by, br] of [[92, 118, 12], [168, 122, 15], [162, 188, 10], [88, 182, 9]]) {
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#0f172a';
    ctx.font = '800 18px system-ui, sans-serif';
    ctx.fillText('20 SECONDS MINIMUM', 128, 248);
    ctx.fillStyle = '#475569';
    ctx.font = '700 14px system-ui, sans-serif';
    ctx.fillText('GERMS HATE THIS ONE TRICK', 128, 278);
    ctx.fillStyle = '#14b8a6';
    ctx.fillRect(28, 304, 200, 10);
  } else if (variant === 'pain') {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, 256, 340);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, 256, 62);
    ctx.fillStyle = '#fde047';
    ctx.textAlign = 'center';
    ctx.font = '900 21px system-ui, sans-serif';
    ctx.fillText('PAIN SCALE 1 - 10', 128, 39);

    const colors = ['#22c55e', '#84cc16', '#eab308', '#f97316', '#ef4444'];
    const labels = ['0  FINE', '2  MILD', '5  ROUGH', '8  YIKES', '10 CRYSTAL'];
    for (let i = 0; i < 5; i++) {
      const y = 88 + i * 44;
      ctx.fillStyle = colors[i];
      ctx.fillRect(22, y, 212, 32);
      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'left';
      ctx.font = '900 16px system-ui, sans-serif';
      ctx.fillText(labels[i], 36, y + 22);
    }
  } else {
    ctx.fillStyle = '#fffbeb';
    ctx.fillRect(0, 0, 256, 340);
    ctx.fillStyle = '#b45309';
    ctx.fillRect(0, 0, 256, 66);
    ctx.fillStyle = '#fef3c7';
    ctx.textAlign = 'center';
    ctx.font = '900 21px system-ui, sans-serif';
    ctx.fillText('CLINIC POLICY', 128, 41);

    ctx.fillStyle = '#1e293b';
    ctx.font = '900 26px system-ui, sans-serif';
    ctx.fillText('COPAYS DUE', 128, 134);
    ctx.fillText('AT CHECK-IN', 128, 168);
    ctx.fillStyle = '#b45309';
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.fillText('DOORS • CRATES • REFILLS', 128, 224);
    ctx.fillStyle = '#475569';
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillText('NO EXCEPTIONS — MGMT', 128, 286);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Soft radial glow sprite texture for volumetric particles, mist, and muzzle flashes. */
export function createSoftParticleTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.65)');
  grad.addColorStop(0.75, 'rgba(255,255,255,0.16)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Soft white-to-transparent gradient alpha texture for volumetric ceiling god-rays and breach light shafts. */
export function createLightShaftTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const vGrad = ctx.createLinearGradient(0, 0, 0, 256);
  vGrad.addColorStop(0, 'rgba(255,255,255,0.92)');
  vGrad.addColorStop(0.45, 'rgba(255,255,255,0.42)');
  vGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, 256, 256);

  ctx.globalCompositeOperation = 'destination-in';
  const hGrad = ctx.createLinearGradient(0, 0, 256, 0);
  hGrad.addColorStop(0, 'rgba(255,255,255,0)');
  hGrad.addColorStop(0.28, 'rgba(255,255,255,0.85)');
  hGrad.addColorStop(0.5, 'rgba(255,255,255,1)');
  hGrad.addColorStop(0.72, 'rgba(255,255,255,0.85)');
  hGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, 256, 256);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Irregular translucent emerald/lime bio-slime floor smear decal for breach windows. */
export function createBioSlimeDecalTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  for (let i = 0; i < 18; i++) {
    const cx = 48 + hash2(i, 3.1) * 160;
    const cy = 48 + hash2(7.3, i) * 160;
    const rad = 18 + hash2(i, 5.7) * 44;
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, rad);
    g.addColorStop(0, i % 3 === 0 ? 'rgba(132, 204, 22, 0.55)' : 'rgba(16, 185, 129, 0.5)');
    g.addColorStop(0.65, 'rgba(5, 150, 105, 0.22)');
    g.addColorStop(1, 'rgba(4, 120, 87, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Industrial worn yellow/charcoal hazard stripe floor decal with optional stencil label. */
export function createHazardStripeTexture(label = 'QUARANTINE ZONE'): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 128);
  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 0, 512, 128);

  ctx.fillStyle = '#eab308';
  for (let x = -128; x < 640; x += 56) {
    ctx.beginPath();
    ctx.moveTo(x, 128);
    ctx.lineTo(x + 28, 128);
    ctx.lineTo(x + 92, 0);
    ctx.lineTo(x + 64, 0);
    ctx.closePath();
    ctx.fill();
  }

  // Worn floor scuffing
  for (let i = 0; i < 65; i++) {
    ctx.fillStyle = `rgba(17,24,39,${0.25 + hash2(i, 4.9) * 0.35})`;
    ctx.fillRect(hash2(i, 1.1) * 500, hash2(2.4, i) * 120, 6 + hash2(i, 7.7) * 18, 2 + hash2(8.1, i) * 5);
  }

  if (label) {
    ctx.fillStyle = 'rgba(17, 24, 39, 0.92)';
    ctx.fillRect(108, 34, 296, 60);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 3;
    ctx.strokeRect(108, 34, 296, 60);
    ctx.fillStyle = '#facc15';
    ctx.textAlign = 'center';
    ctx.font = '900 28px system-ui, sans-serif';
    ctx.fillText(label, 256, 74);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Crimson medical biohazard waste bin faceplate texture. */
export function createBiohazardBinTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#991b1b';
  ctx.fillRect(0, 0, 256, 256);

  // Scuffing + top rim shade
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(0, 0, 256, 18);
  ctx.fillRect(0, 232, 256, 24);

  // Stylized black trefoil biohazard symbol
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 10;
  for (const [ox, oy] of [[128, 86], [102, 130], [154, 130]] as const) {
    ctx.beginPath();
    ctx.arc(ox, oy, 24, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#991b1b';
  ctx.beginPath();
  ctx.arc(128, 114, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(128, 114, 18, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#fef2f2';
  ctx.textAlign = 'center';
  ctx.font = '900 26px system-ui, sans-serif';
  ctx.fillText('BIOHAZARD', 128, 202);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Tactical dark OLED smartwatch texture with ECG heartbeat trace and LOCKDOWN indicator. */
export function createWatchFaceTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#050c12';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#0f2936';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, 240, 240);

  // Crimson LOCKDOWN dot + label
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.arc(38, 44, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fda4af';
  ctx.font = '900 20px monospace';
  ctx.fillText('LOCKDOWN', 58, 51);

  // Glowing emerald ECG waveform
  ctx.strokeStyle = '#2dd4bf';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(16, 134);
  ctx.lineTo(68, 134);
  ctx.lineTo(88, 82);
  ctx.lineTo(108, 184);
  ctx.lineTo(128, 114);
  ctx.lineTo(148, 134);
  ctx.lineTo(240, 134);
  ctx.stroke();

  ctx.fillStyle = '#7fffd4';
  ctx.font = '900 34px monospace';
  ctx.fillText('HR 118', 24, 218);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Brushed cream/steel circular PSI pressure gauge dial with green/amber/red arc and needle. */
export function createPressureGaugeTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.arc(128, 128, 122, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 10;
  ctx.stroke();

  // Green -> Amber -> Red arcs
  const arcs: Array<[number, number, string]> = [
    [Math.PI * 0.78, Math.PI * 1.35, '#16a34a'],
    [Math.PI * 1.35, Math.PI * 1.78, '#eab308'],
    [Math.PI * 1.78, Math.PI * 2.22, '#dc2626'],
  ];
  for (const [s, e, col] of arcs) {
    ctx.strokeStyle = col;
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.arc(128, 128, 88, s, e);
    ctx.stroke();
  }

  // Tick marks
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 4;
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.78 + (i / 10) * Math.PI * 1.44;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * 66, 128 + Math.sin(a) * 66);
    ctx.lineTo(128 + Math.cos(a) * 98, 128 + Math.sin(a) * 98);
    ctx.stroke();
  }

  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'center';
  ctx.font = '900 26px system-ui, sans-serif';
  ctx.fillText('85 PSI', 128, 206);

  // High-pressure needle
  const na = Math.PI * 1.92;
  ctx.strokeStyle = '#b91c1c';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(128, 128);
  ctx.lineTo(128 + Math.cos(na) * 84, 128 + Math.sin(na) * 84);
  ctx.stroke();
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(128, 128, 12, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Clinic lobby magazine cover texture with masthead, cover graphic, headline lines, and barcode. */
export function createMagazineTexture(title: string, accentHex: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 340);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 340);

  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 256, 62);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = '900 21px system-ui, sans-serif';
  ctx.fillText(title, 128, 40);

  // Geometric clinical graphic
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(24, 82, 208, 132);
  ctx.fillStyle = accentHex;
  ctx.beginPath();
  ctx.arc(128, 148, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 6;
  ctx.stroke();

  // Headline & text lines
  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'left';
  ctx.font = '900 18px system-ui, sans-serif';
  ctx.fillText('OUTBREAK RESPONSE', 24, 246);
  ctx.fillStyle = '#64748b';
  ctx.fillRect(24, 260, 170, 8);
  ctx.fillRect(24, 278, 140, 8);

  // Barcode
  ctx.fillStyle = '#0f172a';
  for (let x = 24; x < 92; x += 6) {
    ctx.fillRect(x, 298, x % 12 === 0 ? 3 : 2, 26);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Soft dark grounded contact shadow disc for enemies & props. */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(2, 8, 12, 0.72)');
  grad.addColorStop(0.55, 'rgba(2, 8, 12, 0.34)');
  grad.addColorStop(1, 'rgba(2, 8, 12, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/** Crisp tactical medical wraparound bottle label texture for the starter sprayer. */
export function createBottleLabelTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 256);
  ctx.fillStyle = '#0f2730';
  ctx.fillRect(0, 0, 512, 256);

  // Hazard stripe header
  ctx.fillStyle = '#eab308';
  ctx.fillRect(0, 0, 512, 34);
  ctx.fillStyle = '#090d10';
  for (let x = -40; x < 540; x += 42) {
    ctx.beginPath();
    ctx.moveTo(x, 0); ctx.lineTo(x + 20, 0); ctx.lineTo(x + 6, 34); ctx.lineTo(x - 14, 34);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = '#38bdf8';
  ctx.font = '900 32px system-ui, sans-serif';
  ctx.fillText('70% ISOPROPYL', 24, 92);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 20px system-ui, sans-serif';
  ctx.fillText('EUGENELAND BIO-PURGE', 24, 126);

  // Graduated mL tick marks
  ctx.strokeStyle = 'rgba(127, 255, 212, 0.72)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 6; i++) {
    const y = 62 + i * 32;
    ctx.beginPath();
    ctx.moveTo(410, y); ctx.lineTo(445, y);
    ctx.stroke();
  }

  // Barcode footer
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(24, 174, 240, 54);
  ctx.fillStyle = '#0f172a';
  for (let x = 34; x < 252; x += 9) {
    ctx.fillRect(x, 182, (x % 18 === 0 ? 4 : 2), 38);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Detailed dark-mode Urgent Care EHR monitor texture for Reception & Exam screens. */
export function createEhrScreenTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 320);
  ctx.fillStyle = '#07131a';
  ctx.fillRect(0, 0, 512, 320);

  ctx.fillStyle = '#991b1b';
  ctx.fillRect(0, 0, 512, 46);
  ctx.fillStyle = '#fef2f2';
  ctx.font = '900 20px system-ui, sans-serif';
  ctx.fillText('CODE RED // PATHOGEN OUTBREAK TRIAGE', 18, 30);

  // ECG heartbeat trace
  ctx.strokeStyle = '#2dd4bf';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(20, 120);
  ctx.lineTo(110, 120);
  ctx.lineTo(130, 74);
  ctx.lineTo(152, 162);
  ctx.lineTo(172, 120);
  ctx.lineTo(280, 120);
  ctx.lineTo(300, 82);
  ctx.lineTo(320, 152);
  ctx.lineTo(340, 120);
  ctx.lineTo(490, 120);
  ctx.stroke();

  ctx.fillStyle = '#0f2933';
  ctx.fillRect(20, 190, 472, 108);
  ctx.fillStyle = '#7fffd4';
  ctx.font = '800 18px monospace';
  ctx.fillText('RM 1-4: BIOHAZARD LOCKDOWN', 36, 224);
  ctx.fillStyle = '#fde047';
  ctx.fillText('MAIN BREAKER: SUPPLY CLOSET', 36, 254);
  ctx.fillStyle = '#fda4af';
  ctx.fillText('HOSTILES AT PERIMETER WINDOWS', 36, 284);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Wall-mounted Waiting Room Emergency Broadcast TV texture. */
export function createOutbreakTvTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 288);
  ctx.fillStyle = '#090d14';
  ctx.fillRect(0, 0, 512, 288);

  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 0, 512, 54);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = '900 24px system-ui, sans-serif';
  ctx.fillText('EMERGENCY QUARANTINE ALERT', 256, 36);

  ctx.fillStyle = '#facc15';
  ctx.font = '900 32px system-ui, sans-serif';
  ctx.fillText('EUGENELAND LOCKDOWN', 256, 126);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.fillText('BARRICADE WINDOWS • HOLD THE LOBBY', 256, 174);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(36, 224, 440, 34);
  ctx.fillStyle = '#042f2e';
  ctx.font = '900 17px system-ui, sans-serif';
  ctx.fillText('EARN COPAYS • UNLOCK WINGS • SANITIZE ALL', 256, 247);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Eerie layered dark-emerald bio-fog + broken frosted glass backing for barricaded windows. */
export function createQuarantineMistTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 148);
  grad.addColorStop(0, '#0f5132');
  grad.addColorStop(0.55, '#072a1c');
  grad.addColorStop(1, '#020907');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Dark broken-glass & exterior bar silhouettes
  ctx.strokeStyle = 'rgba(110, 231, 183, 0.28)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 64); ctx.lineTo(96, 110); ctx.lineTo(42, 256);
  ctx.moveTo(256, 40); ctx.lineTo(155, 132); ctx.lineTo(220, 256);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Stenciled dark military-medical containment crate texture for the Mystery Med-Crate. */
export function createCrateStencilTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 256);
  ctx.fillStyle = '#162633';
  ctx.fillRect(0, 0, 512, 256);

  // Recessed horizontal ribbing & corner hazard chevrons
  ctx.fillStyle = '#0d1821';
  for (const ry of [28, 198]) ctx.fillRect(0, ry, 512, 22);
  ctx.fillStyle = '#eab308';
  for (const cx of [14, 466]) {
    ctx.fillRect(cx, 18, 32, 8);
    ctx.fillRect(cx, 230, 32, 8);
  }
  // Steel rivet studs
  ctx.fillStyle = '#64748b';
  for (let x = 36; x < 480; x += 54) {
    ctx.beginPath();
    ctx.arc(x, 16, 4, 0, Math.PI * 2);
    ctx.arc(x, 240, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 3;
  ctx.strokeRect(56, 68, 400, 120);
  ctx.fillStyle = '#7dd3fc';
  ctx.textAlign = 'center';
  ctx.font = '900 22px system-ui, sans-serif';
  ctx.fillText('EUGENELAND BIO-ARMORY', 256, 114);
  ctx.fillStyle = '#fde047';
  ctx.font = '900 28px system-ui, sans-serif';
  ctx.fillText('MYSTERY MED-CRATE // $950', 256, 158);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Glowing cyan radiology display monitor texture for the X-Ray Suite gantry workstation. */
export function createXrayDisplayTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 320);
  ctx.fillStyle = '#04121b';
  ctx.fillRect(0, 0, 512, 320);

  ctx.fillStyle = '#0284c7';
  ctx.fillRect(0, 0, 512, 40);
  ctx.fillStyle = '#f0f9ff';
  ctx.font = '900 18px system-ui, sans-serif';
  ctx.fillText('RADIOLOGY SUITE // CODE BLUE SCAN', 16, 27);

  // Stylized cyan ribcage radiograph + glowing pathogen cluster highlights
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.72)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(154, 68); ctx.lineTo(154, 278);
  ctx.stroke();
  for (let i = 0; i < 6; i++) {
    const y = 92 + i * 28;
    const rx = 56 + Math.sin((i / 5) * Math.PI) * 30;
    ctx.beginPath();
    ctx.ellipse(154, y, rx, 11, 0, Math.PI, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(244, 63, 94, 0.78)';
  ctx.beginPath();
  ctx.arc(182, 138, 16, 0, Math.PI * 2);
  ctx.arc(124, 174, 12, 0, Math.PI * 2);
  ctx.fill();

  // Telemetry sidebar
  ctx.fillStyle = '#092230';
  ctx.fillRect(284, 62, 206, 232);
  ctx.fillStyle = '#7fffd4';
  ctx.font = '800 17px monospace';
  ctx.fillText('DOSE: 420 mSv', 300, 102);
  ctx.fillStyle = '#38bdf8';
  ctx.fillText('SPORE LOAD: CRITICAL', 300, 138);
  ctx.fillStyle = '#fde047';
  ctx.fillText('SWITCH #3: SOUTH WALL', 300, 174);
  ctx.fillStyle = '#fda4af';
  ctx.fillText('X-RAY TRAP: ONLINE', 300, 210);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Optical tactical flashlight lens cookie with crisp inner hotspot, Fresnel rings, and smooth outer falloff. */
export function createFlashlightCookieTexture(): THREE.CanvasTexture {
  const size = 512;
  const [c, ctx] = makeCanvas(size, size);
  const cx = size / 2;
  const cy = size / 2;

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);

  const outer = ctx.createRadialGradient(cx, cy, 10, cx, cy, size * 0.48);
  outer.addColorStop(0.0, 'rgba(255, 252, 245, 1.0)');
  outer.addColorStop(0.28, 'rgba(235, 245, 255, 0.92)');
  outer.addColorStop(0.55, 'rgba(175, 215, 255, 0.46)');
  outer.addColorStop(0.76, 'rgba(120, 175, 235, 0.24)');
  outer.addColorStop(0.84, 'rgba(195, 225, 255, 0.34)');
  outer.addColorStop(0.96, 'rgba(55, 95, 145, 0.05)');
  outer.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = outer;
  ctx.fillRect(0, 0, size, size);

  // Subtle concentric Fresnel lens rings
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
  ctx.lineWidth = 3;
  for (const r of [90, 142, 192]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Organic feathered alpha mask for reflective wet puddles on terrazzo and asphalt. */
export function createWetPuddleTexture(): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);

  const blobs = [
    [128, 128, 92],
    [92, 114, 58],
    [166, 134, 62],
    [134, 166, 54],
    [110, 92, 46],
  ];
  for (const [bx, by, br] of blobs) {
    const g = ctx.createRadialGradient(bx, by, br * 0.2, bx, by, br);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.62, 'rgba(215,215,215,0.55)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/** Waiting-room wall: warm cream paint, honey-oak chair rail, teal wainscot, dark cove base. One repeat = 3.2 m wide, floor to ceiling. */
export function createWaitingWallTextures(): PbrTextureSet {
  const maps = getOrCreatePbrCanvases('waitingWall', () => {
    const size = 512;
    const [albedoC, aCtx] = makeCanvas(size, size);
    const [roughC, rCtx] = makeCanvas(size, size);
    const [bumpC, bCtx] = makeCanvas(size, size);
    const railTop = Math.round(size * 0.615);
    const railH = 17;
    const dadoTop = railTop + railH;
    const baseTop = Math.round(size * 0.945);

    const paint = aCtx.createLinearGradient(0, 0, 0, railTop);
    paint.addColorStop(0, '#b79f7c');
    paint.addColorStop(0.1, '#dcc6a0');
    paint.addColorStop(0.55, '#ecd9b5');
    paint.addColorStop(1, '#dfc9a2');
    aCtx.fillStyle = paint;
    aCtx.fillRect(0, 0, size, railTop);
    const dado = aCtx.createLinearGradient(0, dadoTop, 0, baseTop);
    dado.addColorStop(0, '#1d6f6b');
    dado.addColorStop(0.2, '#2b8a83');
    dado.addColorStop(1, '#1c625f');
    aCtx.fillStyle = dado;
    aCtx.fillRect(0, dadoTop, size, baseTop - dadoTop);
    aCtx.fillStyle = '#3a2d27';
    aCtx.fillRect(0, baseTop, size, size - baseTop);

    rCtx.fillStyle = 'rgb(228,228,228)';
    rCtx.fillRect(0, 0, size, railTop);
    rCtx.fillStyle = 'rgb(120,120,120)';
    rCtx.fillRect(0, railTop, size, size - railTop);
    bCtx.fillStyle = 'rgb(128,128,128)';
    bCtx.fillRect(0, 0, size, size);

    // Honey-oak chair rail with long grain
    aCtx.fillStyle = '#b57a3e';
    aCtx.fillRect(0, railTop, size, railH);
    for (let i = 0; i < 26; i++) {
      aCtx.fillStyle = i % 2 ? 'rgba(84,46,16,0.22)' : 'rgba(255,214,150,0.16)';
      aCtx.fillRect(hash2(i, 2.2) * size, railTop + hash2(3.1, i) * railH, 60 + hash2(i, 5.5) * 160, 1);
    }
    aCtx.fillStyle = 'rgba(30,18,8,0.5)';
    aCtx.fillRect(0, dadoTop, size, 4);
    bCtx.fillStyle = 'rgb(236,236,236)';
    bCtx.fillRect(0, railTop, size, railH);
    bCtx.fillStyle = 'rgb(205,205,205)';
    bCtx.fillRect(0, baseTop, size, size - baseTop);

    // Tongue-and-groove boards on the wainscot (0.4 m apart), single drywall joint above
    for (let x = 0; x < size; x += 64) {
      aCtx.fillStyle = 'rgba(4,28,28,0.42)';
      aCtx.fillRect(x, dadoTop, 3, baseTop - dadoTop);
      aCtx.fillStyle = 'rgba(180,255,240,0.1)';
      aCtx.fillRect(x + 3, dadoTop + 4, 2, baseTop - dadoTop - 4);
      bCtx.fillStyle = 'rgb(82,82,82)';
      bCtx.fillRect(x, dadoTop, 3, baseTop - dadoTop);
    }
    aCtx.fillStyle = 'rgba(92,70,42,0.14)';
    aCtx.fillRect(size / 2, 0, 2, railTop);

    // Lived-in wear: a few soft leak stains, chair-back scuffs, chipped paint
    for (let i = 0; i < 9; i++) {
      const w = 10 + hash2(i, 8.4) * 26;
      const h = 24 + hash2(2.1, i) * 74;
      const x = hash2(i, 6.1) * (size - w);
      const stain = aCtx.createLinearGradient(0, 0, 0, h);
      stain.addColorStop(0, 'rgba(104,70,30,0.2)');
      stain.addColorStop(1, 'rgba(104,70,30,0)');
      aCtx.fillStyle = stain;
      aCtx.fillRect(x, 0, w, h);
    }
    for (let i = 0; i < 22; i++) {
      const x = hash2(i, 11.7) * size;
      const y = dadoTop + 14 + hash2(3.5, i) * (baseTop - dadoTop - 24);
      aCtx.strokeStyle = i % 3 ? 'rgba(6,30,30,0.2)' : 'rgba(210,240,228,0.16)';
      aCtx.lineWidth = 1.5;
      aCtx.beginPath();
      aCtx.moveTo(x, y);
      aCtx.lineTo(x + (hash2(i, 0.4) - 0.5) * 40, y + (hash2(0.9, i) - 0.5) * 8);
      aCtx.stroke();
    }
    for (let i = 0; i < 900; i++) {
      const x = hash2(i, 0.7) * size;
      const y = hash2(1.9, i) * railTop;
      const v = Math.round(121 + hash2(i, 3.3) * 14);
      bCtx.fillStyle = `rgb(${v},${v},${v})`;
      bCtx.fillRect(x, y, 2, 2);
    }

    return {
      albedoC,
      roughC,
      bumpC,
      normalC: bumpToNormalCanvas(bumpC, 2.4),
    };
  });

  return finalizePbrSet(maps, 1, 1);
}

/** Warm off-white acoustic tiles (0.61 x 1.22 m) with pale T-bars and the odd water stain. One repeat = 4.88 m square. */
export function createWaitingCeilingTexture(): THREE.CanvasTexture {
  const c = getOrCreateCanvas('waitingCeiling', () => {
    const size = 1024;
    const [out, ctx] = makeCanvas(size, size);
    const tw = size / 4;
    const th = size / 8;
    for (let gy = 0; gy < 8; gy++) {
      for (let gx = 0; gx < 4; gx++) {
        const j = 0.93 + hash2(gx * 5 + 1, gy * 3 + 2) * 0.09;
        ctx.fillStyle = `rgb(${Math.round(222 * j)},${Math.round(208 * j)},${Math.round(182 * j)})`;
        ctx.fillRect(gx * tw, gy * th, tw, th);
      }
    }
    for (let i = 0; i < 5200; i++) {
      ctx.fillStyle = i % 4 ? 'rgba(92,74,50,0.2)' : 'rgba(255,250,236,0.25)';
      ctx.fillRect(hash2(i, 5.1) * size, hash2(7.3, i) * size, 2, 2);
    }
    for (const [x, y, r] of [[330, 190, 62], [790, 700, 78], [120, 850, 44]]) {
      const g = ctx.createRadialGradient(x, y, r * 0.2, x, y, r);
      g.addColorStop(0, 'rgba(140,92,38,0.2)');
      g.addColorStop(0.82, 'rgba(130,82,32,0.34)');
      g.addColorStop(1, 'rgba(130,82,32,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let gx = 0; gx <= 4; gx++) {
      ctx.fillStyle = 'rgba(70,56,40,0.55)';
      ctx.fillRect(gx * tw - 5, 0, 10, size);
      ctx.fillStyle = '#cbbd9f';
      ctx.fillRect(gx * tw - 3, 0, 6, size);
    }
    for (let gy = 0; gy <= 8; gy++) {
      ctx.fillStyle = 'rgba(70,56,40,0.55)';
      ctx.fillRect(0, gy * th - 5, size, 10);
      ctx.fillStyle = '#cbbd9f';
      ctx.fillRect(0, gy * th - 3, size, 6);
    }
    return out;
  });
  return finalizeTexture(c, 1, 1, true);
}

/** Honey-oak laminate for the waiting-room doors. */
export function createOakTexture(): THREE.CanvasTexture {
  const c = getOrCreateCanvas('oak', () => {
    const size = 256;
    const [out, ctx] = makeCanvas(size, size);
    ctx.fillStyle = '#b9793c';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 190; i++) {
      const x = hash2(i, 1.1) * size;
      ctx.strokeStyle = i % 3 ? `rgba(92,48,14,${0.06 + hash2(i, 4.2) * 0.16})` : 'rgba(255,206,140,0.13)';
      ctx.lineWidth = 0.6 + hash2(2.4, i) * 1.8;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + (hash2(i, 7) - 0.5) * 16, size * 0.33, x + (hash2(i, 8) - 0.5) * 16, size * 0.66, x, size);
      ctx.stroke();
    }
    return out;
  });
  return finalizeTexture(c, 1, 1, true);
}

export type DoorViewKind = 'corridor' | 'stairs' | 'bay' | 'xray';

/** What you see through a door's wired-glass windows. The left half goes on the left leaf, the right half on the right. */
export function createDoorViewTexture(kind: DoorViewKind): THREE.CanvasTexture {
  const w = 512;
  const h = 320;
  const [c, ctx] = makeCanvas(w, h);
  const pal = {
    corridor: { far: '#e9c98c', wall: '#8a7a58', side: '#4d5f58', ceil: '#6f6650', floor: '#58645e', lamp: '#fff0c4' },
    stairs: { far: '#d99a5a', wall: '#7d5d43', side: '#4e4038', ceil: '#57463a', floor: '#59493c', lamp: '#ffd79a' },
    bay: { far: '#31425f', wall: '#27344a', side: '#1a2436', ceil: '#141c2b', floor: '#2c3547', lamp: '#ff8f6a' },
    xray: { far: '#79c4dc', wall: '#3f7288', side: '#2a4c5f', ceil: '#2c4a59', floor: '#35596a', lamp: '#d2f6ff' },
  }[kind];
  // One-point perspective: far wall in the middle, four planes running to it
  const [fx0, fy0, fx1, fy1] = [186, 96, 326, 214];
  const quad = (fill: string | CanvasGradient, pts: number[]): void => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    ctx.closePath();
    ctx.fill();
  };
  const ramp = (x0: number, y0: number, x1: number, y1: number, a: string, b: string): CanvasGradient => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, a);
    g.addColorStop(1, b);
    return g;
  };
  quad(ramp(0, 0, 0, fy0, pal.ceil, pal.wall), [0, 0, w, 0, fx1, fy0, fx0, fy0]);
  quad(ramp(0, h, 0, fy1, pal.floor, pal.far), [0, h, w, h, fx1, fy1, fx0, fy1]);
  quad(ramp(0, 0, fx0, 0, pal.side, pal.wall), [0, 0, fx0, fy0, fx0, fy1, 0, h]);
  quad(ramp(w, 0, fx1, 0, pal.side, pal.wall), [w, 0, fx1, fy0, fx1, fy1, w, h]);
  quad(pal.far, [fx0, fy0, fx1, fy0, fx1, fy1, fx0, fy1]);

  // Side doorways and ceiling lamps receding toward the far wall
  const at = (t: number): { l: number; r: number; top: number; bot: number } => ({
    l: fx0 * t, r: w - (w - fx1) * t, top: fy0 * t, bot: h - (h - fy1) * t,
  });
  for (const [a, b] of [[0.2, 0.46], [0.62, 0.78]]) {
    const p = at(a);
    const q = at(b);
    const drop = (e: { top: number; bot: number }): number => e.top + (e.bot - e.top) * 0.24;
    quad('rgba(12,16,20,0.62)', [p.l, drop(p), q.l, drop(q), q.l, q.bot, p.l, p.bot]);
    quad('rgba(12,16,20,0.62)', [p.r, drop(p), q.r, drop(q), q.r, q.bot, p.r, p.bot]);
  }
  if (kind === 'stairs') {
    for (let s = 0; s < 7; s++) {
      const y = h - 18 - s * 23;
      const inset = 74 + s * 17;
      quad(s % 2 ? '#a77b4f' : '#8d6641', [inset, y, w - inset, y, w - inset - 8, y - 14, inset + 8, y - 14]);
      quad('rgba(24,14,8,0.6)', [inset, y, w - inset, y, w - inset, y + 9, inset, y + 9]);
    }
  } else {
    for (const [a, b] of [[0.18, 0.4], [0.56, 0.7], [0.82, 0.9]]) {
      const [ya, yb] = [fy0 * a, fy0 * b];
      const [ha, hb] = [58 * (1 - a * 0.72), 58 * (1 - b * 0.72)];
      quad(pal.lamp, [w / 2 - ha, ya, w / 2 + ha, ya, w / 2 + hb, yb, w / 2 - hb, yb]);
    }
    const shine = ctx.createRadialGradient(w / 2, h - 34, 6, w / 2, h - 34, 150);
    shine.addColorStop(0, 'rgba(255,240,205,0.4)');
    shine.addColorStop(1, 'rgba(255,240,205,0)');
    ctx.fillStyle = shine;
    ctx.fillRect(0, fy1, w, h - fy1);
  }
  if (kind === 'bay') {
    for (const [x, col] of [[150, '255,64,64'], [356, '80,150,255']] as const) {
      const g = ctx.createRadialGradient(x, 150, 4, x, 150, 96);
      g.addColorStop(0, `rgba(${col},0.95)`);
      g.addColorStop(0.2, `rgba(${col},0.45)`);
      g.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
  }
  if (kind === 'corridor') {
    // An abandoned gurney, off-centre
    quad('#d8dcd2', [292, 236, 392, 246, 388, 262, 288, 250]);
    ctx.fillStyle = '#39454a';
    for (const x of [298, 336, 378]) ctx.fillRect(x, 256, 4, 32);
  }

  // Grimy wired glass: diamond mesh, smears, edge dirt, one soft diagonal glint per leaf
  ctx.strokeStyle = 'rgba(20,24,26,0.34)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = -h; x < w + h; x += 21) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x + h, h);
    ctx.moveTo(x, 0);
    ctx.lineTo(x - h, h);
  }
  ctx.stroke();
  for (const x0 of [0, w / 2]) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, 0, w / 2, h);
    ctx.clip();
    quad('rgba(255,255,255,0.13)', [x0 + 40, 0, x0 + 92, 0, x0 - 18, h, x0 - 70, h]);
    quad('rgba(255,255,255,0.08)', [x0 + 108, 0, x0 + 126, 0, x0 + 16, h, x0 - 2, h]);
    const dirt = ctx.createRadialGradient(x0 + w / 4, h / 2, 90, x0 + w / 4, h / 2, 215);
    dirt.addColorStop(0, 'rgba(18,14,8,0)');
    dirt.addColorStop(1, 'rgba(18,14,8,0.72)');
    ctx.fillStyle = dirt;
    ctx.fillRect(x0, 0, w / 2, h);
    ctx.restore();
  }
  return finalizeTexture(c, 1, 1, true);
}

/** Rainy street at dusk, seen through the gaps in a boarded window. */
export function createNightStreetTexture(): THREE.CanvasTexture {
  const w = 384;
  const h = 512;
  const [c, ctx] = makeCanvas(w, h);
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.7);
  sky.addColorStop(0, '#232c56');
  sky.addColorStop(0.5, '#6a4a78');
  sky.addColorStop(0.85, '#d9785a');
  sky.addColorStop(1, '#f2a65c');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  let x = -10;
  for (let i = 0; x < w; i++) {
    const bw = 44 + hash2(i, 3.7) * 52;
    const top = h * (0.22 + hash2(5.1, i) * 0.26);
    ctx.fillStyle = i % 2 ? '#1d1c34' : '#28233f';
    ctx.fillRect(x, top, bw, h * 0.7 - top);
    for (let wy = top + 12; wy < h * 0.64; wy += 20) {
      for (let wx = x + 8; wx < x + bw - 10; wx += 15) {
        if (hash2(wx, wy) < 0.4) continue;
        ctx.fillStyle = hash2(wy, wx) > 0.4 ? '#ffc873' : '#7f8fb8';
        ctx.fillRect(wx, wy, 7, 10);
      }
    }
    x += bw + 3;
  }
  const road = ctx.createLinearGradient(0, h * 0.7, 0, h);
  road.addColorStop(0, '#8a5b57');
  road.addColorStop(0.3, '#4a3f5c');
  road.addColorStop(1, '#262642');
  ctx.fillStyle = road;
  ctx.fillRect(0, h * 0.7, w, h * 0.3);
  // Street lamp, its halo and its long wet reflection
  ctx.fillStyle = '#14131f';
  ctx.fillRect(268, h * 0.26, 6, h * 0.48);
  ctx.fillRect(228, h * 0.26, 46, 5);
  const halo = ctx.createRadialGradient(232, h * 0.28, 4, 232, h * 0.28, 120);
  halo.addColorStop(0, 'rgba(255,238,190,1)');
  halo.addColorStop(0.12, 'rgba(255,205,120,0.75)');
  halo.addColorStop(1, 'rgba(255,170,80,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);
  const wet = ctx.createLinearGradient(0, h * 0.72, 0, h);
  wet.addColorStop(0, 'rgba(255,196,110,0.75)');
  wet.addColorStop(1, 'rgba(255,196,110,0)');
  ctx.fillStyle = wet;
  ctx.fillRect(214, h * 0.72, 36, h * 0.28);
  ctx.strokeStyle = 'rgba(220,228,255,0.2)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < 90; i++) {
    const rx = hash2(i, 1.7) * w;
    const ry = hash2(8.3, i) * h;
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx - 4, ry + 24);
  }
  ctx.stroke();
  return finalizeTexture(c, 1, 1, true);
}
