// End-to-end smoke test in a real browser, phone and desktop sizes. No paid calls, no network keys.
//   npm run test:e2e            (needs Chromium: `npx playwright install chromium`, or set BROWSER_EXECUTABLE)
//
// Sign-in is mocked: SUPABASE_URL points at a tiny local server, and the supabase-js script that auth.js loads from the
// CDN is replaced by a small stand-in. The scan uses the built-in demo photos (no vision call).
// three.js is served from /vendor, so the studio needs no network either.
import { createServer } from 'node:http';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';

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
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

const app = createApp(await readCatalogue(), { cacheDir: join(ROOT, '.pitlane-cache-e2e'), regLookup: null });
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
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });

const failures = [];
const ONLY = process.argv.find((a) => a.startsWith('--size='))?.slice(7);
// --aria=<folder> also writes what a screen reader is given (Chrome's accessibility tree) at each stage, one file each
const ARIA = process.argv.find((a) => a.startsWith('--aria='))?.slice(7);
if (ARIA) mkdirSync(ARIA, { recursive: true });
const SIZES = { phone: { width: 390, height: 844, isMobile: true, hasTouch: true }, desktop: { width: 1280, height: 800 } };

async function newPage(size) {
  const ctx = await browser.newContext({ viewport: { width: SIZES[size].width, height: SIZES[size].height }, isMobile: SIZES[size].isMobile, hasTouch: SIZES[size].hasTouch, reducedMotion: 'reduce' });
  await ctx.route(/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js/, (r) => r.fulfill({ contentType: 'text/javascript', body: STUB }));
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
// what the page last said to screen readers through its hidden live region (public/a11y.js)
const spoken = (page, re, timeout = 15000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('#srSay')?.textContent || ''), re.source, { polling: 100, timeout })
  .catch(async () => { throw new Error('screen readers were not told ' + re + ', last said: ' + await page.evaluate(() => document.querySelector('#srSay')?.textContent)); });
// with a dialog open, the rest of the page is inert: no Tab stop, nothing read in browse mode
const onlyDialogLive = (page, dialog) => page.evaluate((dialog) => {
  const d = document.querySelector(dialog), live = [];
  for (const el of document.body.children) if (!el.contains(d) && !el.inert && !/^(SCRIPT|STYLE|INPUT)$/.test(el.tagName) && el.id !== 'srSay' && !el.hidden) live.push(el.tagName + (el.id ? '#' + el.id : el.className ? '.' + el.className : ''));
  return live;
}, dialog);
const inertCount = (page) => page.evaluate(() => document.querySelectorAll('[inert]').length);
const landmarks = (page) => page.evaluate(() => ({ main: document.querySelectorAll('main').length, banner: document.querySelectorAll('body > header').length }));
const horizontalScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function journey(size) {
  const page = await newPage(size), step = async (name, fn) => {
    try { await fn(); } catch (e) { failures.push(`[${size}] ${name}: ${e.message.split('\n')[0]}`); }
  };
  const go = (path) => page.goto(base + path, { waitUntil: 'domcontentloaded' });
  const tree = (root = 'body') => page.locator(root).ariaSnapshot();
  const dump = async (name) => { if (ARIA) writeFileSync(join(ARIA, size + '-' + name + '.yml'), await tree()); };

  await step('home', async () => {
    await go('/');
    await page.waitForSelector('h1');
    if (await horizontalScroll(page) > 1) throw new Error('home scrolls sideways');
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
  await step('scan with demo photos', async () => {
    await go('/scan');
    await page.waitForSelector('#open');
    await dump('scan-intro');
    // screen readers: one banner and one main area; the gallery picker is a real button; colours have names
    const marks = await landmarks(page);
    if (marks.main !== 1 || marks.banner !== 1) throw new Error('scan landmarks: ' + JSON.stringify(marks));
    if (await page.$eval('#pickOpen', (el) => el.tagName) !== 'BUTTON') throw new Error('"Use photos I already have" is not a button');
    if (!/light grey, #b4b8bd/.test(await page.$eval('#basePaintName', (el) => el.textContent))) throw new Error('the starting paint has no colour name');
    await page.click('#demo');
    const say = () => page.evaluate(() => ['#err', '#cErr', '#cStatus'].map((s) => document.querySelector(s)?.textContent.trim()).filter(Boolean).join(' / '));
    await page.waitForFunction(() => !document.querySelector('#analyse').disabled, null, { polling: 250, timeout: 20000 }).catch(async () => { throw new Error('photos not taken: ' + await say()); });
    await dump('scan-photos');
    await spoken(page, /All 4 photos taken/);
    if (await page.$eval('#slots', (el) => el.getAttribute('role') + '|' + el.getAttribute('aria-labelledby')) !== 'group|slotsName') throw new Error('the photo slots are not a named group');
    if (await page.$eval('#slots [aria-current=step]', (el) => el.getAttribute('aria-label')) !== 'Front corner, taken. Tap to retake.') throw new Error('the current photo slot is not marked');
    if (/^Demo photos/.test(await page.$eval('#err', (el) => el.textContent))) throw new Error('the demo note is read as an error');
    await page.click('#analyse');
    await page.waitForSelector('#cBody .field', { timeout: 15000 }).catch(async () => { throw new Error('confirm screen not shown: ' + await say()); });
    // the check panel is a dialog that takes focus, and every control in it has a name
    if (await page.evaluate(() => document.querySelector('#confirm').getAttribute('role')) !== 'dialog') throw new Error('check panel is not a dialog');
    if (!await page.evaluate(() => document.querySelector('#confirm').contains(document.activeElement))) throw new Error('focus did not move into the check panel');
    const nameless = await unnamed(page, '#confirm');
    if (nameless.length) throw new Error('unnamed controls in the check panel: ' + nameless.join(' | '));
    await dump('scan-check');
    const behindCheck = await onlyDialogLive(page, '#confirm');
    if (behindCheck.length) throw new Error('with the check panel open these can still be reached: ' + behindCheck.join(', '));
    // each row is a group named with its state, the colour pickers say the colour, the slider says what it means
    const groups = await page.$$eval('#cBody [data-field]', (els) => els.map((el) => el.getAttribute('role') + ':' + el.getAttribute('aria-label')));
    for (const want of ['group:Car, sure', 'group:Wheels, please check', 'group:Ride height, please check']) if (!groups.includes(want)) throw new Error('check rows are ' + groups.join(' | '));
    if (!/^Looks like grey, #[0-9a-f]{6}$/.test(await page.$eval('#paintName', (el) => el.textContent))) throw new Error('the paint colour has no name');
    if (!await page.$eval('#cBody [data-f=rideOffsetMm] + output', (el) => el.getAttribute('aria-hidden') === 'true')) throw new Error('the ride-height words are read twice');
    if (!/than standard|Standard height/.test(await page.$eval('#cBody [data-f=rideOffsetMm]', (el) => el.getAttribute('aria-valuetext')))) throw new Error('the ride-height slider has no text value');
    if (!/^Volkswagen Golf Mk6\. Check the 2 items/.test(await page.$eval('#cStatus', (el) => el.textContent))) throw new Error('the check panel does not say which car was found: ' + await page.$eval('#cStatus', (el) => el.textContent));
    // no model has a GTI or R bumper, so the check screen does not offer a front bumper at all
    const rows = await page.$$eval('#cBody [data-field]', (els) => els.map((el) => el.dataset.field));
    if (rows.join() !== 'car,paint,wheels,rideOffsetMm,tint,mods') throw new Error('check screen rows are ' + rows.join());
    if (/front bumper|GTI style|R style/i.test(await page.$eval('#confirm', (el) => el.innerHTML))) throw new Error('the check screen still offers a front bumper');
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
  });
  await step('request a car from the scan', async () => {
    await go('/scan');
    const namelessScan = await unnamed(page);
    if (namelessScan.length) throw new Error('unnamed controls on /scan: ' + namelessScan.join(' | '));
    await page.click('#reqOpen');
    // Escape closes the request dialog and focus goes back to the button that opened it
    await page.keyboard.press('Escape');
    if (!await page.isHidden('#request') || await page.evaluate(() => document.activeElement?.id) !== 'reqOpen') throw new Error('Escape did not close the request dialog back to its button');
    if (await inertCount(page)) throw new Error('the page stayed inert after the request dialog closed');
    await page.click('#reqOpen');
    await dump('scan-request');
    const behindRequest = await onlyDialogLive(page, '#request');
    if (behindRequest.length) throw new Error('with the request dialog open these can still be reached: ' + behindRequest.join(', '));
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
    await dump('studio');
    const studioMarks = await landmarks(page);
    if (studioMarks.main !== 1 || studioMarks.banner !== 1) throw new Error('studio landmarks: ' + JSON.stringify(studioMarks));
    if (!/^3D view of the VW Golf Mk6\./.test(await page.$eval('#view', (el) => el.getAttribute('role') + ' ' + el.getAttribute('aria-label')).then((t) => t.replace(/^img /, '')))) throw new Error('the 3D view does not say which car it is');
    // the tabs point at their panel, and the panel is named by the tab on show
    const tabs = await page.$eval('#cats [aria-selected=true]', (el) => [el.textContent, el.getAttribute('aria-controls'), document.querySelector('#opts').getAttribute('role'), document.querySelector('#opts').getAttribute('aria-label')]);
    if (tabs[1] !== 'opts' || tabs[2] !== 'tabpanel' || tabs[3] !== tabs[0]) throw new Error('tabs and panel are not linked: ' + tabs.join(', '));
    if (await page.evaluate(() => document.querySelectorAll('label[aria-pressed], #lamps[aria-pressed], #inside[aria-pressed]').length)) throw new Error('a pressed state on a label or on a button whose words change');
    if (await page.$eval('#opts .chip:nth-child(2)', (el) => el.getAttribute('aria-label')) !== 'Satin black, Vinyl wrap, Pro job') throw new Error('mod buttons are read in one breath');
    if (await page.$eval('#scanOpen', (el) => el.tagName) !== 'BUTTON') throw new Error('"Use my scan" is not a button');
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
    await dump('studio-mod');
    // the pick is said once, with the new count; the tab says something in it is picked
    await spoken(page, /^Wrap: Satin black picked\. 1 mod in your build\.$/);
    if (await page.$eval('#cats [aria-selected=true]', (el) => el.getAttribute('aria-label')) !== 'Wrap, picked') throw new Error('the tab does not say it has a pick');
    if (await page.$eval('#opts [aria-label=Finish] .chip', (el) => el.getAttribute('aria-label')) !== 'Gloss, wet shine') throw new Error('finish buttons are read in one breath');
    // the build sheet line is a button that opens the guide (on a phone the list is not shown, so the "How it's
    // fitted" button under the options is used); the page behind goes inert; Escape gives focus back
    const opener = await page.$eval('#list li[data-cat] button.item', (el) => el.getClientRects().length > 0) ? '#list li[data-cat] button.item' : '#law .how';
    if (opener === '#law .how' && await page.$eval(opener, (el) => el.getAttribute('aria-label')) !== "How it's fitted: wrap") throw new Error('the guide button does not say which mod');
    await page.$eval(opener, (el) => el.focus());
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => !document.querySelector('#guide')?.hidden && document.activeElement?.id === 'gTitle', null, { polling: 100, timeout: 8000 })
      .catch(() => { throw new Error('the guide did not open from ' + opener + ' with focus on its title'); });
    const behindGuide = await onlyDialogLive(page, '#guide');
    if (behindGuide.length) throw new Error('with the guide open these can still be reached: ' + behindGuide.join(', '));
    await page.keyboard.press('Escape');
    await page.waitForFunction((sel) => document.querySelector('#guide').hidden && document.activeElement === document.querySelector(sel), opener, { polling: 100, timeout: 8000 })
      .catch(() => { throw new Error('Escape did not close the guide back to ' + opener); });
    if (await inertCount(page)) throw new Error('the studio stayed inert after the guide closed');
    const href = await page.getAttribute('#cta', 'href');
    if (!/\/build\?/.test(href)) throw new Error('finder link is ' + href);
    await go(href);
    await page.waitForSelector('body');
    if (await horizontalScroll(page) > 1) throw new Error('finder scrolls sideways');
  });
  await step('studio: every listed car opens', async () => {
    await go('/studio');
    await page.waitForFunction(() => window.__test?.ready, null, { polling: 250, timeout: 45000 });
    await page.evaluate(() => window.__test.ready);
    const listed = await page.$$eval('#demoCars button', (els) => els.map((el) => el.textContent));
    if (listed.join() !== 'VW Golf Mk6,BMW M5 F90,BMW 1 Series (F20)') throw new Error('the studio lists ' + (listed.join(', ') || 'no cars'));
    if (await horizontalScroll(page) > 1) throw new Error('the car list makes the studio scroll sideways');
    for (const name of listed.slice(1)) {
      await page.$$eval('#demoCars button', (els, name) => els.find((el) => el.textContent === name).click(), name);
      // the heading changes only once the model and its manifest have loaded
      await page.waitForFunction((name) => document.querySelector('#carName').textContent.replace(/\s+/g, '') === name.replace(/\s+/g, ''), name, { polling: 250, timeout: 90000 });
      const info = await page.evaluate(() => window.__test.info());
      if (!info.model || !info.cats.length) throw new Error(name + ' did not load as a car with mods');
      if (await page.$eval('#demoCars [aria-pressed=true]', (el) => el.textContent) !== name) throw new Error(name + ' is not marked as the car on show');
      await spoken(page, new RegExp('^' + name.replace(/[()]/g, '\\$&') + ' is on show'));
      if (!(await page.$eval('#view', (el) => el.getAttribute('aria-label'))).includes(name)) throw new Error('the 3D view label does not follow the car');
      if (!await page.$('#opts .chip')) throw new Error(name + ' shows no options');
    }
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
if (failures.length) { console.error('E2E FAILED\n' + failures.map((f) => ' - ' + f).join('\n')); process.exit(1); }
console.log('E2E passed on phone and desktop sizes.');
