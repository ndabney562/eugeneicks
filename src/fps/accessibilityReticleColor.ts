/**
 * Wave 22: FPS Crosshair Color Preset Accessibility System.
 * Persists user preference in localStorage and provides deterministic helpers
 * for cycling reticle colors for visibility against any clinic lighting.
 */

export type ReticleColorPreset = 'mint' | 'amber' | 'crimson' | 'cyan' | 'white';

const STORAGE_KEY = 'eugeneicks.fps.reticleColor';

export const RETICLE_COLOR_ORDER: readonly ReticleColorPreset[] = [
  'mint',
  'amber',
  'crimson',
  'cyan',
  'white',
];

export const RETICLE_COLOR_HEX: Record<ReticleColorPreset, string> = {
  mint: '#7fffd4',
  amber: '#facc15',
  crimson: '#fb7185',
  cyan: '#22d3ee',
  white: '#ffffff',
};

export const RETICLE_COLOR_LABELS: Record<ReticleColorPreset, string> = {
  mint: 'RET',
  amber: 'RET:A',
  crimson: 'RET:R',
  cyan: 'RET:C',
  white: 'RET:W',
};

function isReticleColorPreset(value: string | null | undefined): value is ReticleColorPreset {
  return value === 'mint' || value === 'amber' || value === 'crimson' || value === 'cyan' || value === 'white';
}

export function loadReticleColorPreset(
  storage?: Pick<Storage, 'getItem'> | null,
): ReticleColorPreset {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (isReticleColorPreset(raw)) return raw;
  } catch {
    // ignore storage errors
  }
  return 'mint';
}

export function saveReticleColorPreset(
  preset: ReticleColorPreset,
  storage?: Pick<Storage, 'setItem'> | null,
): void {
  try {
    storage?.setItem(STORAGE_KEY, preset);
  } catch {
    // ignore storage errors
  }
}

export function nextReticleColorPreset(current: ReticleColorPreset): ReticleColorPreset {
  const idx = RETICLE_COLOR_ORDER.indexOf(current);
  if (idx < 0) return 'mint';
  return RETICLE_COLOR_ORDER[(idx + 1) % RETICLE_COLOR_ORDER.length];
}

export function getReticleColorHex(preset: ReticleColorPreset): string {
  return RETICLE_COLOR_HEX[preset] ?? RETICLE_COLOR_HEX.mint;
}

export function getReticleColorLabel(preset: ReticleColorPreset): string {
  return RETICLE_COLOR_LABELS[preset] ?? 'RET';
}
