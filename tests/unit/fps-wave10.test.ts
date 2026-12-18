import { describe, expect, it } from 'vitest';
import { GERMS } from '../../src/data/germs';
import {
  computeShiftCmeCredits,
  EXFIL_GERM_POOL,
  isExfilRoundEligible,
  LAST_STAND_BLEEDOUT_SEC,
  SELF_REVIVE_HOLD_SEC,
  stepLastStand,
} from '../../src/fps/wave10Rules';

describe('Wave 10 Last Stand & Ambulance Exfil Rules', () => {
  it('allows Exfil only on multiples of 5 when not already active', () => {
    expect(isExfilRoundEligible(1, false)).toBe(false);
    expect(isExfilRoundEligible(4, false)).toBe(false);
    expect(isExfilRoundEligible(5, false)).toBe(true);
    expect(isExfilRoundEligible(5, true)).toBe(false);
    expect(isExfilRoundEligible(10, false)).toBe(true);
  });

  it('awards 2x + 10 CME Credits on successful Exfil', () => {
    const standard = computeShiftCmeCredits(5, 42, false);
    const exfil = computeShiftCmeCredits(5, 42, true);
    expect(standard).toBe(14);
    expect(exfil).toBe(38);
  });

  it('advances Last Stand hold-to-revive to revived and decays on release', () => {
    let state = { bleedoutLeft: LAST_STAND_BLEEDOUT_SEC, reviveProgress: 0 };
    const halfStep = stepLastStand(state, SELF_REVIVE_HOLD_SEC * 0.5, true);
    expect(halfStep.outcome).toBe('downed');
    expect(halfStep.reviveProgress).toBeCloseTo(0.5, 4);

    const released = stepLastStand(halfStep, 0.5, false);
    expect(released.outcome).toBe('downed');
    expect(released.reviveProgress).toBeLessThan(0.5);

    const completed = stepLastStand(halfStep, SELF_REVIVE_HOLD_SEC * 0.6, true);
    expect(completed.outcome).toBe('revived');
    expect(completed.reviveProgress).toBe(1);
  });

  it('transitions to bledOut when bleedout timer reaches zero', () => {
    const out = stepLastStand({ bleedoutLeft: 0.4, reviveProgress: 0 }, 0.5, false);
    expect(out.outcome).toBe('bledOut');
    expect(out.bleedoutLeft).toBe(0);
  });

  it('uses only valid GERMS ids in EXFIL_GERM_POOL', () => {
    expect(EXFIL_GERM_POOL.length).toBeGreaterThan(0);
    for (const id of EXFIL_GERM_POOL) {
      expect(GERMS[id]).toBeDefined();
    }
  });
});
