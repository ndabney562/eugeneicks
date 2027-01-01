import { describe, expect, it } from 'vitest';
import {
  computeCeilingFanSpeed,
  computeStormLightning,
  getSpentShellSpec,
  getTacticalLaserSpec,
} from '../../src/fps/tacticalFx';

describe('Wave 16 Tactical FX & Storm Atmosphere', () => {
  it('configures tactical laser color across default, PaP tiers, and ammo mods', () => {
    const base = getTacticalLaserSpec('sanitizer', 0);
    expect(base.enabled).toBe(true);
    expect(base.colorHex).toBe(0x22c55e);

    const pap1 = getTacticalLaserSpec('sanitizer', 1);
    expect(pap1.colorHex).toBe(0xf0abfc);
    expect(pap1.beamOpacity).toBeGreaterThan(base.beamOpacity);

    const pap2 = getTacticalLaserSpec('bleachSoaker', 2);
    expect(pap2.colorHex).toBe(0xfacc15);

    const cryo = getTacticalLaserSpec('bleachSoaker', 2, 'cryo');
    expect(cryo.colorHex).toBe(0x38bdf8);

    const shock = getTacticalLaserSpec('lysolFogger', 0, 'shock');
    expect(shock.colorHex).toBe(0xa855f7);

    const burn = getTacticalLaserSpec('peroxideFoamer', 1, 'burn');
    expect(burn.colorHex).toBe(0xf59e0b);

    const defib = getTacticalLaserSpec('defib', 2);
    expect(defib.enabled).toBe(false);
    expect(defib.beamLength).toBe(0);
  });

  it('keeps the stock spray bottle free of a rail laser until it is upgraded', () => {
    // A plastic trigger sprayer has no rail: the green beam only appears with Pack-a-Punch or an Ammo Mod
    expect(getTacticalLaserSpec('squirtBottle', 0).enabled).toBe(false);
    expect(getTacticalLaserSpec('squirtBottle', 0).beamOpacity).toBe(0);
    expect(getTacticalLaserSpec('squirtBottle', 1).enabled).toBe(true);
    expect(getTacticalLaserSpec('squirtBottle', 1).colorHex).toBe(0xf0abfc);
    expect(getTacticalLaserSpec('squirtBottle', 0, 'cryo').enabled).toBe(true);
    expect(getTacticalLaserSpec('squirtBottle', 0, 'cryo').colorHex).toBe(0x38bdf8);
  });

  it('ejects nothing from the hand-pumped spray bottle at any tier', () => {
    expect(getSpentShellSpec('squirtBottle', 0)).toBeNull();
    expect(getSpentShellSpec('squirtBottle', 2)).toBeNull();
  });

  it('returns spent cartridge specs for ballistic/pressure weapons and null for energy/melee', () => {
    expect(getSpentShellSpec('defib', 0)).toBeNull();
    expect(getSpentShellSpec('uvWand', 1)).toBeNull();
    expect(getSpentShellSpec('ionizer9000', 2)).toBeNull();

    const soaker = getSpentShellSpec('bleachSoaker', 0);
    expect(soaker).not.toBeNull();
    expect(soaker!.metalness).toBeGreaterThan(0.5);
    expect(soaker!.emissiveHex).toBe(0x000000);

    const papLauncher = getSpentShellSpec('gelLauncher', 2);
    expect(papLauncher).not.toBeNull();
    expect(papLauncher!.emissiveHex).toBe(0xfacc15);
    expect(papLauncher!.length).toBeGreaterThan(soaker!.length);
  });

  it('produces bounded deterministic double-flash storm lightning spikes', () => {
    expect(computeStormLightning(0)).toBe(0);
    expect(computeStormLightning(10.0)).toBe(0);
    const primary = computeStormLightning(14.31);
    expect(primary).toBeGreaterThan(0.9);
    expect(primary).toBeLessThanOrEqual(1);

    expect(computeStormLightning(14.48)).toBe(0);

    const secondary = computeStormLightning(14.66);
    expect(secondary).toBeGreaterThan(0.5);
    expect(secondary).toBeLessThan(primary);

    // Wraps cleanly across periods and negative inputs
    expect(computeStormLightning(30.31)).toBeCloseTo(primary, 5);
    expect(computeStormLightning(-1.69)).toBeCloseTo(primary, 5);
  });

  it('scales ceiling fan speed with clinic power and boss alert state', () => {
    const off = computeCeilingFanSpeed(false, false);
    const normal = computeCeilingFanSpeed(true, false);
    const boss = computeCeilingFanSpeed(true, true);
    expect(off).toBeGreaterThan(0);
    expect(normal).toBeGreaterThan(off);
    expect(boss).toBeGreaterThan(normal);
  });
});
