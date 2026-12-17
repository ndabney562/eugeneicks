import * as THREE from 'three';

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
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

/** Clean satin-matte clinical terrazzo/linoleum with realistic mineral flecks and zero harsh glare. */
export function createFloorTextures(tintHex = 0xdbece8, repeatX = 12, repeatY = 12): PbrTextureSet {
  const size = 512;
  const [albedoC, aCtx] = makeCanvas(size, size);
  const [roughC, rCtx] = makeCanvas(size, size);
  const [bumpC, bCtx] = makeCanvas(size, size);

  // Desaturate & slightly deepen floor tint so it reads like real architectural clinic flooring
  const base = new THREE.Color(tintHex).lerp(new THREE.Color(0x9aa9ad), 0.38);
  const light = base.clone().multiplyScalar(1.03);
  const dark = base.clone().multiplyScalar(0.94);
  const tile = size / 4;

  for (let gy = 0; gy < 4; gy++) {
    for (let gx = 0; gx < 4; gx++) {
      const alt = (gx + gy) % 2 === 0;
      const col = alt ? light : dark;
      aCtx.fillStyle = `#${col.getHexString()}`;
      aCtx.fillRect(gx * tile, gy * tile, tile, tile);

      // Satin-matte roughness (182..212 / 255 => ~0.71..0.83) eliminates blown-out white specular blobs
      const rv = Math.round(182 + hash2(gx, gy) * 30);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(gx * tile, gy * tile, tile, tile);

      bCtx.fillStyle = 'rgb(165,165,165)';
      bCtx.fillRect(gx * tile, gy * tile, tile, tile);

      // Fine terrazzo mineral flecks
      for (let i = 0; i < 85; i++) {
        const sx = gx * tile + hash2(gx * 97 + i, gy * 13) * tile;
        const sy = gy * tile + hash2(gx * 31, gy * 83 + i) * tile;
        const alpha = 0.03 + hash2(i, gx + gy) * 0.05;
        aCtx.fillStyle = i % 3 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(25,38,44,${alpha})`;
        aCtx.fillRect(sx, sy, 2, 2);
      }
    }
  }

  // Subtle foot-traffic wear
  for (let i = 0; i < 20; i++) {
    const x1 = hash2(i, 1.3) * size;
    const y1 = hash2(2.7, i) * size;
    const len = 14 + hash2(i, 4.1) * 42;
    const ang = hash2(i, 9.2) * Math.PI * 2;
    aCtx.strokeStyle = 'rgba(18,28,32,0.04)';
    aCtx.lineWidth = 2;
    aCtx.beginPath();
    aCtx.moveTo(x1, y1);
    aCtx.lineTo(x1 + Math.cos(ang) * len, y1 + Math.sin(ang) * len);
    aCtx.stroke();

    rCtx.strokeStyle = 'rgba(225,225,225,0.28)';
    rCtx.lineWidth = 3;
    rCtx.beginPath();
    rCtx.moveTo(x1, y1);
    rCtx.lineTo(x1 + Math.cos(ang) * len, y1 + Math.sin(ang) * len);
    rCtx.stroke();
  }

  // Crisp subtle tile grout lines
  aCtx.strokeStyle = 'rgba(28, 42, 48, 0.24)';
  aCtx.lineWidth = 2;
  rCtx.strokeStyle = 'rgb(235,235,235)';
  rCtx.lineWidth = 3;
  bCtx.strokeStyle = 'rgb(85,85,85)';
  bCtx.lineWidth = 3;

  for (let i = 0; i <= 4; i++) {
    const p = i * tile;
    for (const ctx of [aCtx, rCtx, bCtx]) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }
  }

  return {
    map: finalizeTexture(albedoC, repeatX, repeatY, true),
    roughnessMap: finalizeTexture(roughC, repeatX, repeatY, false),
    bumpMap: finalizeTexture(bumpC, repeatX, repeatY, false),
    normalMap: finalizeTexture(bumpToNormalCanvas(bumpC, 2.8), repeatX, repeatY, false),
  };
}

/** Architectural clinic drywall with recessed chair rail, muted slate-sage wainscot, and rubber cove base. */
export function createWallTextures(repeatX = 4): PbrTextureSet {
  const size = 512;
  const [albedoC, aCtx] = makeCanvas(size, size);
  const [roughC, rCtx] = makeCanvas(size, size);
  const [bumpC, bCtx] = makeCanvas(size, size);

  const grad = aCtx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#9fb0b3');
  grad.addColorStop(0.57, '#b4c4c6');
  grad.addColorStop(0.585, '#3b5158');
  grad.addColorStop(0.615, '#526b72');
  grad.addColorStop(0.625, '#6d848a');
  grad.addColorStop(0.92, '#5e747a');
  grad.addColorStop(0.93, '#1f2b30');
  grad.addColorStop(1, '#162024');
  aCtx.fillStyle = grad;
  aCtx.fillRect(0, 0, size, size);

  // Matte paint upper, satin vinyl wainscot lower
  rCtx.fillStyle = 'rgb(225,225,225)';
  rCtx.fillRect(0, 0, size, size * 0.6);
  rCtx.fillStyle = 'rgb(165,165,165)';
  rCtx.fillRect(0, size * 0.6, size, size * 0.33);
  rCtx.fillStyle = 'rgb(125,125,125)';
  rCtx.fillRect(0, size * 0.93, size, size * 0.07);

  bCtx.fillStyle = 'rgb(128,128,128)';
  bCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = 'rgb(225,225,225)';
  bCtx.fillRect(0, size * 0.585, size, 15);
  bCtx.fillStyle = 'rgb(200,200,200)';
  bCtx.fillRect(0, size * 0.93, size, size * 0.07);

  for (let i = 0; i < 750; i++) {
    const x = hash2(i, 0.7) * size;
    const y = hash2(1.9, i) * size;
    const v = Math.round(118 + hash2(i, 3.3) * 28);
    bCtx.fillStyle = `rgb(${v},${v},${v})`;
    bCtx.fillRect(x, y, 2, 2);
    aCtx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.022)' : 'rgba(255,255,255,0.02)';
    aCtx.fillRect(x, y, 3, 3);
  }

  return {
    map: finalizeTexture(albedoC, repeatX, 1, true),
    roughnessMap: finalizeTexture(roughC, repeatX, 1, false),
    bumpMap: finalizeTexture(bumpC, repeatX, 1, false),
    normalMap: finalizeTexture(bumpToNormalCanvas(bumpC, 2.6), repeatX, 1, false),
  };
}

/** Warm architectural walnut/oak wood grain with vertical slat seams for reception desks & trim. */
export function createWoodTexture(repeatX = 2, repeatY = 1): PbrTextureSet {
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
    map: finalizeTexture(albedoC, repeatX, repeatY, true),
    roughnessMap: finalizeTexture(roughC, repeatX, repeatY, false),
    bumpMap: finalizeTexture(bumpC, repeatX, repeatY, false),
    normalMap: finalizeTexture(bumpToNormalCanvas(bumpC, 2.2), repeatX, repeatY, false),
  };
}

/** Woven muted clinical upholstery fabric texture for modern waiting-room chairs. */
export function createFabricTexture(baseHex = '#2c4252', repeatX = 2, repeatY = 2): PbrTextureSet {
  const size = 128;
  const [albedoC, aCtx] = makeCanvas(size, size);
  const [roughC, rCtx] = makeCanvas(size, size);
  const [bumpC, bCtx] = makeCanvas(size, size);

  aCtx.fillStyle = baseHex;
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(218,218,218)';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = 'rgb(128,128,128)';
  bCtx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 4) {
    for (let x = 0; x < size; x += 4) {
      const alt = ((x + y) / 4) % 2 === 0;
      aCtx.fillStyle = alt ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
      aCtx.fillRect(x, y, 2, 2);
      bCtx.fillStyle = alt ? 'rgb(155,155,155)' : 'rgb(102,102,102)';
      bCtx.fillRect(x, y, 2, 2);
    }
  }

  return {
    map: finalizeTexture(albedoC, repeatX, repeatY, true),
    roughnessMap: finalizeTexture(roughC, repeatX, repeatY, false),
    bumpMap: finalizeTexture(bumpC, repeatX, repeatY, false),
    normalMap: finalizeTexture(bumpToNormalCanvas(bumpC, 1.8), repeatX, repeatY, false),
  };
}

/** Acoustic drop-ceiling 2x4 tile grid. */
export function createCeilingTextures(repeatX = 16, repeatY = 10): PbrTextureSet {
  const size = 256;
  const [albedoC, aCtx] = makeCanvas(size, size);
  const [roughC, rCtx] = makeCanvas(size, size);
  const [bumpC, bCtx] = makeCanvas(size, size);

  aCtx.fillStyle = '#aebbb9';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(235,235,235)';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = 'rgb(140,140,140)';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 420; i++) {
    const x = hash2(i, 5.1) * size;
    const y = hash2(7.3, i) * size;
    aCtx.fillStyle = 'rgba(40,52,55,0.22)';
    aCtx.fillRect(x, y, 2, 2);
    bCtx.fillStyle = 'rgb(70,70,70)';
    bCtx.fillRect(x, y, 2, 2);
  }

  aCtx.strokeStyle = '#68797c';
  aCtx.lineWidth = 6;
  rCtx.strokeStyle = 'rgb(95,95,95)';
  rCtx.lineWidth = 6;
  bCtx.strokeStyle = 'rgb(230,230,230)';
  bCtx.lineWidth = 6;
  for (const ctx of [aCtx, rCtx, bCtx]) {
    ctx.strokeRect(0, 0, size, size / 2);
    ctx.strokeRect(0, size / 2, size, size / 2);
  }

  return {
    map: finalizeTexture(albedoC, repeatX, repeatY, true),
    roughnessMap: finalizeTexture(roughC, repeatX, repeatY, false),
    bumpMap: finalizeTexture(bumpC, repeatX, repeatY, false),
    normalMap: finalizeTexture(bumpToNormalCanvas(bumpC, 2.5), repeatX, repeatY, false),
  };
}

/** Gritty outdoor ambulance-bay asphalt with painted hazard striping. */
export function createAsphaltTextures(repeatX = 4, repeatY = 3): PbrTextureSet {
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
    map: finalizeTexture(albedoC, repeatX, repeatY, true),
    roughnessMap: finalizeTexture(roughC, repeatX, repeatY, false),
    bumpMap: finalizeTexture(bumpC, repeatX, repeatY, false),
    normalMap: finalizeTexture(bumpToNormalCanvas(bumpC, 3.0), repeatX, repeatY, false),
  };
}

/** Organic bumpy normal texture for 3D microbes & bosses. */
export function createOrganicNormalTexture(): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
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

  return finalizeTexture(bumpToNormalCanvas(c, 3.2), 2, 2, false);
}

/** Organic bumpy bump+roughness texture for 3D microbes & bosses. */
export function createOrganicBumpTexture(): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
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
