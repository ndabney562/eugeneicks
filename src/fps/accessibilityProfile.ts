/**
 * Wave 25: FPS Accessibility Profile Export / Import JSON Helper.
 * Serializes all 6 FPS accessibility settings to a versioned JSON profile and
 * validates/persists imported JSON profiles deterministically.
 */

import { saveAudioCaptionsEnabled } from './accessibilityAudio';
import {
  HUD_TEXT_SCALE_ORDER,
  saveHighContrastReticle,
  saveHudTextScale,
  type HudTextScale,
} from './accessibilityHudScale';
import { saveReducedMotionEnabled } from './accessibilityMotion';
import { saveColorblindMode, type ColorblindMode } from './accessibilityPalette';
import {
  RETICLE_COLOR_ORDER,
  saveReticleColorPreset,
  type ReticleColorPreset,
} from './accessibilityReticleColor';
import { ACCESSIBILITY_DEFAULTS } from './accessibilityReset';
import type { AccessibilitySnapshot } from './accessibilitySummary';

const VALID_CB_MODES: readonly ColorblindMode[] = [
  'default',
  'deuteranopia',
  'protanopia',
  'tritanopia',
  'highContrast',
];

export interface AccessibilityProfilePayload extends AccessibilitySnapshot {
  version: 1;
}

export interface AccessibilityImportResult {
  ok: boolean;
  profile?: AccessibilitySnapshot;
  error?: string;
}

export function exportAccessibilityProfile(state: AccessibilitySnapshot): string {
  const payload: AccessibilityProfilePayload = {
    version: 1,
    colorblindMode: state.colorblindMode,
    audioCaptions: Boolean(state.audioCaptions),
    reducedMotion: Boolean(state.reducedMotion),
    hudTextScale: state.hudTextScale,
    highContrastReticle: Boolean(state.highContrastReticle),
    reticleColor: state.reticleColor,
  };
  return JSON.stringify(payload);
}

export function importAccessibilityProfile(
  rawJson: string,
  storage?: Pick<Storage, 'setItem'> | null,
): AccessibilityImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'invalid_json' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'invalid_payload' };
  }
  const obj = parsed as Record<string, unknown>;
  const cb = VALID_CB_MODES.includes(obj.colorblindMode as ColorblindMode)
    ? (obj.colorblindMode as ColorblindMode)
    : ACCESSIBILITY_DEFAULTS.colorblindMode;
  const scale = HUD_TEXT_SCALE_ORDER.includes(obj.hudTextScale as HudTextScale)
    ? (obj.hudTextScale as HudTextScale)
    : ACCESSIBILITY_DEFAULTS.hudTextScale;
  const reticle = RETICLE_COLOR_ORDER.includes(obj.reticleColor as ReticleColorPreset)
    ? (obj.reticleColor as ReticleColorPreset)
    : ACCESSIBILITY_DEFAULTS.reticleColor;

  const profile: AccessibilitySnapshot = {
    colorblindMode: cb,
    audioCaptions: typeof obj.audioCaptions === 'boolean' ? obj.audioCaptions : ACCESSIBILITY_DEFAULTS.audioCaptions,
    reducedMotion: typeof obj.reducedMotion === 'boolean' ? obj.reducedMotion : ACCESSIBILITY_DEFAULTS.reducedMotion,
    hudTextScale: scale,
    highContrastReticle:
      typeof obj.highContrastReticle === 'boolean'
        ? obj.highContrastReticle
        : ACCESSIBILITY_DEFAULTS.highContrastReticle,
    reticleColor: reticle,
  };

  if (storage) {
    saveColorblindMode(profile.colorblindMode, storage);
    saveAudioCaptionsEnabled(profile.audioCaptions, storage);
    saveReducedMotionEnabled(profile.reducedMotion, storage);
    saveHudTextScale(profile.hudTextScale, storage);
    saveHighContrastReticle(profile.highContrastReticle, storage);
    saveReticleColorPreset(profile.reticleColor, storage);
  }
  return { ok: true, profile };
}

export interface AccessibilityImportFeedback {
  ok: boolean;
  message: string;
}

export function formatAccessibilityImportFeedback(
  rawInput: string,
  result?: AccessibilityImportResult | null,
): AccessibilityImportFeedback {
  if (!rawInput || rawInput.trim().length === 0) {
    return { ok: false, message: 'Paste an A11Y profile JSON first.' };
  }
  if (!result || !result.ok) {
    if (result?.error === 'invalid_json') {
      return { ok: false, message: 'Invalid JSON syntax — check pasted profile.' };
    }
    if (result?.error === 'invalid_payload') {
      return { ok: false, message: 'Invalid profile object — expected JSON key/value map.' };
    }
    return { ok: false, message: 'Could not import accessibility profile.' };
  }
  return { ok: true, message: 'A11Y profile imported ✓' };
}

