// End-to-end smoke test in a real browser, phone and desktop sizes. No paid calls, no network keys.
//   npm run test:e2e            (needs Chromium: `npx playwright install chromium`, or set BROWSER_EXECUTABLE)
//
// Sign-in is mocked: SUPABASE_URL points at a tiny local server, and the supabase-js script that auth.js loads from
// public/vendor is replaced by a small stand-in. The scan is given four photos and a saved answer (no vision call).
// three.js is served from /vendor, so the studio needs no network either.
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { memoryCommunityStore } from '../lib/community.mjs';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';
import { mockLookup } from '../lib/scan/reg.mjs';
import { golfScan, scanPhotos } from './golf-photos.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync(join(ROOT, '.playwright-browsers'))) process.env.PLAYWRIGHT_BROWSERS_PATH = join(ROOT, '.playwright-browsers');
const { chromium } = await import('playwright');

const listen = (srv) => new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok('http://127.0.0.1:' + srv.address().port)));

// ---- mock Supabase (server side: token check and REST) ----
const builds = [], posts = [];
const mock = createServer((req, res) => {
  if (req.method === 'POST') posts.push(req.url);
  res.setHeader('content-type', 'application/json');
  if (req.url.startsWith('/auth/v1/user')) {
    if (/Bearer e2e-token/.test(req.headers.authorization || '')) return res.end(JSON.stringify({ id: 'u1', email: 'e2e@example.com' }));
    if (/Bearer e2e-owner/.test(req.headers.authorization || '')) return res.end(JSON.stringify({ id: 'u0', email: 'owner@example.com', email_confirmed_at: '2026-01-01T00:00:00Z' }));
    res.statusCode = 401; return res.end('{}');
  }
  if (req.url.startsWith('/rest/v1/builds')) {
    if (req.method === 'POST') {
      let raw = ''; req.on('data', (c) => raw += c);
      return req.on('end', () => { const b = JSON.parse(raw || '{}'); const r = { id: crypto.randomUUID(), build: b.build, created_at: new Date().toISOString() }; builds.push(r); res.statusCode = 201; res.end(JSON.stringify([r])); });
    }
    const id = /id=eq\.([0-9a-f-]+)/.exec(req.url)?.[1];
    return res.end(JSON.stringify(id ? builds.filter((b) => b.id === id) : builds));
  }
  if (req.method === 'GET') return res.end('[]');
  req.resume(); res.statusCode = 201; res.end('[]');
});
const mockUrl = await listen(mock);
process.env.SUPABASE_URL = mockUrl;
process.env.SUPABASE_ANON_KEY = 'e2e-anon';
process.env.OWNER_EMAILS = 'owner@example.com';
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

// three cars already up on /hot, so there is something to vote on
const community = memoryCommunityStore(), PHOTO = 'data:image/jpeg;base64,' + readFileSync(join(ROOT, 'test/fixtures/golf/golf-front.jpg')).toString('base64');
for (const car of ['Ford Fiesta', 'Honda Civic', 'Mazda MX-5']) await community.insert('someone-else', { car, car_key: car.toLowerCase(), title: null, picks: { picks: {}, custom: {}, finish: {}, contest: { kind: 'real' } }, image: PHOTO });

const app = createApp(await readCatalogue(), { communityStore: community, cacheDir: join(ROOT, '.pitlane-cache-e2e'), regLookup: mockLookup() });
const base = await listen(app);

// ---- stand-in for supabase-js (browser side) ----
const STUB = `
const KEY = 'e2e.session';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
const listeners = [];
const session = (email, name) => ({ access_token: 'e2e-token', user: { id: 'u1', email, user_metadata: { name } } });
const set = (s, ev) => { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); listeners.forEach(f => f(ev, s)); };
const table = () => { const t = { upsert: async () => ({ error: null }), update: () => t, eq: async () => ({ error: null }), select: () => t, order: () => t, limit: async () => ({ data: [], error: null }), then: (ok) => ok({ data: [], error: null }) }; return t; };
export const createClient = () => ({
  auth: {
    getSession: async () => ({ data: { session: read() } }),
    signUp: async ({ email, options }) => { const s = session(email, options?.data?.name); set(s, 'SIGNED_IN'); return { data: { user: s.user, session: s }, error: null }; },
    signInWithPassword: async ({ email }) => { const s = session(email, 'E2E'); set(s, 'SIGNED_IN'); return { data: { user: s.user, session: s }, error: null }; },
    signOut: async () => { set(null, 'SIGNED_OUT'); return { error: null }; },
    onAuthStateChange: (f) => { listeners.push(f); return { data: { subscription: { unsubscribe() {} } } }; },
    resetPasswordForEmail: async () => ({ error: null }),
    updateUser: async () => ({ data: { user: read()?.user }, error: null }),
  },
  from: table,
});
`;

const executablePath = process.env.BROWSER_EXECUTABLE || (existsSync('/usr/bin/google-chrome') && !existsSync(join(ROOT, '.playwright-browsers')) ? '/usr/bin/google-chrome' : undefined);
// say how to draw 3D: left to choose, Chrome took 32 s to load the studio on one machine and 7 s with this
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

const failures = [];
const ONLY = process.argv.find((a) => a.startsWith('--size='))?.slice(7);
// --part=pages (the MOT report, car pages and forms), --part=3d (login, scan, studio, community) or --part=build (the photo
// page and voting, then a studio build by number plate, its cost and sharing) runs a third of the steps, so they can run side by side.
// With no --part, everything runs.
const PART = process.argv.find((a) => a.startsWith('--part='))?.slice(7), PAGES = /^(home|a car page|public request-car form|privacy)/,
  BUILD = /^(see a mod|how hot|drag race|warm-up timer|car profile|studio: number plate|studio: build cost)/, partOf = (name) => (PAGES.test(name) ? 'pages' : BUILD.test(name) ? 'build' : '3d');
if (PART && !['pages', '3d', 'build'].includes(PART)) throw new Error('--part is pages, 3d or build');
const ran = [];
const SIZES = { phone: { width: 390, height: 844, isMobile: true, hasTouch: true }, desktop: { width: 1280, height: 800 } };

async function newPage(size) {
  const ctx = await browser.newContext({ viewport: { width: SIZES[size].width, height: SIZES[size].height }, isMobile: SIZES[size].isMobile, hasTouch: SIZES[size].hasTouch, reducedMotion: 'reduce' });
  await ctx.route(/\/vendor\/supabase\/supabase\.js/, (r) => r.fulfill({ contentType: 'text/javascript', body: STUB }));
  ctx.setDefaultTimeout(12000);
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push('page error: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) page.errors.push('console: ' + m.text()); });
  page.on('response', (r) => { if (r.status() >= 500 && r.url().startsWith(base)) page.errors.push(r.status() + ' ' + r.url()); });
  return page;
}
// visible controls with no accessible name (a label, aria-label or text)
const unnamed = (page, root = 'body') => page.evaluate((root) => [...document.querySelector(root).querySelectorAll('button, a[href], input, select, textarea, [role=tab], [role=slider]')]
  .filter((el) => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 && !el.closest('[hidden]') && getComputedStyle(el).visibility !== 'hidden'; })
  .filter((el) => !(el.getAttribute('aria-label') || (el.id && document.querySelector(`label[for="${el.id}"]`)) || el.closest('label') || el.textContent.trim() || el.getAttribute('title')))
  .map((el) => el.outerHTML.slice(0, 80)), root);
const horizontalScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function journey(size) {
  const page = await newPage(size), step = async (name, fn) => {
    if (PART && PART !== partOf(name)) return;
    const t = Date.now();
    try { await fn(); } catch (e) { failures.push(`[${size}] ${name}: ${e.message.split('\n')[0]}`); }
    ran.push(`${((Date.now() - t) / 1000).toFixed(1)}s ${size} ${name.slice(0, 60)}`);
  };
  const go = (path) => page.goto(base + path, { waitUntil: 'domcontentloaded' });

  await step('home', async () => {
    await go('/');
    await page.waitForSelector('h1');
    if (await horizontalScroll(page) > 1) throw new Error('home scrolls sideways');
  });
  await step('home: a number plate leads to the MOT report, which survives a reload and never shows the plate in the address', async () => {
    await go('/');
    await page.fill('#reg', 'CA64 ACT');
    await page.click('#plate button');
    await page.waitForSelector('#report:not([hidden])');
    if (/CA64|ACT/i.test(page.url())) throw new Error('the plate is in the address: ' + page.url());
    await page.click('[data-model="500"]');
    await page.waitForFunction(() => /Fiat 500/.test(document.querySelector('#carName').textContent));
    await page.check('[data-tick] >> nth=0');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#report:not([hidden])');
    if (!/Fiat 500/.test(await page.textContent('#carName')) || !/^1 of 8/.test(await page.textContent('#doneText'))) throw new Error('the report was lost on reload');
    const bad = await unnamed(page); if (bad.length) throw new Error('no accessible name: ' + bad.join(' '));
    if (await horizontalScroll(page) > 1) throw new Error('the report scrolls sideways');
  });
  await step('a car page and the ranking', async () => {
    await go('/mot/ranking');
    await page.fill('#find', 'fiesta');
    await page.click('a[href="/mot/ford-fiesta"]:visible');
    await page.waitForSelector('.dots');
    if (await horizontalScroll(page) > 1) throw new Error('the car page scrolls sideways');
  });
  await step('scan asks for login when signed out', async () => {
    await go('/scan');
    await page.waitForURL(/\/login\?next=/, { timeout: 8000 });
  });
  await step('sign up', async () => {
    await go('/login');
    await page.click('#tabSignup');
    await page.fill('#name', 'E2E Driver');
    await page.fill('#email', 'e2e@example.com');
    await page.fill('#password', 'correct-horse-1');
    await page.click('#submit');
    await page.waitForFunction(() => !!localStorage.getItem('e2e.session'), null, { polling: 250, timeout: 8000 });
  });
  await step('log out and log in', async () => {
    await page.evaluate(() => localStorage.removeItem('e2e.session'));
    await go('/login');
    await page.fill('#email', 'e2e@example.com');
    await page.fill('#password', 'correct-horse-1');
    await page.click('#submit');
    await page.waitForFunction(() => !!localStorage.getItem('e2e.session'), null, { polling: 250, timeout: 8000 });
  });
  await step('scan with four photos', async () => {
    // a stand-in for the paid scan; the people check's download is skipped
    const sent = []; await page.route('**/api/scan/analyse', (r) => { sent.push(r.request().postDataJSON()); return r.fulfill({ json: golfScan() }); }); await page.route(/mediapipe/, (r) => r.abort());
    await go('/scan');
    await page.fill('#carName', 'VW Golf Mk6'); await page.setInputFiles('#pick', scanPhotos());
    const say = () => page.evaluate(() => ['#err', '#cErr', '#cStatus'].map((s) => document.querySelector(s)?.textContent.trim()).filter(Boolean).join(' / '));
    await page.waitForFunction(() => !document.querySelector('#analyse').disabled, null, { polling: 250, timeout: 20000 }).catch(async () => { throw new Error('photos not taken: ' + await say()); });
    await page.click('#analyse');
    await page.waitForSelector('#cBody .field', { timeout: 15000 }).catch(async () => { throw new Error('confirm screen not shown: ' + await say()); });
    // the check panel is a dialog that takes focus, and every control in it has a name
    if (await page.evaluate(() => document.querySelector('#confirm').getAttribute('role')) !== 'dialog') throw new Error('check panel is not a dialog');
    if (!await page.evaluate(() => document.querySelector('#confirm').contains(document.activeElement))) throw new Error('focus did not move into the check panel');
    if (sent.length !== 1 || sent[0].carName !== 'VW Golf Mk6' || Object.values(sent[0].photos).filter((x) => /^data:image\/jpeg;base64,/.test(x)).length !== 4) throw new Error('the scan was not sent the name and four photos, once');
    const nameless = await unnamed(page, '#confirm');
    if (nameless.length) throw new Error('unnamed controls in the check panel: ' + nameless.join(' | '));
    // the user confirms each item the scan was unsure of
    for (let i = 0; i < 10 && await page.isDisabled('#cSave'); i++) {
      const ok = await page.$('#cBody [data-ok]');
      if (!ok) break;
      await ok.click();
    }
    if (await page.isDisabled('#cSave')) throw new Error('save still disabled after confirming: ' + await say());
    if (await horizontalScroll(page) > 1) throw new Error('scan scrolls sideways');
    await page.click('#cSave');
    await page.waitForURL(/\/studio\?prepared=1/, { timeout: 10000 }).catch(async () => { throw new Error('save did not open the studio: ' + await say()); });
    await page.unroute('**/api/scan/analyse'); await page.unroute(/mediapipe/);
  });
  await step('request a car from the scan', async () => {
    await go('/scan');
    const namelessScan = await unnamed(page);
    if (namelessScan.length) throw new Error('unnamed controls on /scan: ' + namelessScan.join(' | '));
    await page.click('#reqOpen');
    // Escape closes the request dialog and focus goes back to the button that opened it
    await page.keyboard.press('Escape');
    if (!await page.isHidden('#request') || await page.evaluate(() => document.activeElement?.id) !== 'reqOpen') throw new Error('Escape did not close the request dialog back to its button');
    await page.click('#reqOpen');
    await page.fill('#rqMake', 'Ford');
    await page.fill('#rqModel', 'Focus');
    await page.click('#rqSend');
    await page.waitForFunction(() => /Thanks|noted/.test(document.querySelector('#rqOut').textContent), null, { polling: 250, timeout: 8000 });
    // one table for every car request (docs/CAR_REQUESTS.md)
    if (!posts.some((u) => u.startsWith('/rest/v1/car_requests?on_conflict=car_key,user_id'))) throw new Error('scan request did not reach car_requests: ' + posts.join(', '));
  });
  await step('studio: add a mod and the finder link', async () => {
    await go('/studio');
    // the chips are redrawn once the 3D car has loaded: wait for it (local test hook) so the click is not lost
    await page.waitForFunction(() => window.__test?.ready, null, { polling: 250, timeout: 45000 });
    await page.evaluate(() => window.__test.ready);
    await page.waitForSelector('#opts .chip:nth-child(2)', { timeout: 45000 });
    // reduced motion (every e2e page asks for it): the car does not orbit on its own
    if ((await page.evaluate(() => window.__test.info())).orbit) throw new Error('the car still orbits with reduced motion on');
    // phones: the build sheet and the credits link never sit on top of the mod category tabs
    if (size === 'phone') {
      const clash = await page.evaluate(() => {
        const box = (el) => el && !el.hidden && getComputedStyle(el).display !== 'none' ? el.getBoundingClientRect() : null;
        const hit = (a, b) => a && b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        const cats = box(document.querySelector('#cats'));
        const at = (s) => { const r = box(document.querySelector(s)); return r ? s + ' ' + Math.round(r.top) + '-' + Math.round(r.bottom) : s + ' hidden'; };
        return { clash: ['.sheet', '#mCredit', '#credit'].filter((s) => hit(box(document.querySelector(s)), cats)), where: ['#cats', '.sheet', '#mCredit'].map(at).join(', ') };
      });
      if (process.env.E2E_SHOTS) await page.screenshot({ path: process.env.E2E_SHOTS + '/studio-phone.png' });
      if (clash.clash.length) throw new Error('on a phone these cover the mod tabs: ' + clash.clash.join(', ') + ' (' + clash.where + ')');
      if (!(await page.$eval('#mCredit', (el) => !el.hidden && getComputedStyle(el).display !== 'none'))) throw new Error('no credits link on a phone');
    }
    const namelessStudio = await unnamed(page);
    if (namelessStudio.length) throw new Error('unnamed controls on /studio: ' + namelessStudio.join(' | '));
    // the category tabs answer the arrow keys
    const firstTab = await page.$eval('#cats [aria-selected=true]', (el) => el.textContent);
    await page.$eval('#cats [aria-selected=true]', (el) => el.focus());
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction((t) => document.querySelector('#cats [aria-selected=true]')?.textContent !== t && document.activeElement?.getAttribute('role') === 'tab', firstTab, { polling: 250, timeout: 30000 });
    await page.keyboard.press('ArrowLeft');
    await page.waitForFunction((t) => document.querySelector('#cats [aria-selected=true]')?.textContent === t, firstTab, { polling: 250, timeout: 30000 });
    // Headless Chromium draws the 3D car with software WebGL, which keeps the page busy: Playwright's "stable" check
    // can time out, so click through the DOM (the same onclick a tap runs) and allow longer waits.
    await page.$eval('#opts .chip:nth-child(2)', (el) => el.click());
    await page.waitForFunction(() => /1 mod/.test(document.querySelector('#count').textContent), null, { polling: 250, timeout: 30000 });
    await page.waitForFunction(() => !document.querySelector('#cta').hidden, null, { polling: 250, timeout: 30000 });
    const href = await page.getAttribute('#cta', 'href');
    if (!/\/build\?/.test(href)) throw new Error('finder link is ' + href);
    // the resale line under the build sheet, then share the build to the community feed (signed in from the steps above)
    await page.waitForFunction(() => /Resale:/.test(document.querySelector('#resaleSum').textContent), null, { polling: 250, timeout: 15000 });
    await page.$eval('#share', (el) => el.click());
    await page.waitForSelector('#shareDlg:not([hidden])');
    const namelessShare = await unnamed(page, '#shareDlg');
    if (namelessShare.length) throw new Error('unnamed controls in the share dialog: ' + namelessShare.join(' | '));
    await page.fill('#sCar', 'VW Golf Mk6');
    await page.fill('#sName', 'E2E build ' + size);
    await page.$eval('#sGo', (el) => el.click());
    await page.waitForSelector('#sDone:not([hidden])', { timeout: 20000 }).catch(async () => { throw new Error('share failed: ' + await page.textContent('#sErr')); });
    await page.keyboard.press('Escape');
    // MOT and legal check (public/road-legal.js): a line under the options, and the whole build in a dialog
    await page.waitForFunction(() => !document.querySelector('#extraRow').hidden && /MOT and legal/.test(document.querySelector('#legalSum').textContent) && document.querySelector('#law .z'), null, { polling: 250, timeout: 30000 });
    await page.$eval('#legalBtn', (el) => el.click());
    await page.waitForFunction(() => !document.querySelector('#legalDlg').hidden && document.activeElement?.id === 'lClose' && document.querySelectorAll('#lBody .rule').length === 1 && /not legal advice/.test(document.querySelector('#lBody').textContent), null, { polling: 250, timeout: 15000 })
      .catch(() => { throw new Error('the MOT check dialog did not open with one mod and the disclaimer'); });
    const namelessLegal = await unnamed(page, '#legalDlg');
    if (namelessLegal.length) throw new Error('unnamed controls in the MOT check: ' + namelessLegal.join(' | '));
    if (!(await page.$$eval('#lBody a[href^="https://www.gov.uk/"], #lBody a[href^="https://www.legislation.gov.uk/"]', (a) => a.length))) throw new Error('the MOT check cites no official source');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelector('#legalDlg').hidden, null, { polling: 250, timeout: 8000 });
    // fitting quotes: the form sends the build, the car and a postcode (docs/QUOTES.md)
    await page.$eval('#quoteBtn', (el) => el.click());
    await page.waitForFunction(() => !document.querySelector('#quoteDlg').hidden && document.querySelectorAll('#qMods li').length === 1, null, { polling: 250, timeout: 15000 });
    const namelessQuote = await unnamed(page, '#quoteDlg');
    if (namelessQuote.length) throw new Error('unnamed controls in the quote form: ' + namelessQuote.join(' | '));
    await page.fill('#qCar', 'Ford Fiesta 2017');
    await page.fill('#qPostcode', 'm1 1ae');
    await page.fill('#qName', 'E2E Driver');
    await page.fill('#qEmail', 'e2e@example.com');
    await page.waitForTimeout(3100);   // a form sent within three seconds of opening is treated as a script
    await page.$eval('#qSend', (el) => el.click());
    await page.waitForFunction(() => document.querySelector('[data-for="contact_ok"]').textContent.length > 0, null, { polling: 250, timeout: 8000 })
      .catch(() => { throw new Error('sending without the consent tick did not say so'); });
    await page.$eval('#qOk', (el) => el.click());
    await page.$eval('#qSend', (el) => el.click());
    await page.waitForFunction(() => !document.querySelector('#qDone').hidden && /M1 1AE/.test(document.querySelector('#qDoneText').textContent), null, { polling: 250, timeout: 10000 })
      .catch(async () => { throw new Error('quote request did not finish: ' + await page.textContent('#qErr')); });
    if (!posts.some((u) => u.startsWith('/rest/v1/quote_requests'))) throw new Error('quote request did not reach quote_requests: ' + posts.join(', '));
    await page.$eval('#qDoneClose', (el) => el.click());
    await go(href);
    await page.waitForSelector('body');
    if (await horizontalScroll(page) > 1) throw new Error('finder scrolls sideways');
  });
  await step('see a mod on a photo: ask, picture, change it, go back for free, then the build plan', async () => {
    // a stand-in for the paid picture; the people check's download is skipped
    const fake = 'data:image/jpeg;base64,' + readFileSync(join(ROOT, 'test/fixtures/golf/golf-right.jpg')).toString('base64'), sent = [];
    await page.route('**/api/preview', (r) => { sent.push(r.request().postDataJSON()); return r.fulfill({ json: { image: fake } }); });
    await page.route(/mediapipe/, (r) => r.abort());
    try {
      await go('/');
      await page.fill('#want', 'bronze wheels and lowered'); await page.click('#modask button');
      await page.waitForURL(/\/garage/); await page.waitForFunction(() => document.querySelectorAll('#picked .chip').length === 2);
      if (/bronze/i.test(page.url())) throw new Error('what was asked is in the address');
      await page.setInputFiles('#pick', join(ROOT, 'test/fixtures/golf/golf-left.jpg')); await page.waitForSelector('#before:not([hidden])');
      await page.click('#go'); await page.waitForSelector('#after:not([hidden])');
      if (sent[0].mods.join() !== 'wheels_bronze,lowered') throw new Error('asked for ' + sent[0].mods);
      await page.fill('#ask', 'make the wheels gold'); await page.press('#ask', 'Enter'); await page.click('#go');
      await page.waitForFunction(() => document.querySelectorAll('#shots button').length === 2);
      await page.click('#shots button >> nth=0');
      if (sent.length !== 2) throw new Error('going back to an earlier picture was charged again');
      await page.click('#shots button >> nth=1');
      const nameless = await unnamed(page); if (nameless.length) throw new Error('unnamed controls: ' + nameless.join(' | '));
      if (await horizontalScroll(page) > 1) throw new Error('the photo page scrolls sideways');
      // share it: the picture is made on the device, and the link has the mods and not the photo
      await page.click('#share'); await page.waitForFunction(() => !document.querySelector('#shareGo').disabled);
      if (await page.evaluate(() => { const c = document.querySelector('#shareShow'); return c.width + 'x' + c.height; }) !== '1080x1920') throw new Error('the share picture is the wrong size');
      const boxed = await unnamed(page, '#shareBox'); if (boxed.length) throw new Error('unnamed controls in the share box: ' + boxed.join(' | '));
      await page.evaluate(() => { navigator.canShare = () => true; navigator.share = async (x) => { window.gotShared = [x.files[0].type, x.text]; }; }); await page.click('#shareGo'); await page.waitForFunction(() => window.gotShared);
      const [type, words] = await page.evaluate(() => window.gotShared);
      if (type !== 'image/jpeg' || !/\/garage\?mods=[a-z0-9_%:.-]+&ref=share$/i.test(words)) throw new Error('shared ' + type + ' with: ' + words);
      await page.click('#shareClose');
      // and on to the build plan: nothing typed twice, and the photo left behind
      await page.fill('#car', 'VW Golf Mk6'); await page.click('#plan'); await page.waitForURL(/\/plan\?car=VW\+Golf\+Mk6&mods=/); await page.waitForSelector('.step');
      const order = await page.$$eval('.step h3', (l) => l.map((h) => h.textContent.trim().replace(/\s+/g, ' ')).join('|'));
      if (order !== '1 Lowered suspension|2 Gold wheels') throw new Error('the plan says ' + order);
      if (/data:image|blob:/.test(await page.content())) throw new Error('the photo is in the plan');
      await page.click('#save'); await page.selectOption('#xp', 'lots'); await page.click('#setup button'); await page.waitForURL(/xp=lots/); await page.click('.step:nth-of-type(1) [data-fit]');
      if (await page.inputValue('#qCar') !== 'VW Golf Mk6' || await page.locator('[data-job]:checked').count() < 1) throw new Error('the fitter form does not know the car or the job');
      const plain = await unnamed(page); if (plain.length) throw new Error('unnamed controls on the plan: ' + plain.join(' | '));
      if (await horizontalScroll(page) > 1) throw new Error('the plan scrolls sideways');
      await page.click('#change'); await page.waitForURL(/\/garage/); await page.waitForFunction(() => document.querySelectorAll('#picked .chip').length === 2);
      if (!await page.isVisible('#after')) throw new Error('going back to change the mods lost the picture');
    } finally { await page.unroute('**/api/preview'); await page.unroute(/mediapipe/); }
  });
  await step('how hot is your car: vote before logging in, then log in, cover the plate and enter', async () => {
    const p = await newPage(size);
    try {
      await p.route(/mediapipe/, (r) => r.abort());
      await p.goto(base + '/hot', { waitUntil: 'domcontentloaded' }); await p.waitForSelector('.duel .car:nth-child(2)');
      if (await horizontalScroll(p) > 1) throw new Error('/hot scrolls sideways');
      await p.click('.duel .car >> nth=0'); await p.waitForSelector('#count:not([hidden])');
      if (!/your 1 vote count/.test(await p.textContent('#count'))) throw new Error('says: ' + await p.textContent('#count'));
      if (await p.isVisible('#form')) throw new Error('the entry form is open to someone with no account');
      await p.evaluate(() => localStorage.setItem('e2e.session', JSON.stringify({ access_token: 'e2e-token', user: { id: 'u1', email: 'e2e@example.com', user_metadata: { name: 'E2E' } } })));
      await p.reload({ waitUntil: 'domcontentloaded' }); await p.waitForFunction(() => /vote now counts/.test(document.querySelector('#say').textContent));
      const nameless = await unnamed(p); if (nameless.length) throw new Error('unnamed controls on /hot: ' + nameless.join(' | '));
      await p.fill('#car', 'VW Golf ' + size); await p.setInputFiles('#file', join(ROOT, 'test/fixtures/golf/golf-front.jpg')); await p.waitForSelector('#editor:not([hidden])');
      await p.check('#own'); await p.click('#send');
      if (!/number plate/.test(await p.textContent('#formSay'))) throw new Error('it let a photo through with no plate check');
      await p.locator('#pic').scrollIntoViewIfNeeded();
      const b = await p.locator('#pic').boundingBox(), y = Math.max(b.y, 80) + 60;
      await p.mouse.move(b.x + b.width * 0.3, y); await p.mouse.down(); await p.mouse.move(b.x + b.width * 0.7, y + 50, { steps: 4 }); await p.mouse.up();
      await p.click('#send'); await p.waitForFunction(() => /^Sent/.test(document.querySelector('#formSay').textContent));
      await p.waitForFunction(() => /Waiting for us to check it/.test(document.querySelector('#mineList').textContent));
      if (p.errors.length) throw new Error(p.errors[0]);
    } finally { await p.context().close(); }
  });
  await step('drag race: too soon, then a full run and a time to share', async () => {
    const p = await newPage(size);
    try {
      await p.goto(base + '/race?t=60000&car=Ford%20Fiesta', { waitUntil: 'domcontentloaded' });
      await p.waitForFunction(() => /Beat 60\.000/.test(document.querySelector('#head').textContent));
      if (await horizontalScroll(p) > 1) throw new Error('/race scrolls sideways');
      await p.focus('#hit'); await p.keyboard.press('Space'); await p.keyboard.press('Space');
      await p.waitForFunction(() => /Too soon/.test(document.querySelector('#msg').textContent));
      await p.keyboard.press('Space'); await p.waitForFunction(() => document.querySelector('#hit').textContent === 'GO', null, { timeout: 8000 }); await p.keyboard.press('Space');
      // change up whenever the needle is in the green
      await p.evaluate(() => new Promise((ok) => { const hit = document.querySelector('#hit'), t = setInterval(() => { if (!document.querySelector('#result').hidden) { clearInterval(t); ok(); } else if (parseFloat(document.querySelector('#needle').style.width) >= 85 && hit.textContent === 'Change gear') hit.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })); }, 8); }));
      const time = parseFloat(await p.textContent('#time')); if (!(time > 11.6 && time < 20)) throw new Error('time: ' + time);
      if (!/You beat Ford Fiesta/.test(await p.textContent('#verdict'))) throw new Error(await p.textContent('#verdict'));
      if (p.errors.length) throw new Error(p.errors[0]);
    } finally { await p.context().close(); }
  });
  await step('warm-up timer: a plate, sitting, setting off, warm, and a reload in the middle', async () => {
    const p = await newPage(size);
    try {
      await p.clock.install({ time: new Date('2027-01-10T08:00:00Z') });
      await p.goto(base + '/warm-up', { waitUntil: 'domcontentloaded' }); await p.waitForSelector('#regForm:not([hidden])');
      if (await horizontalScroll(p) > 1) throw new Error('/warm-up scrolls sideways');
      const nameless = await unnamed(p); if (nameless.length) throw new Error('unnamed controls on /warm-up: ' + nameless.join(' | '));
      await p.fill('#reg', 'AB12 CDE'); await p.click('#regForm button'); await p.waitForFunction(() => /^Found it/.test(document.querySelector('#say').textContent));
      if (!/Volkswagen/.test(await p.inputValue('#car')) || await p.inputValue('#reg')) throw new Error('car: ' + await p.inputValue('#car'));
      if (await p.textContent('#ans') !== 'Sit for 10 seconds') throw new Error(await p.textContent('#ans'));
      if (!/What Volkswagen says/.test(await p.textContent('#book'))) throw new Error('no handbook advice: ' + await p.textContent('#book'));
      const head = (want) => p.waitForFunction((w) => document.querySelector('#runH').textContent === w, want);
      await p.click('#start'); await head('Start your engine'); await p.clock.runFor(31000); await head('Ready to go');
      await p.click('#go'); await head('Drive gently'); await p.clock.runFor(60000);
      await p.reload({ waitUntil: 'domcontentloaded' }); await head('Drive gently');
      if (!/^[89]:/.test(await p.textContent('#time'))) throw new Error('lost its place: ' + await p.textContent('#time'));
      await p.clock.runFor(10 * 60000); await head('It should be warm now');
      await p.click('#stop'); if (await p.isVisible('#run')) throw new Error('the timer would not close');
      if (await p.evaluate(() => /AB12/.test(JSON.stringify(localStorage)))) throw new Error('the plate was kept');
      if (p.errors.length) throw new Error(p.errors[0]);
    } finally { await p.context().close(); }
  });
  await step('car profile: make one, post a photo, make it public, then another driver follows and likes it', async () => {
    const as = async (token, id) => { const p = await newPage(size); await p.goto(base + '/car-profiles', { waitUntil: 'domcontentloaded' }); await p.evaluate(([t, u]) => localStorage.setItem('e2e.session', JSON.stringify({ access_token: t, user: { id: u, email: 'e2e@example.com', user_metadata: { name: 'E2E' } } })), [token, id]); return p; };
    const look = async (p, where) => { if (await horizontalScroll(p) > 1) throw new Error(where + ' scrolls sideways'); const n = await unnamed(p); if (n.length) throw new Error('unnamed controls on ' + where + ': ' + n.join(' | ')); };
    const p = await as('e2e-token', 'u1'), title = 'Weekend Golf ' + size;
    let q;
    try {
      await p.goto(base + '/diary'); await p.waitForSelector('#listView:not([hidden])'); await look(p, '/diary');
      await p.fill('#newCar', 'VW Golf Mk6'); await p.fill('#newTitle', title); await p.click('#startGo'); await p.waitForSelector('#entryForm:not([hidden])');
      await p.fill('#eTitle', 'New wheels'); await p.setInputFiles('#ePhoto', join(ROOT, 'test/fixtures/golf/golf-front.jpg')); await p.waitForSelector('#editor:not([hidden])');
      await p.check('#noPlate'); await p.click('#eGo'); await p.waitForSelector('#cover img', { timeout: 60000 });
      await p.click('#ownerPanel summary'); await p.waitForSelector('#plateWrap:not([hidden])'); await p.fill('#aReg', 'AB12 CDE'); await p.click('#aFind');
      await p.waitForFunction(() => /^Found it/.test(document.querySelector('#aStatus').textContent)); await p.fill('#aAbout', 'Slowly turning into a track car'); await p.click('#aGo'); await p.waitForSelector('#dAbout:not([hidden])');
      await p.click('#pub'); await p.waitForSelector('#listWrap:not([hidden])'); await p.click('#listMe'); await p.waitForFunction(() => /^Waiting/.test(document.querySelector('#listStatus').textContent));
      await look(p, 'a car profile'); if (process.env.E2E_SHOTS) await p.screenshot({ path: process.env.E2E_SHOTS + '/mine-' + size + '.png', fullPage: true });
      const warm = await p.getAttribute('#dLinks a', 'href'); if (!/^\/warm-up\?car=VW\+Golf\+Mk6.*engine=/.test(warm)) throw new Error('warm-up link: ' + warm);
      await p.goto(base + warm); await p.waitForFunction(() => document.querySelector('#car').value === 'VW Golf Mk6'); if (!/Volkswagen/.test(await p.textContent('#book'))) throw new Error('the timer did not get the car');
      q = await as('e2e-owner', 'u0'); await q.goto(base + '/car-profiles'); const mine = q.locator('#waitFeed .post', { hasText: title }); await mine.locator('[data-show="1"]').click();
      const listed = q.locator('#feed .post', { hasText: title }); await listed.waitFor(); await look(q, '/car-profiles'); if (process.env.E2E_SHOTS) await q.screenshot({ path: process.env.E2E_SHOTS + '/list-' + size + '.png' });
      await listed.locator('a').click(); await q.click('#followGo'); await q.waitForFunction(() => document.querySelector('#followers').textContent === '1');
      await q.click('[data-like]'); await q.waitForSelector('[data-like][aria-pressed=true]'); if (await q.isVisible('#entryForm')) throw new Error('somebody else can post on it');
      if (process.env.E2E_SHOTS) await q.screenshot({ path: process.env.E2E_SHOTS + '/theirs-' + size + '.png' });
      if (p.errors.length || q.errors.length) throw new Error([...p.errors, ...q.errors][0]);
    } finally { await p.context().close(); await q?.context().close(); }
  });
  await step('community feed: the shared build, a like, and opening it in the studio', async () => {
    // a build with a picture waits until the site owner has looked at it, then it is in the feed
    const api = async (path, token, body) => (await fetch(base + '/api/community' + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body && JSON.stringify(body) })).json();
    const title = 'E2E build ' + size;
    if ((await api('')).posts.some((p) => p.title === title)) throw new Error('the build was public before the owner looked at it');
    if ((await api('/waiting', 'e2e-token')).owner !== false) throw new Error('somebody else can see what is waiting');
    const wait = (await api('/waiting', 'e2e-owner')).entries.find((e) => e.title === title);
    if (!wait) throw new Error('the build is not in the owner’s list');
    await api('/' + wait.id + '/hide', 'e2e-owner', { hidden: false });
    await go('/community');
    await page.waitForFunction((t) => [...document.querySelectorAll('.post h2')].some((h) => h.textContent === t), 'E2E build ' + size, { polling: 250, timeout: 10000 });
    if (await horizontalScroll(page) > 1) throw new Error('community scrolls sideways');
    const nameless = await unnamed(page);
    if (nameless.length) throw new Error('unnamed controls on /community: ' + nameless.join(' | '));
    const post = page.locator('.post', { hasText: 'E2E build ' + size });
    if (!(await post.locator('img.pic').count())) throw new Error('the post has no picture');
    await post.locator('[data-like]').click();
    await page.waitForFunction((t) => [...document.querySelectorAll('.post')].find((p) => p.textContent.includes(t))?.querySelector('[data-like]').getAttribute('aria-pressed') === 'true', 'E2E build ' + size, { polling: 250, timeout: 8000 });
    const href = await post.locator('a.btn').getAttribute('href');
    if (!/community=/.test(href)) throw new Error('studio link is ' + href);
    await go(href);
    await page.waitForFunction(() => /Community build/.test(document.querySelector('#communityNote')?.textContent || ''), null, { polling: 250, timeout: 45000 });
  });
  await step('studio: number plate lookup, then pick the model', async () => {
    // the studio needs an account. The sign up step is in the 3d part, so on its own this part signs in here
    if (PART === 'build') { await go('/privacy'); await page.evaluate(() => localStorage.setItem('e2e.session', JSON.stringify({ access_token: 'e2e-token', user: { id: 'u1', email: 'e2e@example.com', user_metadata: { name: 'E2E' } } }))); }
    await go('/studio');
    await page.waitForFunction(() => window.__test?.ready, null, { polling: 250, timeout: 45000 });
    if (await page.isVisible('#toolsBtn')) await page.click('#toolsBtn');      // on a phone the plate is behind "Views", so the car can be seen
    await page.waitForSelector('#regRow button', { state: 'visible', timeout: 15000 });
    await page.$eval('#regRow button', (b) => b.click());
    await page.waitForSelector('#regRow input[name=reg]', { state: 'visible', timeout: 15000 });
    await page.fill('#regRow input[name=reg]', 'ab12 cde');
    await page.$eval('#regRow form', (f) => f.requestSubmit());
    await page.waitForSelector('#regRow [data-model="Polo"]', { timeout: 15000 });
    if (await page.inputValue('#regRow input[name=reg]') !== '') throw new Error('the plate stayed on the page');
    await page.$eval('#regRow [data-model="Polo"]', (b) => b.click());
    await page.waitForURL(/generic=auto&car=2012\+Volkswagen\+Polo&paint=b4b8bd|generic=auto&car=2012%20Volkswagen%20Polo&paint=b4b8bd/, { timeout: 15000 });
  });
  await step('studio: build cost and share my build', async () => {
    await page.waitForFunction(() => window.__test?.ready, null, { polling: 250, timeout: 45000 });
    await page.evaluate(() => window.__test.ready);
    await page.evaluate(() => window.__test.setPick({ wheels: 'wheels_bronze', stance: 'lowered' }));
    // what the finder saves once it has priced this build (public/build-cost.js)
    await page.evaluate(async () => {
      const { saveBuildCost } = await import('/build-cost.js');
      const u = new URL(window.__test.finderUrl(), location.href);
      saveBuildCost(localStorage, u.searchParams.get('car'), JSON.parse(u.searchParams.get('mods')), { totalPence: 64000, priced: [{}, {}], missing: [], postageUnknown: false });
      window.__test.setPick({ wheels: 'wheels_bronze', stance: 'lowered' });
    });
    const cost = await page.textContent('#cost');
    if (!/£640/.test(cost)) throw new Error('studio cost line says: ' + cost);
    await page.$eval('#shareBtn', (b) => b.click());
    await page.waitForSelector('#shImg', { state: 'visible', timeout: 20000 });
    const nameless = await unnamed(page, '#sharePanel');
    if (nameless.length) throw new Error('unnamed controls in the share panel: ' + nameless.join(' | '));
    const link = await page.evaluate(() => window.__test.shareLink());
    // signed in, the link also carries the driver's invite code (&ref=f-<code>, docs/REFERRALS.md)
    if (!/\/b\?shared=1&car=2012\+Volkswagen\+Polo&generic=hatchback&paint=b4b8bd&mods=wheels_bronze%2Clowered&cost=64000(&ref=f-[a-z0-9]{8})?$/.test(link)) throw new Error('share link is ' + link);
    await page.keyboard.press('Escape');
    if (!await page.isHidden('#sharePanel')) throw new Error('Escape did not close the share panel');
    // a friend opens the link: no account, the same mods, the owner's total
    const ctx = await browser.newContext({ viewport: { width: SIZES[size].width, height: SIZES[size].height }, isMobile: SIZES[size].isMobile, hasTouch: SIZES[size].hasTouch, reducedMotion: 'reduce' });
    await ctx.route(/\/vendor\/supabase\/supabase\.js/, (r) => r.fulfill({ contentType: 'text/javascript', body: STUB }));
    const friend = await ctx.newPage();
    try {
      await friend.goto(link, { waitUntil: 'domcontentloaded' });
      if (!/My 2012 Volkswagen Polo build/.test(await friend.title())) throw new Error('shared page title is ' + await friend.title());
      await friend.waitForSelector('#sharedCard', { state: 'visible', timeout: 45000 });
      if (/\/login/.test(friend.url())) throw new Error('a shared link asked for a login');
      await friend.waitForFunction(() => /2 mods/.test(document.querySelector('#count').textContent), null, { polling: 250, timeout: 30000 });
      const shown = await friend.textContent('#cost');
      if (!/£640/.test(shown)) throw new Error('shared build cost says: ' + shown);
    } finally { await ctx.close(); }
  });
  await step('public request-car form', async () => {
    await go('/request-car');
    await page.fill('#make', 'Volkswagen');
    await page.fill('#model', 'Golf GTI');
    await page.fill('#year', '2016');
    await page.fill('#email', 'e2e@example.com');
    await page.click('#go');
    await page.waitForFunction(() => document.querySelector('#status').textContent.trim().length > 0, null, { polling: 250, timeout: 8000 });
    const text = await page.textContent('#status');
    if (/could not|error|wrong/i.test(text) && !/not switched on|not available/i.test(text)) throw new Error('form said: ' + text.trim());
  });
  await step('privacy', async () => {
    await go('/privacy');
    await page.waitForSelector('h1');
    if (await horizontalScroll(page) > 1) throw new Error('privacy scrolls sideways');
  });
  if (page.errors.length) failures.push(`[${size}] browser errors: ` + [...new Set(page.errors)].join(' | '));
  await page.context().close();
}

try {
  for (const size of Object.keys(SIZES).filter((s) => !ONLY || s === ONLY)) await journey(size);
} finally {
  await browser.close();
  app.close(); mock.close();
}
if (process.argv.includes('--time')) console.log(ran.join('\n'));
if (failures.length) { console.error('E2E FAILED\n' + failures.map((f) => ' - ' + f).join('\n')); process.exit(1); }
console.log(`E2E passed: ${ONLY || 'phone and desktop'}, ${PART || 'every'} step${PART ? 's' : ''} (${ran.length} run).`);
