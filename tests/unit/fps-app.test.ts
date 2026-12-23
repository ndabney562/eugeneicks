import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: { Scene: class {}, Core: { Events: { READY: 'ready' } }, Scenes: { Events: { CREATE: 'create' } } } }));
vi.mock('../../src/core/events', () => ({ events: { on: vi.fn(), emit: vi.fn() }, GameEvents: {} }));
vi.mock('../../src/core/sfx', () => ({ setSfxMuted: vi.fn(), audioContext: vi.fn() }));
vi.stubGlobal('__APP_VERSION__', 'test');
import { loadCareerStats, recordShiftStats } from '../../src/fps/persistence';
import { applyCloud, localCloud, mergeCloud, parseCloud } from '../../src/core/cloudSave';
import { snapshot } from '../../src/core/native';

beforeEach(() => localStorage.clear());

describe('3D records', () => {
  it('keeps a best per difficulty, for Game Center', () => {
    recordShiftStats(6, 900, 20, 12, 0, false, 'urgent');
    recordShiftStats(3, 400, 8, 5, 0, false, 'walkIn');
    recordShiftStats(4, 500, 30, 9, 0, false, 'urgent');
    expect(loadCareerStats().byDifficulty?.urgent).toEqual({ bestScore: 900, bestRound: 6, bestStreak: 12 });
    const rows = (snapshot() as unknown as { difficulties: { id: string; bestScore: number }[] }).difficulties;
    expect(rows.map((r) => [r.id, r.bestScore])).toEqual([['walkIn', 400], ['urgent', 900], ['trauma', 0]]);
  });
});

describe('3D saves in iCloud', () => {
  it('goes up with the other saves and merges without losing anything', () => {
    recordShiftStats(6, 900, 20, 12, 10, false, 'urgent');
    const mine = localCloud();
    const theirs = parseCloud({
      v: 1, at: 0, achievements: [],
      fps: { bestScore: 1500, bestRound: 4, totalKills: 2, cmeCredits: 99, armoryUpgrades: ['bioReserve'], byDifficulty: { trauma: { bestScore: 1500, bestRound: 4, bestStreak: 2 } } },
    })!;
    const fps = mergeCloud({ ...mine, at: 5 }, theirs).fps!;
    expect(fps).toMatchObject({ bestScore: 1500, bestRound: 6, totalKills: 20, cmeCredits: 10, armoryUpgrades: ['bioReserve'] });
    applyCloud(theirs);
    expect(loadCareerStats().byDifficulty).toMatchObject({ urgent: { bestScore: 900 }, trauma: { bestScore: 1500 } });
  });

  it('keeps the larger lifetime shift count when a newer device has fewer', () => {
    recordShiftStats(6, 900, 20, 12, 10, false, 'urgent');
    const mine = localCloud();
    const theirs = parseCloud({ v: 1, at: 10, achievements: [], fps: { totalShifts: 31 } })!;
    expect(mergeCloud({ ...mine, at: 5 }, theirs).fps).toMatchObject({ totalShifts: 31 });
    expect(mergeCloud(theirs, { ...mine, at: 20 }).fps).toMatchObject({ totalShifts: 31 });
  });
});
