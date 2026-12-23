import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS } from '../../src/data/achievements';
import { ShiftAchievements } from '../../src/fps/achievements';

describe('3D achievements', () => {
  it('earns the kill ones, using ids the game and Game Center already have', () => {
    const s = new ShiftAchievements();
    expect(s.kill({ germId: 'basic', boss: false, streak: 1, palId: 'eugene' })).toEqual(['firstKill']);
    expect(s.kill({ germId: 'basic', boss: false, streak: 25, palId: 'eugene' })).toContain('streak25');
    for (let i = 0; i < 9; i++) s.kill({ germId: 'sneezer', boss: false, streak: 1, palId: 'eugene' });
    expect(s.kill({ germId: 'sneezer', boss: false, streak: 1, palId: 'eugene' })).toContain('gesundheit');
    expect(s.kill({ germId: 'diamond', boss: true, streak: 1, palId: 'ken' })).toEqual(expect.arrayContaining(['meetingAdjourned', 'exitInterview']));
    expect(s.kill({ germId: 'fluH', boss: true, streak: 1, palId: 'eugene' })).not.toContain('herdImmunity');
    expect(s.kill({ germId: 'fluN', boss: true, streak: 1, palId: 'eugene' })).toContain('herdImmunity');
  });

  it('earns round and end-of-shift ones', () => {
    const s = new ShiftAchievements();
    expect(s.roundCleared()).toEqual(['spotless']);
    s.hurt();
    expect(s.roundCleared()).toEqual([]);
    expect(s.roundStarted(10, 'trauma')).toEqual(['doubleShift', 'traumaTen']);
    expect(s.roundStarted(20, 'urgent')).toEqual(['doubleShift', 'attending']);
    expect(s.shiftEnded(true, true)).toEqual(['shiftComplete', 'clockedIn']);
    expect(s.shiftEnded(false, false)).toEqual([]);
  });

  it('only awards ids that exist', () => {
    const known = new Set(ACHIEVEMENTS.map((a) => a.id));
    const s = new ShiftAchievements();
    const all = ['methicillin', 'patientZero', 'healer', 'moldSpot'].flatMap((germId) => s.kill({ germId, boss: false, streak: 1, palId: 'eugene' }));
    expect(all).toEqual(expect.arrayContaining(['sensitivityReport', 'discharged', 'cultureShock', 'remediation']));
    expect(all.every((id) => known.has(id))).toBe(true);
  });
});
