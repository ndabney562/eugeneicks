import { describe, expect, it } from 'vitest';
import { loadAudioCaptionsEnabled, saveAudioCaptionsEnabled } from '../../src/fps/accessibilityAudio';
import {
  loadHighContrastReticle,
  loadHudTextScale,
  saveHighContrastReticle,
  saveHudTextScale,
} from '../../src/fps/accessibilityHudScale';
import { loadReducedMotionEnabled, saveReducedMotionEnabled } from '../../src/fps/accessibilityMotion';
import { loadColorblindMode, saveColorblindMode } from '../../src/fps/accessibilityPalette';
import { loadReticleColorPreset, saveReticleColorPreset } from '../../src/fps/accessibilityReticleColor';
import {
  ACCESSIBILITY_DEFAULTS,
  isQuickMuteShortcut,
  resetAllAccessibilityPreferences,
} from '../../src/fps/accessibilityReset';

function makeMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
}

describe('FPS Wave 23 Accessibility Reset & Quick-Mute Shortcut', () => {
  it('resets all 6 accessibility preferences to defaults in storage', () => {
    const storage = makeMemoryStorage();
    saveColorblindMode('tritanopia', storage);
    saveAudioCaptionsEnabled(true, storage);
    saveReducedMotionEnabled(true, storage);
    saveHudTextScale('xlarge', storage);
    saveHighContrastReticle(true, storage);
    saveReticleColorPreset('crimson', storage);

    const res = resetAllAccessibilityPreferences(storage);
    expect(res).toEqual(ACCESSIBILITY_DEFAULTS);
    expect(loadColorblindMode(storage)).toBe('default');
    expect(loadAudioCaptionsEnabled(storage)).toBe(false);
    expect(loadReducedMotionEnabled(storage, true)).toBe(false);
    expect(loadHudTextScale(storage)).toBe('normal');
    expect(loadHighContrastReticle(storage)).toBe(false);
    expect(loadReticleColorPreset(storage)).toBe('mint');
  });

  it('matches Alt+M quick-mute shortcut and rejects other combos', () => {
    expect(isQuickMuteShortcut({ altKey: true, ctrlKey: false, metaKey: false, key: 'm' })).toBe(true);
    expect(isQuickMuteShortcut({ altKey: true, ctrlKey: false, metaKey: false, key: 'M' })).toBe(true);
    expect(isQuickMuteShortcut({ altKey: false, ctrlKey: false, metaKey: false, key: 'm' })).toBe(false);
    expect(isQuickMuteShortcut({ altKey: true, ctrlKey: true, metaKey: false, key: 'm' })).toBe(false);
    expect(isQuickMuteShortcut({ altKey: true, ctrlKey: false, metaKey: true, key: 'm' })).toBe(false);
    expect(isQuickMuteShortcut({ altKey: true, ctrlKey: false, metaKey: false, key: 'k' })).toBe(false);
  });
});
