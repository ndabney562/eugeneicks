import { describe, expect, it } from 'vitest';
import {
  getHudTextScaleFactor,
  getHudTextScaleLabel,
  loadHighContrastReticle,
  loadHudTextScale,
  nextHudTextScale,
  saveHighContrastReticle,
  saveHudTextScale,
} from '../../src/fps/accessibilityHudScale';

function makeMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
}

describe('FPS Wave 21 HUD Text Scale & High-Contrast Reticle', () => {
  it('defaults to normal text scale and off high-contrast reticle when unset', () => {
    const storage = makeMemoryStorage();
    expect(loadHudTextScale(storage)).toBe('normal');
    expect(loadHighContrastReticle(storage)).toBe(false);
    expect(getHudTextScaleFactor('normal')).toBe(1);
    expect(getHudTextScaleLabel('normal')).toBe('AA');
  });

  it('cycles HUD text scale through normal -> large -> xlarge -> normal', () => {
    expect(nextHudTextScale('normal')).toBe('large');
    expect(nextHudTextScale('large')).toBe('xlarge');
    expect(nextHudTextScale('xlarge')).toBe('normal');
    expect(getHudTextScaleFactor('large')).toBeCloseTo(1.15, 4);
    expect(getHudTextScaleFactor('xlarge')).toBeCloseTo(1.3, 4);
    expect(getHudTextScaleLabel('large')).toBe('AA+');
    expect(getHudTextScaleLabel('xlarge')).toBe('AA++');
  });

  it('persists valid HUD text scale and falls back to normal on invalid values', () => {
    const storage = makeMemoryStorage();
    saveHudTextScale('xlarge', storage);
    expect(loadHudTextScale(storage)).toBe('xlarge');

    storage.setItem('eugeneicks.fps.hudTextScale', 'bogus');
    expect(loadHudTextScale(storage)).toBe('normal');
  });

  it('persists high-contrast reticle toggle cleanly', () => {
    const storage = makeMemoryStorage();
    saveHighContrastReticle(true, storage);
    expect(loadHighContrastReticle(storage)).toBe(true);
    saveHighContrastReticle(false, storage);
    expect(loadHighContrastReticle(storage)).toBe(false);
  });

  it('handles throwing storage gracefully', () => {
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(() => saveHudTextScale('large', broken)).not.toThrow();
    expect(loadHudTextScale(broken)).toBe('normal');
    expect(() => saveHighContrastReticle(true, broken)).not.toThrow();
    expect(loadHighContrastReticle(broken)).toBe(false);
  });
});
