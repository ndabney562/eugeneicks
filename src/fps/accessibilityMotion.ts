/**
 * Wave 20: Reduced Motion Accessibility System.
 * Persists user preference in localStorage (falling back to OS
 * prefers-reduced-motion when unset) and provides deterministic scaling
 * helpers for camera shake, FOV punch, and screen-flash vignettes.
 */

const STORAGE_KEY = 'eugeneicks.fps.reducedMotion';

export const REDUCED_MOTION_SHAKE_MULT = 0.15;
export const REDUCED_MOTION_FOV_MULT = 0.25;
export const REDUCED_MOTION_FLASH_MULT = 0.35;

export function loadReducedMotionEnabled(
  storage?: Pick<Storage, 'getItem'> | null,
  prefersReducedMotion = false,
): boolean {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (raw === '1') return true;
    if (raw === '0') return false;
  } catch {
    // ignore storage errors in headless/private contexts
  }
  return Boolean(prefersReducedMotion);
}

export function saveReducedMotionEnabled(
  enabled: boolean,
  storage?: Pick<Storage, 'setItem'> | null,
): void {
  try {
    storage?.setItem(STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

export function scaleCameraShake(shake: number, reducedMotion: boolean): number {
  const clamped = Math.max(0, shake);
  return reducedMotion ? clamped * REDUCED_MOTION_SHAKE_MULT : clamped;
}

export function scaleFovPunch(fovPunch: number, reducedMotion: boolean): number {
  return reducedMotion ? fovPunch * REDUCED_MOTION_FOV_MULT : fovPunch;
}

export function scaleFlashOpacity(opacity: number, reducedMotion: boolean): number {
  const clamped = Math.max(0, Math.min(1, opacity));
  return reducedMotion ? clamped * REDUCED_MOTION_FLASH_MULT : clamped;
}
