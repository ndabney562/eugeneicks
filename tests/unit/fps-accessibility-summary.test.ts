import { describe, expect, it } from 'vitest';
import {
  countActiveAccessibilityFeatures,
  formatAccessibilitySummary,
} from '../../src/fps/accessibilitySummary';

describe('FPS Wave 24 Accessibility Settings Summary', () => {
  it('reports 0 active features and default labels when all settings are default', () => {
    const snap = {
      colorblindMode: 'default' as const,
      audioCaptions: false,
      reducedMotion: false,
      hudTextScale: 'normal' as const,
      highContrastReticle: false,
      reticleColor: 'mint' as const,
    };
    expect(countActiveAccessibilityFeatures(snap)).toBe(0);
    expect(formatAccessibilitySummary(snap)).toBe(
      'A11Y (0 active): CB Default · CC Off · RM Off · Scale 100% · HC Off · Reticle Mint',
    );
  });

  it('counts all 6 active overrides and formats customized labels', () => {
    const snap = {
      colorblindMode: 'protanopia' as const,
      audioCaptions: true,
      reducedMotion: true,
      hudTextScale: 'xlarge' as const,
      highContrastReticle: true,
      reticleColor: 'amber' as const,
    };
    expect(countActiveAccessibilityFeatures(snap)).toBe(6);
    expect(formatAccessibilitySummary(snap)).toBe(
      'A11Y (6 active): CB Protanopia · CC On · RM On · Scale 130% · HC On · Reticle Amber',
    );
  });

  it('counts partial overrides accurately', () => {
    const snap = {
      colorblindMode: 'default' as const,
      audioCaptions: true,
      reducedMotion: false,
      hudTextScale: 'large' as const,
      highContrastReticle: false,
      reticleColor: 'cyan' as const,
    };
    expect(countActiveAccessibilityFeatures(snap)).toBe(3);
    expect(formatAccessibilitySummary(snap)).toContain('A11Y (3 active)');
    expect(formatAccessibilitySummary(snap)).toContain('Scale 115%');
    expect(formatAccessibilitySummary(snap)).toContain('Reticle Cyan');
  });
});
