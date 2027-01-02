import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearProceduralCanvasCache,
  createAsphaltTextures,
  createCeilingTextures,
  createFabricTexture,
  createFloorTextures,
  createOakTexture,
  createWaitingWallTextures,
  createWallTextures,
  createWoodTexture,
} from '../../src/fps/textures';

function installCanvas2dMock() {
  let getImageDataCalls = 0;
  let canvasContextsCreated = 0;
  const origCreateElement = document.createElement.bind(document);

  const spy = vi.spyOn(document, 'createElement').mockImplementation(((tagName: string, options?: ElementCreationOptions) => {
    const el = origCreateElement(tagName, options);
    if (tagName.toLowerCase() === 'canvas') {
      const canvasEl = el as HTMLCanvasElement;
      const noopGrad = { addColorStop: () => {} };
      const ctxMock = {
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        font: '',
        textAlign: 'left',
        textBaseline: 'alphabetic',
        globalCompositeOperation: 'source-over',
        fillRect: () => {},
        clearRect: () => {},
        strokeRect: () => {},
        beginPath: () => {},
        closePath: () => {},
        moveTo: () => {},
        lineTo: () => {},
        bezierCurveTo: () => {},
        arc: () => {},
        ellipse: () => {},
        fill: () => {},
        stroke: () => {},
        save: () => {},
        restore: () => {},
        translate: () => {},
        scale: () => {},
        clip: () => {},
        fillText: () => {},
        createLinearGradient: () => noopGrad,
        createRadialGradient: () => noopGrad,
        createImageData: (w: number, h: number) => ({
          width: w,
          height: h,
          data: new Uint8ClampedArray(w * h * 4),
        }),
        getImageData: (sx: number, sy: number, sw: number, sh: number) => {
          getImageDataCalls++;
          return {
            width: sw - sx * 0,
            height: sh - sy * 0,
            data: new Uint8ClampedArray(sw * sh * 4),
          };
        },
        putImageData: () => {},
      };
      (canvasEl as any).getContext = () => {
        canvasContextsCreated++;
        return ctxMock;
      };
    }
    return el;
  }) as typeof document.createElement);

  return {
    getSobelCalls: () => getImageDataCalls,
    getContextCount: () => canvasContextsCreated,
    restore: () => spy.mockRestore(),
  };
}

describe('FPS procedural canvas memoization (textures.ts)', () => {
  let mock: ReturnType<typeof installCanvas2dMock>;

  beforeEach(() => {
    clearProceduralCanvasCache();
    mock = installCanvas2dMock();
  });

  afterEach(() => {
    mock.restore();
    clearProceduralCanvasCache();
  });

  it('memoizes floor roughness/normal canvases across repeat values and runs Sobel once', () => {
    const a = createFloorTextures(0xdbece8, 4, 4);
    const b = createFloorTextures(0xdbece8, 8, 6);

    // Distinct THREE.CanvasTexture instances with independent .repeat
    expect(a.map).not.toBe(b.map);
    expect(a.normalMap).not.toBe(b.normalMap);
    expect(a.roughnessMap).not.toBe(b.roughnessMap);
    expect(a.bumpMap).not.toBe(b.bumpMap);

    expect(a.normalMap.repeat.x).toBe(4);
    expect(a.normalMap.repeat.y).toBe(4);
    expect(b.normalMap.repeat.x).toBe(8);
    expect(b.normalMap.repeat.y).toBe(6);

    // Underlying cached HTMLCanvasElement images are shared
    expect(a.normalMap.image).toBe(b.normalMap.image);
    expect(a.roughnessMap.image).toBe(b.roughnessMap.image);
    expect(a.bumpMap.image).toBe(b.bumpMap.image);
    expect(a.map.image).toBe(b.map.image);

    // Sobel bumpToNormalCanvas ran ONCE, not twice
    expect(mock.getSobelCalls()).toBe(1);
  });

  it('shares tint-invariant floor surface & Sobel across all 8 rooms and dedupes matching tints', () => {
    const roomTints = [
      { tint: 0xffe2b8, rx: 9, ry: 5 },
      { tint: 0xcbe4df, rx: 9, ry: 5 },
      { tint: 0xc8c2df, rx: 6, ry: 2 },
      { tint: 0xbde2f0, rx: 3, ry: 5 },
      { tint: 0xc5e8d9, rx: 11, ry: 3 },
      { tint: 0xc5e8d9, rx: 3, ry: 8 },
      { tint: 0x9ab0bc, rx: 7, ry: 5 },
      { tint: 0xd9e8d8, rx: 3, ry: 5 },
    ];

    const sets = roomTints.map((r) => createFloorTextures(r.tint, r.rx, r.ry));

    // Only 1 Sobel pass across all 8 rooms
    expect(mock.getSobelCalls()).toBe(1);

    // All 8 rooms share the exact same normal & roughness canvases
    for (const s of sets) {
      expect(s.normalMap.image).toBe(sets[0].normalMap.image);
      expect(s.roughnessMap.image).toBe(sets[0].roughnessMap.image);
    }

    // examNorth (idx 4) and examEast (idx 5) share the 0xc5e8d9 albedo canvas while having independent repeats
    expect(sets[4].map.image).toBe(sets[5].map.image);
    expect(sets[4].map).not.toBe(sets[5].map);
    expect(sets[4].map.repeat.x).toBe(11);
    expect(sets[5].map.repeat.x).toBe(3);

    // Disposing one room's textures does not break another or subsequent calls
    sets[4].map.dispose();
    sets[4].normalMap.dispose();
    const afterDispose = createFloorTextures(0xc5e8d9, 2, 2);
    expect(afterDispose.map.image).toBe(sets[5].map.image);
    expect(mock.getSobelCalls()).toBe(1);
  });

  it('memoizes createOakTexture and invariant PBR canvas sets across multiple calls', () => {
    const oak1 = createOakTexture();
    const oak2 = createOakTexture();
    expect(oak1).not.toBe(oak2);
    expect(oak1.image).toBe(oak2.image);

    const wall1 = createWallTextures(2);
    const wall2 = createWallTextures(6);
    expect(wall1.normalMap).not.toBe(wall2.normalMap);
    expect(wall1.normalMap.repeat.x).toBe(2);
    expect(wall2.normalMap.repeat.x).toBe(6);
    expect(wall1.normalMap.image).toBe(wall2.normalMap.image);
    expect(wall1.map.image).toBe(wall2.map.image);

    const ceil1 = createCeilingTextures(16, 10);
    const ceil2 = createCeilingTextures(8, 5);
    expect(ceil1.normalMap.image).toBe(ceil2.normalMap.image);
    expect(ceil2.normalMap.repeat.x).toBe(8);

    const wood1 = createWoodTexture(3, 1);
    const wood2 = createWoodTexture(1, 2);
    expect(wood1.normalMap.image).toBe(wood2.normalMap.image);

    const asp1 = createAsphaltTextures(4, 3);
    const asp2 = createAsphaltTextures(2, 2);
    expect(asp1.normalMap.image).toBe(asp2.normalMap.image);

    const fab1 = createFabricTexture('#b4552c', 2, 2);
    const fab2 = createFabricTexture('#2c4252', 4, 4);
    expect(fab1.normalMap.image).toBe(fab2.normalMap.image);
    expect(fab1.roughnessMap.image).toBe(fab2.roughnessMap.image);
    expect(fab1.map.image).not.toBe(fab2.map.image);

    const wait1 = createWaitingWallTextures();
    const wait2 = createWaitingWallTextures();
    expect(wait1.normalMap).not.toBe(wait2.normalMap);
    expect(wait1.normalMap.image).toBe(wait2.normalMap.image);

    // 6 unique Sobel calls total: wall, ceiling, wood, asphalt, fabric, waitingWall
    expect(mock.getSobelCalls()).toBe(6);
  });

  it('clearProceduralCanvasCache resets cached canvases so subsequent calls rebuild', () => {
    const first = createFloorTextures(0xdbece8, 4, 4);
    expect(mock.getSobelCalls()).toBe(1);

    clearProceduralCanvasCache();
    const second = createFloorTextures(0xdbece8, 4, 4);
    expect(mock.getSobelCalls()).toBe(2);
    expect(first.normalMap.image).not.toBe(second.normalMap.image);
  });
});
