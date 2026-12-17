import { chromium } from '@playwright/test';
import { serveWeb } from './serve-web.mjs';

const port = Number(process.env.FPS_PORT ?? 4189);
const server = await serveWeb({ port });
const target = ['http:', '', `localhost:${port}`, 'eugeneicks', ''].join('/');

const browser = await chromium.launch({
  headless: true,
  args: [
    '--single-process',
    '--no-zygote',
    '--no-sandbox',
    '--use-angle=swiftshader-webgl',
    '--enable-unsafe-swiftshader',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
  ],
});

const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});

try {
  await page.goto(target, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1600);
  await page.screenshot({ path: 'fps-title.png' });

  await page.click('#fps-start-btn');
  await page.waitForTimeout(2400);
  await page.screenshot({ path: 'fps-gameplay.png' });

  await page.keyboard.press('Digit2');
  await page.waitForTimeout(350);
  await page.mouse.down({ button: 'left' });
  await page.waitForTimeout(450);
  await page.screenshot({ path: 'fps-bleach.png' });
  await page.mouse.up({ button: 'left' });

  console.log('VISUAL_ERRORS:', errors.length ? errors : 'NONE');
} finally {
  await browser.close();
  server.httpServer.close();
}
