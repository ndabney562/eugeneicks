/**
 * Wave 21: FPS HUD Text Scale & High-Contrast Reticle Accessibility System.
 * Persists user preferences in localStorage and provides deterministic helpers
 * for scaling HUD typography and toggling a high-contrast reticle.
 */

export type HudTextScale = 'normal' | 'large' | 'xlarge';

const SCALE_STORAGE_KEY = 'eugeneicks.fps.hudTextScale';
const RETICLE_STORAGE_KEY = 'eugeneicks.fps.highContrastReticle';

export const HUD_TEXT_SCALE_ORDER: readonly HudTextScale[] = ['normal', 'large', 'xlarge'];

export const HUD_TEXT_SCALE_FACTORS: Record<HudTextScale, number> = {
  normal: 1,
  large: 1.15,
  xlarge: 1.3,
};

export const HUD_TEXT_SCALE_LABELS: Record<HudTextScale, string> = {
  normal: 'AA',
  large: 'AA+',
  xlarge: 'AA++',
};

function isHudTextScale(value: string | null | undefined): value is HudTextScale {
  return value === 'normal' || value === 'large' || value === 'xlarge';
}

export function loadHudTextScale(
  storage?: Pick<Storage, 'getItem'> | null,
): HudTextScale {
  try {
    const raw = storage?.getItem(SCALE_STORAGE_KEY);
    if (isHudTextScale(raw)) return raw;
  } catch {
    // ignore storage errors in headless/private contexts
  }
  return 'normal';
}

export function saveHudTextScale(
  scale: HudTextScale,
  storage?: Pick<Storage, 'setItem'> | null,
): void {
  try {
    storage?.setItem(SCALE_STORAGE_KEY, scale);
  } catch {
    // ignore storage errors
  }
}

export function nextHudTextScale(current: HudTextScale): HudTextScale {
  const idx = HUD_TEXT_SCALE_ORDER.indexOf(current);
  if (idx < 0) return 'normal';
  return HUD_TEXT_SCALE_ORDER[(idx + 1) % HUD_TEXT_SCALE_ORDER.length];
}

export function getHudTextScaleFactor(scale: HudTextScale): number {
  return HUD_TEXT_SCALE_FACTORS[scale] ?? 1;
}

export function getHudTextScaleLabel(scale: HudTextScale): string {
  return HUD_TEXT_SCALE_LABELS[scale] ?? 'AA';
}

export function loadHighContrastReticle(
  storage?: Pick<Storage, 'getItem'> | null,
): boolean {
  try {
    return storage?.getItem(RETICLE_STORAGE_KEY) === '1';
  } catch {
    // ignore storage errors
  }
  return false;
}

export function saveHighContrastReticle(
  enabled: boolean,
  storage?: Pick<Storage, 'setItem'> | null,
): void {
  try {
    storage?.setItem(RETICLE_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}
