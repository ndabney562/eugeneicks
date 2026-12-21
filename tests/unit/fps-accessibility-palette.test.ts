import { describe, expect, it } from 'vitest';
import {
  COLORBLIND_MODES,
  getHudPalette,
  loadColorblindMode,
  nextColorblindMode,
  saveColorblindMode,
} from '../../src/fps/accessibilityPalette';

describe('fps accessibilityPalette (Wave 18)', () => {
  it('cycles through all 5 colorblind modes and wraps cleanly', () => {
    let mode = COLORBLIND_MODES[0];
    const visited = [mode];
    for (let i = 0; i < COLORBLIND_MODES.length; i++) {
      mode = nextColorblindMode(mode);
      visited.push(mode);
    }
    expect(visited.slice(0, COLORBLIND_MODES.length)).toEqual([...COLORBLIND_MODES]);
    expect(visited[COLORBLIND_MODES.length]).toBe('default');
  });

  it('uses distinct sweetSpot and spilled colors in every palette', () => {
    for (const m of COLORBLIND_MODES) {
      const p = getHudPalette(m);
      expect(p.sweetSpot).not.toBe(p.spilled);
      expect(p.reticle).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('persists and restores valid modes and ignores invalid storage values', () => {
    const store = new Map<string, string>();
    const mockStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };
    expect(loadColorblindMode(mockStorage)).toBe('default');
    saveColorblindMode('deuteranopia', mockStorage);
    expect(loadColorblindMode(mockStorage)).toBe('deuteranopia');
    store.set('eugeneicks.fps.colorblindMode', 'invalid-mode');
    expect(loadColorblindMode(mockStorage)).toBe('default');
  });
});
