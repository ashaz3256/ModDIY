// Step 8: the thumbnail, the front, side and rear pictures, and one with every part in its own colour. Drawn by the same
// 3D engine the app uses, in a hidden browser, so a picture that looks wrong here would look wrong there.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { writeSafe } from './store.mjs';

export const PICTURES = ['thumb.webp', 'front.webp', 'side.webp', 'rear.webp'];
// The graphics card through Vulkan when there is one (a second or two a car), or drawn by the processor when there is not
// (about a minute). Not Chrome's usual OpenGL route: on NVIDIA it gave pictures with parts missing, different every time.
const CARD = ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-features=Vulkan'], PROCESSOR = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

export async function openBrowser() {
  const { chromium } = await import('playwright'), chrome = ['/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
  for (const args of [CARD, PROCESSOR]) {
    // the browser's own sandbox stays on: these models come from strangers
    const browser = await chromium.launch({ ...(chrome ? { executablePath: chrome } : {}), args, chromiumSandbox: true }), page = await browser.newPage();
    const draws = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2')).catch(() => false); await page.close();
    if (draws) return browser; await browser.close();
  }
  throw new Error('This computer could not open a browser that draws 3D.');
}
const bytes = (url) => Buffer.from(url.split(',')[1], 'base64');

// base: the review server's address. hide: badges and plates to leave out. parts: { part: [piece names] } for the coloured one.
// check: also draw the phone version and say how different it looks (0 to 100, the share of dots that visibly changed)
export async function takePictures({ base, uid, dir, sharp, browser, hide = [], parts = null, check = false }) {
  const page = await browser.newPage({ viewport: { width: 900, height: 560 }, reducedMotion: 'reduce' }), errors = [];
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'warning' && /^\[[a-z0-9]/i.test(m.text())) errors.push(m.text()); });
  await page.route((u) => u.origin !== base, (r) => r.abort());                     // the drawing needs nothing from outside
  try {
    await page.goto(base + '/preview', { waitUntil: 'commit' }); await page.waitForFunction(() => window.cars, null, { timeout: 60000 });
    await page.evaluate(([u, h]) => window.cars.open(u, 'high.glb', h), [uid, hide]);
    const shot = async (view, w, h) => bytes(await page.evaluate((a) => window.cars.shot(...a), [view, w, h])), save = async (name, png, w) => writeSafe(join(dir, name), await sharp(png).resize(w).webp({ quality: 82 }).toBuffer());
    const front34 = await shot('front34', 1280, 800), rear34 = await shot('rear34', 1280, 800);
    await save('thumb.webp', front34, 640); await save('corner.webp', rear34, 1000);
    await save('front.webp', await shot('front', 1280, 800), 1000); await save('side.webp', await shot('side', 1280, 640), 1000); await save('rear.webp', await shot('rear', 1280, 800), 1000);
    if (parts) { await page.evaluate((p) => window.cars.paintParts(p), parts); await save('parts.webp', await shot('front34', 1280, 800), 1000); await save('parts-rear.webp', await shot('rear34', 1280, 800), 1000); }
    let looks = null;
    if (check) {
      await page.evaluate(([u, h]) => window.cars.open(u, 'mobile.glb', h), [uid, hide]);
      looks = 0; for (const [view, was] of [['front34', front34], ['rear34', rear34]]) looks = Math.max(looks, await changed(sharp, was, await shot(view, 1280, 800)));
      await save('mobile.webp', await shot('front34', 1280, 800), 1000);
    }
    return { errors, looks };
  } finally { await page.close(); }
}
// share of the car's dots that a person could see had changed, in 100
export async function changed(sharp, a, b) {
  const px = async (png) => sharp(png).resize(640).blur(0.6).removeAlpha().raw().toBuffer(), A = await px(a), B = await px(b); let car = 0, off = 0;
  for (let i = 0; i < A.length; i += 3) { const bg = Math.abs(A[i] - 233) + Math.abs(A[i + 1] - 235) + Math.abs(A[i + 2] - 238) < 12; if (!bg) car++; if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) > 90) off++; }
  return +(off / Math.max(1, car) * 100).toFixed(1);
}
