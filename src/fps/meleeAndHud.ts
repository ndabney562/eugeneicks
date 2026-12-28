/**
 * Pure timing, pose, VFX, and HUD helpers for the sanitizing wipe melee attack
 * and mobile/desktop HUD presentation.
 */

/** Length of the sanitizing wipe swing in seconds; melee cooldown (0.52 s) is slightly longer. */
export const MELEE_SWING_SEC = 0.46;

/** Cooldown between melee swings in seconds. */
export const MELEE_COOLDOWN_SEC = 0.52;

/** Normalized swing progress window [start, end] during which the wipe deals damage. */
export const MELEE_STRIKE_WINDOW = { start: 0.16, end: 0.44 } as const;

/** Arc span (radians) and height (meters) of the sanitizing wipe mist ribbon. */
export const WIPE_ARC = 1.15;
export const WIPE_ARC_HEIGHT = 0.14;

/**
 * Wipe keyframes: [progress, x, y, z, pitch, yaw, roll] added to the hip pose.
 * Sweeps visibly across the screen while keeping the sleeve anchored off the right edge.
 */
export const MELEE_KEYS: readonly (readonly number[])[] = [
  [0, 0, 0, 0, 0, 0, 0],
  // Wind-up: pulled slightly right and cocked before the sweep
  [0.16, 0.06, 0.015, 0.035, 0.14, -0.26, -0.22],
  // Strike: strong diagonal sweep across the front of the camera
  [0.42, -0.17, -0.035, -0.095, -0.22, 0.48, 0.52],
  // Follow-through: slight sink and settle before returning to hip
  [0.62, -0.18, -0.065, -0.05, -0.26, 0.5, 0.54],
  [1, 0, 0, 0, 0, 0, 0],
];

/** True only while the wipe is in its active forward strike window (never during initial wind-up). */
export function isMeleeStrikeActive(progress: number): boolean {
  return progress >= MELEE_STRIKE_WINDOW.start && progress <= MELEE_STRIKE_WINDOW.end;
}

/** Pose offset [x, y, z, pitch, yaw, roll] for a wipe at normalized progress t (0..1); zeros when idle. */
export function meleePose(t: number): number[] {
  if (t < 0 || t >= 1) return [0, 0, 0, 0, 0, 0];
  let i = 0;
  while (i < MELEE_KEYS.length - 2 && t > MELEE_KEYS[i + 1][0]) i++;
  const a = MELEE_KEYS[i];
  const b = MELEE_KEYS[i + 1];
  const k = Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0])));
  // Snappy into the strike, smooth settle afterwards
  const e = i === 1 ? 1 - Math.pow(1 - k, 3) : k * k * (3 - 2 * k);
  const out: number[] = [];
  for (let c = 1; c < 7; c++) out.push(a[c] + (b[c] - a[c]) * e);
  return out;
}

/** Opacity (0..0.72) of the sanitizing wipe arc smear at normalized progress t. */
export function computeWipeArcOpacity(t: number): number {
  if (t < 0.14 || t > 0.56) return 0;
  const strikeT = (t - 0.14) / 0.42;
  return Math.sin(strikeT * Math.PI) * 0.72;
}

/** Non-duplicate subtitle for standard round banners (room name is already shown under the compass). */
export function resolveRoundBannerSubtitle(roundNum: number): string {
  return roundNum <= 1 ? 'SHIFT START — HOLD THE CLINIC' : 'HOSTILES INBOUND';
}
