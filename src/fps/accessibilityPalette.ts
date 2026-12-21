/**
 * Wave 18: Colorblind-Safe & High-Contrast HUD Palette (COMPETITIVE.md Row 9).
 * Provides Okabe-Ito inspired palettes for reticle, active-reload sweet spot,
 * hit markers, damage indicators, and boss health accents.
 */
export type ColorblindMode = 'default' | 'deuteranopia' | 'protanopia' | 'tritanopia' | 'highContrast';

export interface HudPalette {
  id: ColorblindMode;
  label: string;
  reticle: string;
  sweetSpot: string;
  spilled: string;
  damageFlash: string;
  bossAccent: string;
}

export const COLORBLIND_MODES: readonly ColorblindMode[] = [
  'default',
  'deuteranopia',
  'protanopia',
  'tritanopia',
  'highContrast',
] as const;

export const HUD_PALETTES: Record<ColorblindMode, HudPalette> = {
  default: {
    id: 'default',
    label: 'STANDARD',
    reticle: '#7fffd4',
    sweetSpot: '#2dd4bf',
    spilled: '#ef4444',
    damageFlash: '#dc2626',
    bossAccent: '#f97316',
  },
  deuteranopia: {
    id: 'deuteranopia',
    label: 'DEUTERANOPIA',
    reticle: '#56b4e9',
    sweetSpot: '#0072b2',
    spilled: '#e69f00',
    damageFlash: '#d55e00',
    bossAccent: '#f0e442',
  },
  protanopia: {
    id: 'protanopia',
    label: 'PROTANOPIA',
    reticle: '#56b4e9',
    sweetSpot: '#009e73',
    spilled: '#f0e442',
    damageFlash: '#e69f00',
    bossAccent: '#cc79a7',
  },
  tritanopia: {
    id: 'tritanopia',
    label: 'TRITANOPIA',
    reticle: '#009e73',
    sweetSpot: '#cc79a7',
    spilled: '#d55e00',
    damageFlash: '#d55e00',
    bossAccent: '#56b4e9',
  },
  highContrast: {
    id: 'highContrast',
    label: 'HIGH CONTRAST',
    reticle: '#ffffff',
    sweetSpot: '#00ffff',
    spilled: '#ffea00',
    damageFlash: '#ff00ff',
    bossAccent: '#ffea00',
  },
};

const STORAGE_KEY = 'eugeneicks.fps.colorblindMode';

export function getHudPalette(mode: ColorblindMode): HudPalette {
  return HUD_PALETTES[mode] ?? HUD_PALETTES.default;
}

export function nextColorblindMode(current: ColorblindMode): ColorblindMode {
  const idx = COLORBLIND_MODES.indexOf(current);
  return COLORBLIND_MODES[(idx + 1) % COLORBLIND_MODES.length];
}

export function loadColorblindMode(storage?: Pick<Storage, 'getItem'> | null): ColorblindMode {
  try {
    const raw = storage?.getItem(STORAGE_KEY) as ColorblindMode | null;
    if (raw && COLORBLIND_MODES.includes(raw)) return raw;
  } catch {
    // ignore storage errors in private browsing / headless tests
  }
  return 'default';
}

export function saveColorblindMode(mode: ColorblindMode, storage?: Pick<Storage, 'setItem'> | null): void {
  try {
    storage?.setItem(STORAGE_KEY, mode);
  } catch {
    // ignore storage errors
  }
}

export function applyPaletteCssVars(root: HTMLElement, mode: ColorblindMode): HudPalette {
  const p = getHudPalette(mode);
  root.style.setProperty('--cb-reticle', p.reticle);
  root.style.setProperty('--cb-sweet', p.sweetSpot);
  root.style.setProperty('--cb-spilled', p.spilled);
  root.style.setProperty('--cb-damage', p.damageFlash);
  root.style.setProperty('--cb-boss', p.bossAccent);
  root.dataset.cbMode = p.id;
  return p;
}
