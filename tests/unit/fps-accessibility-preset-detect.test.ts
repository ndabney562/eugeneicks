import { describe, expect, it } from 'vitest';
import {
  ACCESSIBILITY_PRESETS,
  detectActiveAccessibilityPreset,
} from '../../src/fps/accessibilityPresets';

describe('Wave 28 FPS Accessibility Preset Detection', () => {
  it('detects each exact curated preset snapshot', () => {
    expect(detectActiveAccessibilityPreset(ACCESSIBILITY_PRESETS.lowVision.settings)).toBe('lowVision');
    expect(detectActiveAccessibilityPreset(ACCESSIBILITY_PRESETS.motionSafe.settings)).toBe('motionSafe');
    expect(detectActiveAccessibilityPreset(ACCESSIBILITY_PRESETS.silentCaptioned.settings)).toBe('silentCaptioned');
  });

  it('returns null when any single field diverges from curated presets', () => {
    expect(
      detectActiveAccessibilityPreset({
        ...ACCESSIBILITY_PRESETS.lowVision.settings,
        audioCaptions: false,
      }),
    ).toBeNull();
    expect(
      detectActiveAccessibilityPreset({
        colorblindMode: 'default',
        audioCaptions: false,
        reducedMotion: false,
        hudTextScale: 'normal',
        highContrastReticle: false,
        reticleColor: 'mint',
      }),
    ).toBeNull();
  });
});
