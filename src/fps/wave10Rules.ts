export const EXFIL_ROUND_INTERVAL = 5;
export const EXFIL_DURATION_SEC = 60;
export const LAST_STAND_BLEEDOUT_SEC = 12;
export const SELF_REVIVE_HOLD_SEC = 2.2;
export const MAX_SELF_REVIVES = 2;
export const SELF_REVIVE_COST = 750;
export const EXFIL_GERM_POOL = ['sprinter', 'sneezer', 'charger', 'chonk'] as const;

/** Returns true when the current round allows calling Ambulance Bay Exfil. */
export function isExfilRoundEligible(round: number, exfilActive: boolean): boolean {
  return !exfilActive && round >= EXFIL_ROUND_INTERVAL && round % EXFIL_ROUND_INTERVAL === 0;
}

/** Computes CME Credits earned for a completed shift, with a 2x + 10 bonus on successful Exfil. */
export function computeShiftCmeCredits(round: number, kills: number, exfilSuccess: boolean): number {
  const base = Math.max(1, round * 2 + Math.floor(kills / 10));
  return exfilSuccess ? base * 2 + 10 : base;
}

/** Advances Last Stand bleed-out and Epi-Revive hold progress for one simulation step. */
export function stepLastStand(
  state: { bleedoutLeft: number; reviveProgress: number },
  dt: number,
  holdingRevive: boolean,
): { bleedoutLeft: number; reviveProgress: number; outcome: 'downed' | 'revived' | 'bledOut' } {
  const bleedRate = holdingRevive ? 0.35 : 1.0;
  const bleedoutLeft = Math.max(0, state.bleedoutLeft - dt * bleedRate);
  const reviveProgress = holdingRevive
    ? Math.min(1, state.reviveProgress + dt / SELF_REVIVE_HOLD_SEC)
    : Math.max(0, state.reviveProgress - dt * 0.6);

  if (reviveProgress >= 1) {
    return { bleedoutLeft, reviveProgress: 1, outcome: 'revived' };
  }
  if (bleedoutLeft <= 0) {
    return { bleedoutLeft: 0, reviveProgress, outcome: 'bledOut' };
  }
  return { bleedoutLeft, reviveProgress, outcome: 'downed' };
}
