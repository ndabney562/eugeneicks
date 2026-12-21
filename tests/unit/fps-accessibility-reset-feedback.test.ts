import { describe, expect, it } from 'vitest';
import { formatAccessibilityResetFeedback } from '../../src/fps/accessibilityReset';

describe('Wave 30: formatAccessibilityResetFeedback', () => {
  it('returns clear confirmation text when accessibility settings are reset', () => {
    const msg = formatAccessibilityResetFeedback();
    expect(msg).toMatch(/reset to defaults/i);
    expect(msg).toContain('✓');
  });
});
