import { describe, expect, it } from 'vitest';
import {
  evaluateActiveReloadTap,
  FRESH_BOTTLE_DMG_MULT,
  getFreshBottleDamageMult,
  isInPerfectPourWindow,
  PERFECT_POUR_WINDOW_END,
  PERFECT_POUR_WINDOW_START,
} from '../../src/fps/activeReload';

describe('FPS Wave 17: Active Reload (Perfect Pour)', () => {
  it('triggers perfect pour inside the sweet-spot window (inclusive bounds)', () => {
    expect(evaluateActiveReloadTap(PERFECT_POUR_WINDOW_START, false)).toBe('perfect');
    expect(evaluateActiveReloadTap(0.56, false)).toBe('perfect');
    expect(evaluateActiveReloadTap(PERFECT_POUR_WINDOW_END, false)).toBe('perfect');
  });

  it('triggers spilled when tapped too early or too late', () => {
    expect(evaluateActiveReloadTap(0.2, false)).toBe('spilled');
    expect(evaluateActiveReloadTap(PERFECT_POUR_WINDOW_START - 0.01, false)).toBe('spilled');
    expect(evaluateActiveReloadTap(PERFECT_POUR_WINDOW_END + 0.01, false)).toBe('spilled');
    expect(evaluateActiveReloadTap(0.95, false)).toBe('spilled');
  });

  it('ignores subsequent taps once an attempt has been used in the same reload', () => {
    expect(evaluateActiveReloadTap(0.55, true)).toBe('ignored');
    expect(evaluateActiveReloadTap(0.1, true)).toBe('ignored');
  });

  it('reports sweet-spot window indicator accurately', () => {
    expect(isInPerfectPourWindow(0.44, false)).toBe(false);
    expect(isInPerfectPourWindow(0.5, false)).toBe(true);
    expect(isInPerfectPourWindow(0.5, true)).toBe(false);
    expect(isInPerfectPourWindow(0.7, false)).toBe(false);
  });

  it('applies Fresh Bottle damage multiplier only while timer is active', () => {
    expect(getFreshBottleDamageMult(0)).toBe(1.0);
    expect(getFreshBottleDamageMult(-0.5)).toBe(1.0);
    expect(getFreshBottleDamageMult(2.5)).toBe(FRESH_BOTTLE_DMG_MULT);
  });
});
