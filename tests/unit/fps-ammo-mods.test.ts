import { describe, expect, it } from 'vitest';
import { AMMO_MODS, nextAmmoMod, shouldProcShockChain } from '../../src/fps/ammoMods';

describe('Wave 13 Chemical Ammo Mods', () => {
  it('cycles deterministically through cryo -> shock -> burn -> cryo', () => {
    expect(nextAmmoMod(undefined)).toBe('cryo');
    expect(nextAmmoMod('cryo')).toBe('shock');
    expect(nextAmmoMod('shock')).toBe('burn');
    expect(nextAmmoMod('burn')).toBe('cryo');
  });

  it('triggers Bio-Shock chain arc strictly on every 3rd hit', () => {
    expect(shouldProcShockChain(0)).toBe(false);
    expect(shouldProcShockChain(1)).toBe(false);
    expect(shouldProcShockChain(2)).toBe(false);
    expect(shouldProcShockChain(3)).toBe(true);
    expect(shouldProcShockChain(4)).toBe(false);
    expect(shouldProcShockChain(5)).toBe(false);
    expect(shouldProcShockChain(6)).toBe(true);
    expect(shouldProcShockChain(9)).toBe(true);
  });

  it('defines valid metadata for every ammo mod', () => {
    for (const mod of Object.values(AMMO_MODS)) {
      expect(mod.label.length).toBeGreaterThan(2);
      expect(mod.shortLabel.length).toBeGreaterThan(1);
      expect(mod.hex.startsWith('#')).toBe(true);
      expect(mod.cost).toBeGreaterThan(0);
    }
  });
});
