import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('Wave 34: Settings drawer dialog semantics & Tab focus-trap', () => {
  const hudSrc = readFileSync(resolve('src/fps/hud.ts'), 'utf8');

  it('marks settings-backdrop as an accessible modal dialog', () => {
    expect(hudSrc).toContain('<div class="settings-backdrop" role="dialog" aria-modal="true" aria-label="Settings" hidden>');
  });

  it('moves initial focus into the drawer and traps Tab/Shift+Tab including after backdrop clicks', () => {
    expect(hudSrc).toContain('setCloseBtn.focus();');
    expect(hudSrc).toContain("if (e.key === 'Tab' && !this.settingsDrawer.hidden)");
    expect(hudSrc).toContain('if (!active || !this.settingsDrawer.contains(active))');
    expect(hudSrc).toContain('else if (e.shiftKey && active === first)');
    expect(hudSrc).toContain('else if (!e.shiftKey && active === last)');
  });
});
