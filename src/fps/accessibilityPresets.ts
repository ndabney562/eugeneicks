/**
 * Wave 26: FPS Accessibility Quick-Presets.
 * One-click curated presets for Low-Vision, Motion-Safe, and Silent/Captioned play,
 * persisting all 6 underlying accessibility preferences atomically.
 */

import { saveAudioCaptionsEnabled } from './accessibilityAudio';
import { saveHighContrastReticle, saveHudTextScale } from './accessibilityHudScale';
import { saveReducedMotionEnabled } from './accessibilityMotion';
import { saveColorblindMode } from './accessibilityPalette';
import { saveReticleColorPreset } from './accessibilityReticleColor';
import type { AccessibilitySnapshot } from './accessibilitySummary';

export type AccessibilityPresetId = 'lowVision' | 'motionSafe' | 'silentCaptioned';

export interface AccessibilityPreset {
  id: AccessibilityPresetId;
  label: string;
  settings: AccessibilitySnapshot;
}

export const ACCESSIBILITY_PRESETS: Record<AccessibilityPresetId, AccessibilityPreset> = {
  lowVision: {
    id: 'lowVision',
    label: 'Low-Vision',
    settings: {
      colorblindMode: 'highContrast',
      audioCaptions: true,
      reducedMotion: false,
      hudTextScale: 'xlarge',
      highContrastReticle: true,
      reticleColor: 'amber',
    },
  },
  motionSafe: {
    id: 'motionSafe',
    label: 'Motion-Safe',
    settings: {
      colorblindMode: 'default',
      audioCaptions: false,
      reducedMotion: true,
      hudTextScale: 'normal',
      highContrastReticle: false,
      reticleColor: 'mint',
    },
  },
  silentCaptioned: {
    id: 'silentCaptioned',
    label: 'Silent / Captioned',
    settings: {
      colorblindMode: 'default',
      audioCaptions: true,
      reducedMotion: false,
      hudTextScale: 'large',
      highContrastReticle: false,
      reticleColor: 'cyan',
    },
  },
};

export function getAccessibilityPresetLabel(id: AccessibilityPresetId): string {
  return ACCESSIBILITY_PRESETS[id].label;
}

export function applyAccessibilityPreset(
  id: AccessibilityPresetId,
  storage?: Pick<Storage, 'setItem'> | null,
): AccessibilitySnapshot {
  const settings = { ...ACCESSIBILITY_PRESETS[id].settings };
  if (storage) {
    saveColorblindMode(settings.colorblindMode, storage);
    saveAudioCaptionsEnabled(settings.audioCaptions, storage);
    saveReducedMotionEnabled(settings.reducedMotion, storage);
    saveHudTextScale(settings.hudTextScale, storage);
    saveHighContrastReticle(settings.highContrastReticle, storage);
    saveReticleColorPreset(settings.reticleColor, storage);
  }
  return settings;
}

export function detectActiveAccessibilityPreset(
  snapshot: AccessibilitySnapshot,
): AccessibilityPresetId | null {
  for (const id of Object.keys(ACCESSIBILITY_PRESETS) as AccessibilityPresetId[]) {
    const s = ACCESSIBILITY_PRESETS[id].settings;
    if (
      snapshot.colorblindMode === s.colorblindMode &&
      snapshot.audioCaptions === s.audioCaptions &&
      snapshot.reducedMotion === s.reducedMotion &&
      snapshot.hudTextScale === s.hudTextScale &&
      snapshot.highContrastReticle === s.highContrastReticle &&
      snapshot.reticleColor === s.reticleColor
    ) {
      return id;
    }
  }
  return null;
}
