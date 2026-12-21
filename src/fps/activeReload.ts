export const PERFECT_POUR_WINDOW_START = 0.45;
export const PERFECT_POUR_WINDOW_END = 0.68;
export const FRESH_BOTTLE_DURATION_SEC = 5.0;
export const FRESH_BOTTLE_DMG_MULT = 1.25;
export const SPILLED_PENALTY_SEC = 0.45;

export type ActiveReloadOutcome = 'perfect' | 'spilled' | 'ignored';

/**
 * Evaluates a player's active-reload ("Perfect Pour") tap during a weapon refill.
 * Only one attempt is allowed per reload cycle to prevent key-spam.
 */
export function evaluateActiveReloadTap(
  progress: number,
  alreadyAttempted: boolean,
): ActiveReloadOutcome {
  if (alreadyAttempted) return 'ignored';
  if (progress >= PERFECT_POUR_WINDOW_START && progress <= PERFECT_POUR_WINDOW_END) {
    return 'perfect';
  }
  return 'spilled';
}

/**
 * Returns true while the reload cursor is inside the glowing Perfect Pour sweet spot
 * and the player has not yet spent their attempt for this reload.
 */
export function isInPerfectPourWindow(
  progress: number,
  alreadyAttempted: boolean,
): boolean {
  return !alreadyAttempted && progress >= PERFECT_POUR_WINDOW_START && progress <= PERFECT_POUR_WINDOW_END;
}

/**
 * Returns the active Fresh Bottle damage multiplier (1.25x while buff timer > 0, else 1.0x).
 */
export function getFreshBottleDamageMult(freshBottleTimer: number): number {
  return freshBottleTimer > 0 ? FRESH_BOTTLE_DMG_MULT : 1.0;
}
