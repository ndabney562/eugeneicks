import { describe, expect, it } from 'vitest';
import { loadAudioCaptionsEnabled } from '../../src/fps/accessibilityAudio';
import { loadHighContrastReticle, loadHudTextScale } from '../../src/fps/accessibilityHudScale';
import { loadReducedMotionEnabled } from '../../src/fps/accessibilityMotion';
import { loadColorblindMode } from '../../src/fps/accessibilityPalette';
import {
  exportAccessibilityProfile,
  importAccessibilityProfile,
} from '../../src/fps/accessibilityProfile';
import { loadReticleColorPreset } from '../../src/fps/accessibilityReticleColor';

function makeMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
}

describe('FPS Wave 25 Accessibility Profile Export / Import', () => {
  it('round-trips a customized profile and persists all 6 settings to storage', () => {
    const storage = makeMemoryStorage();
    const input = {
      colorblindMode: 'deuteranopia' as const,
      audioCaptions: true,
      reducedMotion: true,
      hudTextScale: 'large' as const,
      highContrastReticle: true,
      reticleColor: 'cyan' as const,
    };
    const json = exportAccessibilityProfile(input);
    expect(JSON.parse(json).version).toBe(1);

    const res = importAccessibilityProfile(json, storage);
    expect(res.ok).toBe(true);
    expect(res.profile).toEqual(input);
    expect(loadColorblindMode(storage)).toBe('deuteranopia');
    expect(loadAudioCaptionsEnabled(storage)).toBe(true);
    expect(loadReducedMotionEnabled(storage, false)).toBe(true);
    expect(loadHudTextScale(storage)).toBe('large');
    expect(loadHighContrastReticle(storage)).toBe(true);
    expect(loadReticleColorPreset(storage)).toBe('cyan');
  });

  it('rejects malformed JSON and non-object payloads cleanly', () => {
    expect(importAccessibilityProfile('{not json')).toEqual({ ok: false, error: 'invalid_json' });
    expect(importAccessibilityProfile('[]')).toEqual({ ok: false, error: 'invalid_payload' });
    expect(importAccessibilityProfile('42')).toEqual({ ok: false, error: 'invalid_payload' });
  });

  it('sanitizes invalid enum values back to safe defaults', () => {
    const res = importAccessibilityProfile(
      JSON.stringify({
        colorblindMode: 'ultraviolet',
        audioCaptions: 'yes',
        reducedMotion: true,
        hudTextScale: 'giant',
        highContrastReticle: false,
        reticleColor: 'rainbow',
      }),
    );
    expect(res.ok).toBe(true);
    expect(res.profile).toEqual({
      colorblindMode: 'default',
      audioCaptions: false,
      reducedMotion: true,
      hudTextScale: 'normal',
      highContrastReticle: false,
      reticleColor: 'mint',
    });
  });
});
