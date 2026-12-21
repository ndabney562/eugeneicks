/**
 * Wave 27: FPS Accessibility Preset Hotkeys.
 * Alt+1 = Low-Vision, Alt+2 = Motion-Safe, Alt+3 = Silent/Captioned, Alt+0 = Reset.
 * Ignores events with Ctrl/Meta/Shift held or fired inside editable text fields.
 */

import type { AccessibilityPresetId } from './accessibilityPresets';

export type AccessibilityHotkeyAction = AccessibilityPresetId | 'reset';

export interface AccessibilityKeyEventLike {
  altKey: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  key: string;
  code?: string;
  target?: EventTarget | { tagName?: string; isContentEditable?: boolean } | null;
}

function isEditableTarget(target: AccessibilityKeyEventLike['target']): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as { tagName?: string; isContentEditable?: boolean };
  if (el.isContentEditable) return true;
  const tag = (el.tagName ?? '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export function resolveAccessibilityHotkey(
  e: AccessibilityKeyEventLike,
): AccessibilityHotkeyAction | null {
  if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return null;
  if (isEditableTarget(e.target)) return null;

  const code = e.code ?? '';
  const key = e.key;
  if (code === 'Digit1' || key === '1') return 'lowVision';
  if (code === 'Digit2' || key === '2') return 'motionSafe';
  if (code === 'Digit3' || key === '3') return 'silentCaptioned';
  if (code === 'Digit0' || key === '0') return 'reset';
  return null;
}
