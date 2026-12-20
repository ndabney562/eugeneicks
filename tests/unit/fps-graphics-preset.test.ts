import { describe, expect, it } from 'vitest';
import { computeDynamicChroma, getGraphicsPreset } from '../../src/fps/graphicsPresets';

describe('Wave 14 AAA Graphics Presets & Filmic Chroma', () => {
  it('scales shadow resolution, bloom, rain, fog, and IBL from Mobile to Ultra', () => {
    const mobile = getGraphicsPreset(false);
    const ultra = getGraphicsPreset(true);
    expect(ultra.shadowMapSize).toBeGreaterThan(mobile.shadowMapSize);
    expect(ultra.rainDrops).toBeGreaterThan(mobile.rainDrops);
    expect(ultra.fogWisps).toBeGreaterThan(mobile.fogWisps);
    expect(ultra.bloomStrength).toBeGreaterThan(mobile.bloomStrength);
    expect(ultra.envIntensity).toBeGreaterThan(mobile.envIntensity);
  });

  it('ramps radial chromatic aberration on damage, Last Stand, and slide within [0, 0.012]', () => {
    const base = 0.0014;
    expect(computeDynamicChroma(base, 0, false, false)).toBeCloseTo(base, 6);
    expect(computeDynamicChroma(base, 0.8, false, false)).toBeGreaterThan(base);
    expect(computeDynamicChroma(base, 0, true, false)).toBeGreaterThan(base);
    expect(computeDynamicChroma(base, 0, false, true)).toBeGreaterThan(base);
    expect(computeDynamicChroma(base, 5.0, true, true)).toBe(0.012);
  });

  it('keeps exposure, IBL, and bloom calibrated to avoid crushed blacks and wall-buy box bloom', () => {
    for (const ultra of [false, true]) {
      const p = getGraphicsPreset(ultra);
      expect(p.exposure).toBeGreaterThanOrEqual(1.04);
      expect(p.envIntensity).toBeGreaterThanOrEqual(0.65);
      expect(p.bloomThreshold).toBeGreaterThanOrEqual(0.78);
      expect(p.bloomStrength).toBeLessThanOrEqual(0.30);
    }
  });
});
