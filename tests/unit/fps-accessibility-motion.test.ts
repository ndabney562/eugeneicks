import { describe, expect, it } from 'vitest';
import {
  REDUCED_MOTION_FLASH_MULT,
  REDUCED_MOTION_FOV_MULT,
  REDUCED_MOTION_SHAKE_MULT,
  loadReducedMotionEnabled,
  saveReducedMotionEnabled,
  scaleCameraShake,
  scaleFlashOpacity,
  scaleFovPunch,
} from '../../src/fps/accessibilityMotion';

function makeStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    removeItem: (k: string) => {
      map.delete(k);
    },
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
  };
}

describe('FPS Wave 20 reduced motion accessibility', () => {
  it('persists toggle state and falls back to OS prefers-reduced-motion when unset', () => {
    const store = makeStorage();
    expect(loadReducedMotionEnabled(store, false)).toBe(false);
    expect(loadReducedMotionEnabled(store, true)).toBe(true);

    saveReducedMotionEnabled(true, store);
    expect(loadReducedMotionEnabled(store, false)).toBe(true);

    saveReducedMotionEnabled(false, store);
    expect(loadReducedMotionEnabled(store, true)).toBe(false);
  });

  it('scales camera shake, FOV punch, and flash opacity deterministically', () => {
    expect(scaleCameraShake(0.4, false)).toBeCloseTo(0.4);
    expect(scaleCameraShake(0.4, true)).toBeCloseTo(0.4 * REDUCED_MOTION_SHAKE_MULT);
    expect(scaleCameraShake(-0.5, true)).toBe(0);

    expect(scaleFovPunch(4.0, false)).toBeCloseTo(4.0);
    expect(scaleFovPunch(4.0, true)).toBeCloseTo(4.0 * REDUCED_MOTION_FOV_MULT);

    expect(scaleFlashOpacity(0.8, false)).toBeCloseTo(0.8);
    expect(scaleFlashOpacity(0.8, true)).toBeCloseTo(0.8 * REDUCED_MOTION_FLASH_MULT);
    expect(scaleFlashOpacity(1.5, true)).toBeCloseTo(REDUCED_MOTION_FLASH_MULT);
  });

  it('wires [RM] toggle into hud.ts and motion scaling into FpsGame.ts', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const hud = fs.readFileSync(path.resolve(process.cwd(), 'src/fps/hud.ts'), 'utf8');
    const fpsGame = fs.readFileSync(path.resolve(process.cwd(), 'src/fps/FpsGame.ts'), 'utf8');
    expect(hud).toContain('id="hud-rm-btn"');
    expect(hud).toContain('isReducedMotion()');
    expect(fpsGame).toContain('scaleFovPunch(');
    expect(fpsGame).toContain('scaleCameraShake(');
  });
});
