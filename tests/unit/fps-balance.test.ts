import { describe, expect, it } from 'vitest';
import { GERMS } from '../../src/data/germs';
import { PX_TO_M } from '../../src/fps/clinicBuilder';
import {
  DIFFICULTY_BALANCE,
  getEarlyRoundDmgMult,
  getStarterWeaponBoost,
  PLAYER_HIT_IFRAMES_SEC,
  PLAYER_WALK_SPEED,
  WINDOW_TEAR_INTERVAL_SEC,
} from '../../src/fps/balanceConfig';

describe('Wave 11 Playability & Combat Balance', () => {
  it('scales difficulty HP and germ multipliers monotonically', () => {
    expect(DIFFICULTY_BALANCE.walkIn.baseMaxHp).toBeGreaterThan(DIFFICULTY_BALANCE.urgent.baseMaxHp);
    expect(DIFFICULTY_BALANCE.urgent.baseMaxHp).toBeGreaterThan(DIFFICULTY_BALANCE.trauma.baseMaxHp);
    expect(DIFFICULTY_BALANCE.walkIn.germHpMult).toBeLessThan(DIFFICULTY_BALANCE.urgent.germHpMult);
    expect(DIFFICULTY_BALANCE.urgent.germHpMult).toBeLessThan(DIFFICULTY_BALANCE.trauma.germHpMult);
    expect(DIFFICULTY_BALANCE.walkIn.germDmgMult).toBeLessThan(DIFFICULTY_BALANCE.urgent.germDmgMult);
    expect(DIFFICULTY_BALANCE.urgent.germDmgMult).toBeLessThan(DIFFICULTY_BALANCE.trauma.germDmgMult);
  });

  it('keeps player walk speed faster than Round 1 basic germs and grants i-frames', () => {
    const basicGermMps = GERMS.basic.speed * PX_TO_M * 0.88 * DIFFICULTY_BALANCE.urgent.germSpeedMult;
    expect(PLAYER_WALK_SPEED).toBeGreaterThan(basicGermMps);
    expect(PLAYER_HIT_IFRAMES_SEC).toBeGreaterThanOrEqual(0.4);
    expect(WINDOW_TEAR_INTERVAL_SEC).toBeGreaterThan(1.2);
  });

  it('ramps early-round incoming damage and boosts the starter sprayer', () => {
    expect(getEarlyRoundDmgMult(1)).toBeLessThan(getEarlyRoundDmgMult(3));
    expect(getEarlyRoundDmgMult(3)).toBeLessThan(getEarlyRoundDmgMult(4));
    expect(getEarlyRoundDmgMult(4)).toBe(1.0);

    expect(getStarterWeaponBoost('squirtBottle', 1)).toBe(1.85);
    expect(getStarterWeaponBoost('squirtBottle', 3)).toBe(1.55);
    expect(getStarterWeaponBoost('bleachSoaker', 1)).toBe(1.0);
  });
});
