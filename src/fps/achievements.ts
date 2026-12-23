/**
 * Which achievements a moment of a 3D shift earns. The ids are data/achievements.ts's (Game Center has the
 * same); unlocking one twice does nothing, so these can be generous.
 */
const BOSS_KILLS: Record<string, string> = { diamond: 'meetingAdjourned', patientZero: 'discharged', methicillin: 'sensitivityReport' };
const GERM_KILLS: Record<string, string> = { healer: 'cultureShock', moldSpot: 'remediation' };

export class ShiftAchievements {
  private sneezers = 0;
  private flu = new Set<string>();
  private unhurt = true;

  kill(k: { germId: string; boss: boolean; streak: number; palId: string }): string[] {
    const ids = ['firstKill'];
    if (k.streak >= 25) ids.push('streak25');
    if (k.germId === 'sneezer' && ++this.sneezers >= 10) ids.push('gesundheit');
    if (BOSS_KILLS[k.germId]) ids.push(BOSS_KILLS[k.germId]);
    if (GERM_KILLS[k.germId]) ids.push(GERM_KILLS[k.germId]);
    // 'ken' is Theo's id
    if (k.germId === 'diamond' && k.palId === 'ken') ids.push('exitInterview');
    if (k.germId === 'fluH' || k.germId === 'fluN') {
      this.flu.add(k.germId);
      if (this.flu.size === 2) ids.push('herdImmunity');
    }
    return ids;
  }

  hurt(): void {
    this.unhurt = false;
  }

  roundCleared(): string[] {
    return this.unhurt ? ['spotless'] : [];
  }

  roundStarted(round: number, difficulty: string): string[] {
    this.unhurt = true;
    const ids: string[] = [];
    if (round >= 10) ids.push('doubleShift');
    if (round >= 10 && difficulty === 'trauma') ids.push('traumaTen');
    if (round >= 20) ids.push('attending');
    return ids;
  }

  shiftEnded(clockedOut: boolean, todaysShift: boolean): string[] {
    return [...(clockedOut ? ['shiftComplete'] : []), ...(todaysShift ? ['clockedIn'] : [])];
  }
}
