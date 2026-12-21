/**
 * Wave 24: FPS Accessibility Settings Summary Readout.
 * Formats a concise, human-readable status line of all 6 live FPS accessibility
 * preferences for the Settings drawer and counts active overrides.
 */

import { getHudTextScaleFactor, type HudTextScale } from './accessibilityHudScale';
import type { ColorblindMode } from './accessibilityPalette';
import type { ReticleColorPreset } from './accessibilityReticleColor';

export interface AccessibilitySnapshot {
  colorblindMode: ColorblindMode;
  audioCaptions: boolean;
  reducedMotion: boolean;
  hudTextScale: HudTextScale;
  highContrastReticle: boolean;
  reticleColor: ReticleColorPreset;
}

const CB_NAMES: Record<ColorblindMode, string> = {
  default: 'Default',
  deuteranopia: 'Deuteranopia',
  protanopia: 'Protanopia',
  tritanopia: 'Tritanopia',
  highContrast: 'High Contrast',
};

const RETICLE_NAMES: Record<ReticleColorPreset, string> = {
  mint: 'Mint',
  amber: 'Amber',
  crimson: 'Crimson',
  cyan: 'Cyan',
  white: 'White',
};

export function countActiveAccessibilityFeatures(state: AccessibilitySnapshot): number {
  let count = 0;
  if (state.colorblindMode !== 'default') count += 1;
  if (state.audioCaptions) count += 1;
  if (state.reducedMotion) count += 1;
  if (state.hudTextScale !== 'normal') count += 1;
  if (state.highContrastReticle) count += 1;
  if (state.reticleColor !== 'mint') count += 1;
  return count;
}

export function formatAccessibilitySummary(state: AccessibilitySnapshot): string {
  const cb = CB_NAMES[state.colorblindMode] ?? 'Default';
  const cc = state.audioCaptions ? 'On' : 'Off';
  const rm = state.reducedMotion ? 'On' : 'Off';
  const scalePct = `${Math.round(getHudTextScaleFactor(state.hudTextScale) * 100)}%`;
  const hc = state.highContrastReticle ? 'On' : 'Off';
  const ret = RETICLE_NAMES[state.reticleColor] ?? 'Mint';
  const active = countActiveAccessibilityFeatures(state);
  return `A11Y (${active} active): CB ${cb} · CC ${cc} · RM ${rm} · Scale ${scalePct} · HC ${hc} · Reticle ${ret}`;
}
