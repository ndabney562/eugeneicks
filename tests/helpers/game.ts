import { test as base, expect, type Page } from '@playwright/test';

declare global {
  interface Window {
    // Phaser scenes expose private TS members at runtime. Tests inspect them without shipping test hooks.
    game: any;
    eugeneicksNative: any;
    __native: any[];
  }
}

export const test = base.extend<{ cleanRuntime: void }>({
  cleanRuntime: [async ({ page }, use, testInfo) => {
    const errors: string[] = [];
    // Never post test scores to the live leaderboard; tests that need one pass ?leaderboard=<mock url>
    await page.addInitScript(() => {
      (window as any).__LEADERBOARD_API_URL__ = 'off';
      (window as any).__FORCE_2D__ = true;
    });
    page.on('pageerror', (error) => errors.push(error.stack ?? error.message));
    page.on('console', (message) => {
      const offlineProbe = testInfo.annotations.some((a) => a.type === 'offline') && (
        /^Failed to load resource:/.test(message.text()) && /\/version\.json(\?|$)/.test(message.location().url)
        || /Failed to load resource:.*(ERR_INTERNET_DISCONNECTED|ERR_EMPTY_RESPONSE|Internet connection appears to be offline|network connection was lost|server unexpectedly dropped|Connection terminated unexpectedly|WebKit encountered an internal error)/i.test(message.text())
      );
      if (message.type() === 'error' && !offlineProbe) errors.push(message.text());
    });
    page.on('requestfailed', (request) => {
      const failureText = request.failure()?.errorText || '';
      const isOffline = testInfo.annotations.some((a) => a.type === 'offline');
      const expectedProbe = isOffline && (
        new URL(request.url()).pathname.endsWith('/version.json')
        || /Connection terminated unexpectedly|WebKit encountered an internal error|ERR_INTERNET_DISCONNECTED|network connection was lost|server unexpectedly dropped/i.test(failureText)
      );
      if (!expectedProbe) errors.push(`${failureText} ${request.url()}`);
    });
    page.on('response', (response) => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
    await use();
    await testInfo.attach('runtime-errors', { body: JSON.stringify(errors, null, 2), contentType: 'application/json' });
    expect(errors, 'runtime exceptions, console errors and HTTP failures').toEqual([]);
  }, { auto: true }],
});
export { expect };

export async function active(page: Page, scene: string) {
  await page.waitForFunction((key) => window.game?.scene?.isActive(key), scene);
}
export async function boot(page: Page, query = '?god&seed=123') {
  await page.goto(`./${query}`);
  await active(page, 'Title');
}
export async function start(page: Page, query?: string) {
  await boot(page, query);
  await tapObject(page, 'Title', 'tap');
  await active(page, 'Hud');
}
/** Taps a game object of a scene by property name (a dotted path reaches into components, e.g. `topHeader.settingsButton`). */
export async function tapObject(page: Page, scene: string, property: string, { drawn = true } = {}) {
  // Phaser picks what was tapped from the last frame it drew: a tap on a menu that isn't drawn yet is lost.
  // `drawn: false` taps at once, for a test about exactly that.
  if (drawn) await page.evaluate(() => new Promise<void>((done) => window.game.events.once('postrender', () => done())));
  const point = await page.evaluate(([key, field]) => {
    const object = field.split('.').reduce((o: any, k: string) => o[k], window.game.scene.getScene(key));
    const box = window.game.canvas.getBoundingClientRect();
    const bounds = object.getBounds();
    const isPortrait = document.body.classList.contains('portrait');
    if (isPortrait) {
      const kw = box.height / window.game.scale.width;
      const kh = box.width / window.game.scale.height;
      return {
        x: box.right - bounds.centerY * kh,
        y: box.top + bounds.centerX * kw,
      };
    }
    const scale = box.width / window.game.scale.width;
    return { x: box.left + bounds.centerX * scale, y: box.top + bounds.centerY * scale };
  }, [scene, property]);
  await page.touchscreen.tap(point.x, point.y);
}
