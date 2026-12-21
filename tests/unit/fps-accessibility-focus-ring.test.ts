import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('Wave 31: FPS HUD keyboard focus-visible & Settings A11Y controls contract', () => {
  const hudSrc = readFileSync(resolve(process.cwd(), 'src/fps/hud.ts'), 'utf8');

  it('defines high-contrast :focus-visible rings on HUD and Settings buttons', () => {
    expect(hudSrc).toContain('.hud-map-btn:focus-visible');
    expect(hudSrc).toContain('.p-row:focus-visible');
  });

  it('exposes all accessibility Settings drawer controls with aria-live feedback', () => {
    for (const id of [
      'set-a11y-summary',
      'set-a11y-export-btn',
      'set-a11y-import-input',
      'set-a11y-import-btn',
      'set-a11y-import-status',
      'set-a11y-reset-btn',
    ]) {
      expect(hudSrc).toContain(`id="${id}"`);
    }
    expect(hudSrc).toContain('aria-live="polite"');
  });
});
