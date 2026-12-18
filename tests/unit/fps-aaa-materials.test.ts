import { describe, expect, it } from 'vitest';
import { getMicrobeMaterialSpec, getPapCamoSpec } from '../../src/fps/aaaMaterials';

describe('Wave 15 AAA material specs', () => {
  it('differentiates organic membranes from armored shell pathogens with wet clearcoat & iridescence', () => {
    const organic = getMicrobeMaterialSpec(false, 'blob');
    const organicBoss = getMicrobeMaterialSpec(true, 'spiky');
    const shell = getMicrobeMaterialSpec(false, 'shell');
    const shellBoss = getMicrobeMaterialSpec(true, 'shell');

    expect(organic.clearcoat).toBe(1.0);
    expect(organic.sheen).toBeGreaterThan(shell.sheen);
    expect(organic.metalness).toBeLessThan(shell.metalness);

    expect(organicBoss.iridescence).toBeGreaterThan(organic.iridescence);
    expect(shellBoss.iridescence).toBeGreaterThan(shell.iridescence);

    for (const spec of [organic, organicBoss, shell, shellBoss]) {
      expect(spec.roughness).toBeGreaterThanOrEqual(0);
      expect(spec.roughness).toBeLessThanOrEqual(1);
      expect(spec.clearcoat).toBeGreaterThanOrEqual(0);
      expect(spec.clearcoat).toBeLessThanOrEqual(1);
      expect(spec.iridescence).toBeGreaterThanOrEqual(0);
      expect(spec.iridescence).toBeLessThanOrEqual(1);
    }
  });

  it('scales Pack-a-Punch camos monotonically from Tier 0 to Tier 1 and Tier 2', () => {
    const t0 = getPapCamoSpec(0);
    const t1 = getPapCamoSpec(1);
    const t2 = getPapCamoSpec(2);

    expect(t0.emissiveIntensity).toBe(0);
    expect(t0.iridescence).toBe(0);

    expect(t1.clearcoat).toBeGreaterThan(t0.clearcoat);
    expect(t1.iridescence).toBeGreaterThan(t0.iridescence);
    expect(t1.emissiveIntensity).toBeGreaterThan(t0.emissiveIntensity);

    expect(t2.clearcoat).toBeGreaterThanOrEqual(t1.clearcoat);
    expect(t2.iridescence).toBeGreaterThan(t1.iridescence);
    expect(t2.emissiveIntensity).toBeGreaterThan(t1.emissiveIntensity);
    expect(t2.metalnessBoost).toBeGreaterThan(t1.metalnessBoost);
    expect(t2.roughnessScale).toBeLessThan(t1.roughnessScale);

    for (const spec of [t0, t1, t2]) {
      expect(spec.clearcoat).toBeGreaterThanOrEqual(0);
      expect(spec.clearcoat).toBeLessThanOrEqual(1);
      expect(spec.iridescence).toBeGreaterThanOrEqual(0);
      expect(spec.iridescence).toBeLessThanOrEqual(1);
    }
  });
});
