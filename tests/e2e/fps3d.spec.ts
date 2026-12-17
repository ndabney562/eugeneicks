import { test, expect } from '../helpers/game';

test('@smoke 3D FPS mode boots cleanly and starts a shift', async ({ page }) => {
  await page.goto('./?mode=3d');
  await page.waitForFunction(() => Boolean((window as unknown as { fpsGame?: unknown }).fpsGame));
  await expect(page.locator('#fps-start-btn')).toBeVisible();
  await page.locator('#fps-start-btn').click();
  await expect(page.locator('.hud-copays')).toBeVisible();
});
