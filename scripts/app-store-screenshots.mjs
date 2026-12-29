/**
 * App Store screenshots: four landscape scenes of the 3D clinic at both required iPhone sizes and the 13" iPad size, drawn by
 * WebKit (the engine the app runs on) with that device's safe-area insets, so the HUD sits where it does on a device.
 *
 *   npm run build && node scripts/app-store-screenshots.mjs [scene ...]
 *
 * JPEGs land in output/app-store/<size>/ (git-ignored). Noah picks which go to App Store Connect.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { webkit } from '@playwright/test';
import { serveWeb } from './serve-web.mjs';

/** Points × scale = the pixel sizes App Store Connect asks for (docs/APP-STORE.md). Insets are the devices' landscape safe areas. */
const SIZES = [
  { name: '6.9in-2868x1320', width: 956, height: 440, scale: 3, insets: { left: 62, right: 62, bottom: 20 } },
  { name: '6.5in-2688x1242', width: 896, height: 414, scale: 3, insets: { left: 44, right: 44, bottom: 21 } },
  { name: '13in-ipad-2752x2064', width: 1376, height: 1032, scale: 2, insets: { left: 0, right: 0, bottom: 20 } },
];

const port = Number(process.env.SHOTS_PORT ?? 4183);
const server = await serveWeb({ port });
const base = `http://localhost:${port}/eugeneicks/`;
const only = process.argv.slice(2);

/** A returning player: every achievement earned (no unlock banner lands on a shot) and a career on the title. */
const ACHIEVEMENTS = [...readFileSync('src/data/achievements.ts', 'utf8').matchAll(/id: '([^']+)'/g)].map((m) => m[1]);
const CAREER = { bestRound: 14, bestScore: 18450, totalKills: 2476, totalShifts: 31, cmeCredits: 46 };

const settle = (page, ms) => page.waitForTimeout(ms);

/** Starts a shift as a player would (no test switches in the address), with copays for the price tags. */
async function startShift(page) {
  await page.goto(base);
  await page.locator('#fps-start-btn').click();
  await page.waitForFunction(() => window.__fpsDebug?.getState().mode === 'playing', null, { timeout: 60000 });
  await page.evaluate(() => window.__fpsDebug.addCopays(2400));
  await settle(page, 1500);
}

/** Stands Eugene at (x, z) facing `yaw`, with germs at [kind, metres ahead, metres to the right]. */
async function stage(page, { x, z, yaw, germs = [], rooms = [] }) {
  await page.evaluate(([x, z, yaw, germs, rooms]) => {
    const d = window.__fpsDebug;
    for (const room of rooms) d.unlockRoom(room);
    d.teleport(x, z, yaw, -0.04);
    for (const [kind, ahead, right] of germs) {
      d.spawnGerm(kind, x - Math.sin(yaw) * ahead + Math.cos(yaw) * right, z - Math.cos(yaw) * ahead - Math.sin(yaw) * right);
    }
  }, [x, z, yaw, germs, rooms]);
}

/** The waiting room, looking from the spawn toward reception. */
const RECEPTION = { x: 7.6, z: 23.2, yaw: -0.35 };

const SCENES = {
  async title(page) {
    await page.goto(base);
    await page.locator('#fps-start-btn').waitFor();
    await settle(page, 2500);
  },
  async wave(page) {
    await startShift(page);
    await stage(page, { ...RECEPTION, germs: [['basic', 4.5, -1.2], ['basic', 6, 1.4], ['sprinter', 5, 0.4], ['sneezer', 7.5, -0.6]] });
    await settle(page, 700);
  },
  async boss(page) {
    await startShift(page);
    // The round banner would show through the boss alert, and game time runs slow on a busy Mac: wait for it to go
    await page.waitForSelector('.hud-banner-wrap', { state: 'hidden', timeout: 60000 });
    await stage(page, { ...RECEPTION, germs: [['diamond', 5.5, 0]] });
    await settle(page, 2600);
  },
  async spray(page) {
    await startShift(page);
    await page.evaluate(() => window.__fpsDebug.giveWeapon('bleachSoaker', 1));
    await stage(page, { ...RECEPTION, germs: [['basic', 3.5, -0.5], ['sporePod', 4.5, 0.8], ['basic', 5.5, -1.4]] });
    await settle(page, 500);
    await page.mouse.move(page.viewportSize().width / 2, page.viewportSize().height / 2);
    await page.mouse.down();
    await settle(page, 450);
  },
};

const browser = await webkit.launch();
try {
  for (const size of SIZES) {
    const dir = `output/app-store/${size.name}`;
    mkdirSync(dir, { recursive: true });
    for (const [i, [name, setup]] of Object.entries(SCENES).entries()) {
      if (only.length && !only.includes(name)) continue;
      const context = await browser.newContext({
        viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale, isMobile: true, hasTouch: true,
      });
      await context.addInitScript(([achievements, career, insets]) => {
        localStorage.setItem('eugeneicks.achievements.v1', JSON.stringify(achievements));
        localStorage.setItem('eugeneicks_fps_stats_v1', JSON.stringify(career));
        const css = `#safe-area-probe{padding:0 ${insets.right}px ${insets.bottom}px ${insets.left}px !important}`;
        document.addEventListener('DOMContentLoaded', () => document.head.append(Object.assign(document.createElement('style'), { textContent: css })));
      }, [ACHIEVEMENTS, CAREER, size.insets]);
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await setup(page);
      // JPEG: App Store Connect turns away screenshots with an alpha channel, which PNG screenshots carry
      const file = `${dir}/${i + 1}-${name}.jpg`;
      await page.screenshot({ path: file, type: 'jpeg', quality: 92 });
      console.log(`${file}${errors.length ? `  (page errors: ${errors.join('; ')})` : ''}`);
      await context.close();
    }
  }
} finally {
  await browser.close();
  server.httpServer.close();
}
