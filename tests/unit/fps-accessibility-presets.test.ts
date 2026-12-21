import { describe, expect, it } from 'vitest';
import { loadAudioCaptionsEnabled } from '../../src/fps/accessibilityAudio';
import { loadHighContrastReticle, loadHudTextScale } from '../../src/fps/accessibilityHudScale';
import { loadReducedMotionEnabled } from '../../src/fps/accessibilityMotion';
import { loadColorblindMode } from '../../src/fps/accessibilityPalette';
import {
  ACCESSIBILITY_PRESETS,
  applyAccessibilityPreset,
  getAccessibilityPresetLabel,
} from '../../src/fps/accessibilityPresets';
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

describe('FPS Wave 26 Accessibility Quick-Presets', () => {
  it('applies Low-Vision preset and persists all 6 settings', () => {
    const storage = makeMemoryStorage();
    const res = applyAccessibilityPreset('lowVision', storage);
    expect(res).toEqual(ACCESSIBILITY_PRESETS.lowVision.settings);
    expect(loadColorblindMode(storage)).toBe('highContrast');
    expect(loadHudTextScale(storage)).toBe('xlarge');
    expect(loadHighContrastReticle(storage)).toBe(true);
    expect(loadReticleColorPreset(storage)).toBe('amber');
    expect(loadAudioCaptionsEnabled(storage)).toBe(true);
    expect(getAccessibilityPresetLabel('lowVision')).toBe('Low-Vision');
  });

  it('applies Motion-Safe preset cleanly', () => {
    const storage = makeMemoryStorage();
    const res = applyAccessibilityPreset('motionSafe', storage);
    expect(res.reducedMotion).toBe(true);
    expect(loadReducedMotionEnabled(storage, false)).toBe(true);
    expect(loadHudTextScale(storage)).toBe('normal');
  });

  it('applies Silent/Captioned preset cleanly', () => {
    const storage = makeMemoryStorage();
    const res = applyAccessibilityPreset('silentCaptioned', storage);
    expect(res.audioCaptions).toBe(true);
    expect(res.hudTextScale).toBe('large');
    expect(res.reticleColor).toBe('cyan');
    expect(loadAudioCaptionsEnabled(storage)).toBe(true);
    expect(loadReticleColorPreset(storage)).toBe('cyan');
  });
});
