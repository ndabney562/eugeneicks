import { describe, expect, it } from 'vitest';
import { resolveAccessibilityHotkey } from '../../src/fps/accessibilityHotkeys';

describe('Wave 27 FPS Accessibility Hotkeys', () => {
  it('maps Alt+1, Alt+2, Alt+3, and Alt+0 to presets and reset', () => {
    expect(resolveAccessibilityHotkey({ altKey: true, key: '1', code: 'Digit1' })).toBe('lowVision');
    expect(resolveAccessibilityHotkey({ altKey: true, key: '2', code: 'Digit2' })).toBe('motionSafe');
    expect(resolveAccessibilityHotkey({ altKey: true, key: '3', code: 'Digit3' })).toBe('silentCaptioned');
    expect(resolveAccessibilityHotkey({ altKey: true, key: '0', code: 'Digit0' })).toBe('reset');
  });

  it('supports macOS Option key characters via event.code fallback', () => {
    expect(resolveAccessibilityHotkey({ altKey: true, key: '¡', code: 'Digit1' })).toBe('lowVision');
    expect(resolveAccessibilityHotkey({ altKey: true, key: '™', code: 'Digit2' })).toBe('motionSafe');
    expect(resolveAccessibilityHotkey({ altKey: true, key: '£', code: 'Digit3' })).toBe('silentCaptioned');
    expect(resolveAccessibilityHotkey({ altKey: true, key: 'º', code: 'Digit0' })).toBe('reset');
  });

  it('ignores non-Alt presses, extra modifiers, and editable input targets', () => {
    expect(resolveAccessibilityHotkey({ altKey: false, key: '1', code: 'Digit1' })).toBeNull();
    expect(resolveAccessibilityHotkey({ altKey: true, ctrlKey: true, key: '1', code: 'Digit1' })).toBeNull();
    expect(resolveAccessibilityHotkey({ altKey: true, shiftKey: true, key: '2', code: 'Digit2' })).toBeNull();
    expect(
      resolveAccessibilityHotkey({
        altKey: true,
        key: '1',
        code: 'Digit1',
        target: { tagName: 'INPUT' },
      }),
    ).toBeNull();
    expect(
      resolveAccessibilityHotkey({
        altKey: true,
        key: '0',
        code: 'Digit0',
        target: { tagName: 'DIV', isContentEditable: true },
      }),
    ).toBeNull();
  });
});
