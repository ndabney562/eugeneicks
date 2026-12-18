import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  getTodaysShift,
  loadCareerStats,
  recordShiftStats,
  purchaseArmoryUpgrade,
  awardCmeCredits,
} from '../../src/fps/persistence';

function mockStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

describe('FPS persistence, Daily Shifts & CME Armory', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { localStorage: mockStorage() });
  });

  it('rotates Daily Shifts deterministically by UTC day', () => {
    const day0 = getTodaysShift(0);
    const day1 = getTodaysShift(86_400_000);
    const day2 = getTodaysShift(86_400_000 * 2);
    const day3 = getTodaysShift(86_400_000 * 3);

    expect(day0.id).toBe('fluSeason');
    expect(day1.id).toBe('shortStaffed');
    expect(day2.id).toBe('fullMoon');
    expect(day3.id).toBe(day0.id);
  });

  it('accumulates CME credits and records career bests', () => {
    const res1 = recordShiftStats(5, 2400, 42, 11, 14);
    expect(res1.isNewBestRound).toBe(true);
    expect(res1.isNewBestScore).toBe(true);
    expect(res1.stats.cmeCredits).toBe(14);

    const res2 = recordShiftStats(3, 1800, 25, 7, 8);
    expect(res2.isNewBestRound).toBe(false);
    expect(res2.stats.bestRound).toBe(5);
    expect(res2.stats.cmeCredits).toBe(22);
    expect(res2.stats.totalShifts).toBe(2);
  });

  it('purchases Armory upgrades only when CME credits suffice and prevents duplicates', () => {
    expect(purchaseArmoryUpgrade('titaniumScrubs').ok).toBe(false);
    awardCmeCredits(50);

    const bought = purchaseArmoryUpgrade('titaniumScrubs');
    expect(bought.ok).toBe(true);
    expect(bought.stats.cmeCredits).toBe(20);
    expect(bought.stats.armoryUpgrades).toContain('titaniumScrubs');

    // Duplicate purchase rejected
    expect(purchaseArmoryUpgrade('titaniumScrubs').ok).toBe(false);
    expect(loadCareerStats().cmeCredits).toBe(20);
  });
});
