/**
 * Wave 23: FPS Accessibility Reset-to-Defaults & Quick-Mute Keyboard Shortcut.
 * Provides a single deterministic reset helper across all FPS accessibility
 * preferences and a pure predicate for the Alt+M quick-mute hotkey.
 */

import { saveAudioCaptionsEnabled } from './accessibilityAudio';
import { saveColorblindMode } from './accessibilityPalette';
import { saveHighContrastReticle, saveHudTextScale } from './accessibilityHudScale';
import { saveReducedMotionEnabled } from './accessibilityMotion';
import { saveReticleColorPreset } from './accessibilityReticleColor';

export interface AccessibilityDefaults {
  colorblindMode: 'default';
  audioCaptions: false;
  reducedMotion: false;
  hudTextScale: 'normal';
  highContrastReticle: false;
  reticleColor: 'mint';
}

export const ACCESSIBILITY_DEFAULTS: AccessibilityDefaults = {
  colorblindMode: 'default',
  audioCaptions: false,
  reducedMotion: false,
  hudTextScale: 'normal',
  highContrastReticle: false,
  reticleColor: 'mint',
};

export function resetAllAccessibilityPreferences(
  storage?: Pick<Storage, 'setItem'> | null,
): AccessibilityDefaults {
  saveColorblindMode(ACCESSIBILITY_DEFAULTS.colorblindMode, storage);
  saveAudioCaptionsEnabled(ACCESSIBILITY_DEFAULTS.audioCaptions, storage);
  saveReducedMotionEnabled(ACCESSIBILITY_DEFAULTS.reducedMotion, storage);
  saveHudTextScale(ACCESSIBILITY_DEFAULTS.hudTextScale, storage);
  saveHighContrastReticle(ACCESSIBILITY_DEFAULTS.highContrastReticle, storage);
  saveReticleColorPreset(ACCESSIBILITY_DEFAULTS.reticleColor, storage);
  return { ...ACCESSIBILITY_DEFAULTS };
}

export interface ShortcutKeyLike {
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey?: boolean;
  key: string;
}

export function isQuickMuteShortcut(event: ShortcutKeyLike): boolean {
  return (
    event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    event.key.toLowerCase() === 'm'
  );
}

export function formatAccessibilityResetFeedback(): string {
  return 'A11Y settings reset to defaults ✓';
}

