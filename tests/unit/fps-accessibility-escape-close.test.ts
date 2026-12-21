import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('Wave 33: Settings drawer Escape-key close & focus restoration', () => {
  const hudSrc = readFileSync(resolve('src/fps/hud.ts'), 'utf8');

  it('closes settingsDrawer and restores focus to #title-settings-btn on Escape', () => {
    expect(hudSrc).toContain("e.key === 'Escape' && !this.settingsDrawer.hidden");
    expect(hudSrc).toContain('this.settingsDrawer.hidden = true;');
    expect(hudSrc).toContain('titleSettingsBtn.focus();');
  });
});
