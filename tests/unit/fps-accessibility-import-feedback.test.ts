import { describe, expect, it } from 'vitest';
import {
  formatAccessibilityImportFeedback,
  importAccessibilityProfile,
} from '../../src/fps/accessibilityProfile';

describe('Wave 29: formatAccessibilityImportFeedback', () => {
  it('prompts when input is empty or whitespace', () => {
    const empty = formatAccessibilityImportFeedback('   ', null);
    expect(empty.ok).toBe(false);
    expect(empty.message).toMatch(/paste/i);
  });

  it('returns syntax error feedback for malformed JSON', () => {
    const res = importAccessibilityProfile('{not-valid-json');
    const fb = formatAccessibilityImportFeedback('{not-valid-json', res);
    expect(fb.ok).toBe(false);
    expect(fb.message).toMatch(/invalid json/i);
  });

  it('returns payload error feedback for non-object JSON', () => {
    const res = importAccessibilityProfile('[1,2,3]');
    const fb = formatAccessibilityImportFeedback('[1,2,3]', res);
    expect(fb.ok).toBe(false);
    expect(fb.message).toMatch(/invalid profile object/i);
  });

  it('returns success feedback for a valid accessibility profile JSON', () => {
    const raw = JSON.stringify({
      version: 1,
      colorblindMode: 'highContrast',
      audioCaptions: true,
      reducedMotion: true,
      hudTextScale: 'xl',
      highContrastReticle: true,
      reticleColor: 'amber',
    });
    const res = importAccessibilityProfile(raw);
    const fb = formatAccessibilityImportFeedback(raw, res);
    expect(fb.ok).toBe(true);
    expect(fb.message).toMatch(/imported/i);
  });
});
