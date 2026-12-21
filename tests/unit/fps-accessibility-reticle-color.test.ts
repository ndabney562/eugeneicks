import { describe, expect, it } from 'vitest';
import {
  getReticleColorHex,
  getReticleColorLabel,
  loadReticleColorPreset,
  nextReticleColorPreset,
  saveReticleColorPreset,
} from '../../src/fps/accessibilityReticleColor';

function makeMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
}

describe('FPS Wave 22 Crosshair Color Presets', () => {
  it('defaults to mint when unset', () => {
    const storage = makeMemoryStorage();
    expect(loadReticleColorPreset(storage)).toBe('mint');
    expect(getReticleColorHex('mint')).toBe('#7fffd4');
    expect(getReticleColorLabel('mint')).toBe('RET');
  });

  it('cycles through mint -> amber -> crimson -> cyan -> white -> mint', () => {
    expect(nextReticleColorPreset('mint')).toBe('amber');
    expect(nextReticleColorPreset('amber')).toBe('crimson');
    expect(nextReticleColorPreset('crimson')).toBe('cyan');
    expect(nextReticleColorPreset('cyan')).toBe('white');
    expect(nextReticleColorPreset('white')).toBe('mint');
  });

  it('persists valid preset and falls back to mint on invalid stored value', () => {
    const storage = makeMemoryStorage();
    saveReticleColorPreset('cyan', storage);
    expect(loadReticleColorPreset(storage)).toBe('cyan');
    expect(getReticleColorHex('cyan')).toBe('#22d3ee');
    expect(getReticleColorLabel('cyan')).toBe('RET:C');

    storage.setItem('eugeneicks.fps.reticleColor', 'neon-plaid');
    expect(loadReticleColorPreset(storage)).toBe('mint');
  });

  it('handles throwing storage cleanly', () => {
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(() => saveReticleColorPreset('amber', broken)).not.toThrow();
    expect(loadReticleColorPreset(broken)).toBe('mint');
  });
});
