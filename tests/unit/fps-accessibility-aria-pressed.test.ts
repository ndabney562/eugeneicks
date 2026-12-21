import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('Wave 32: HUD accessibility quick-toggle aria-pressed synchronization', () => {
  const hudSrc = readFileSync(resolve(process.cwd(), 'src/fps/hud.ts'), 'utf8');

  it('sets aria-pressed on ccBtn, rmBtn, scaleBtn, hcBtn, and retBtn sync helpers', () => {
    expect(hudSrc).toContain("this.ccBtn.setAttribute('aria-pressed'");
    expect(hudSrc).toContain("this.rmBtn.setAttribute('aria-pressed'");
    expect(hudSrc).toContain("this.scaleBtn.setAttribute('aria-pressed'");
    expect(hudSrc).toContain("this.hcBtn.setAttribute('aria-pressed'");
    expect(hudSrc).toContain("this.retBtn.setAttribute('aria-pressed'");
  });
});
