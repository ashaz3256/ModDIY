// End-to-end smoke test in a real browser, phone and desktop sizes. No paid calls, no network keys.
//   npm run test:e2e            (needs Chromium: `npx playwright install chromium`, or set BROWSER_EXECUTABLE)
//
// Sign-in is mocked: SUPABASE_URL points at a tiny local server, and the supabase-js script that auth.js loads from the
// CDN is replaced by a small stand-in. The scan uses the built-in demo photos (no vision call).
// three.js is served from /vendor, so the studio needs no network either.
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';
import { mockLookup } from '../lib/scan/reg.mjs';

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

const app = createApp(await readCatalogue(), { cacheDir: join(ROOT, '.pitlane-cache-e2e'), regLookup: mockLookup() });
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
const horizontalScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function journey(size) {
  const page = await newPage(size), step = async (name, fn) => {
    try { await fn(); } catch (e) { failures.push(`[${size}] ${name}: ${e.message.split('\n')[0]}`); }
  };
  const go = (path) => page.goto(base + path, { waitUntil: 'domcontentloaded' });

  await step('home', async () => {
    await go('/');
    await page.waitForSelector('h1');
    if (await horizontalScroll(page) > 1) throw new Error('home scrolls sideways');
  });
  await step('scan asks for login when signed out', async () => {
    await go('/scan');
    await page.waitForURL(/\/login\?next=/, { timeout: 8000 });
  });
  await step('studio opens without an account', async () => {
    await go('/studio');
    await page.waitForFunction(() => window.__test?.ready, null, { polling: 250, timeout: 45000 });
    if (new URL(page.url()).pathname !== '/studio') throw new Error('sent to ' + page.url());
  });
  await step('photo preview: a photo, two mods, before and after, the parts and the guide', async () => {
    // never a paid call: the AI picture is one of our own demo photos
    const { readFileSync } = await import('node:fs');
    const fake = 'data:image/jpeg;base64,' + readFileSync(join(ROOT, 'public/demo/golf-right.jpg')).toString('base64');
    let sent = null, refuse = false;
    await page.route('**/api/preview', (r) => { sent = r.request().postDataJSON(); return refuse ? r.fulfill({ status: 429, json: { error: 'Used up.', code: 'login' } }) : r.fulfill({ json: { image: fake } }); });
    await go('/garage');
    if (!await page.isDisabled('#go')) throw new Error('can start with no photo');
    await page.setInputFiles('#pick', join(ROOT, 'public/demo/golf-left.jpg'));
    await page.waitForSelector('#before:not([hidden])', { timeout: 30000 });
    await page.click('[data-key=wheels_bronze]');
    await page.click('[data-cat=splitter] summary');
    await page.click('[data-key=front_lip]');
    await page.fill('#car', 'VW Golf Mk6').catch(() => {});
    await page.click('#go');
    await page.waitForSelector('#after:not([hidden])', { timeout: 15000 });
    if (sent.mods.join() !== 'wheels_bronze,front_lip' || sent.angle !== 'front') throw new Error('sent ' + sent.angle + ' ' + sent.mods);
    await page.fill('#car', 'VW Golf Mk6');
    const guide = await page.getAttribute('#list a[href^="/guides/"]', 'href');
    if (guide !== '/guides/front-lip?car=VW+Golf+Mk6') throw new Error('guide link is ' + guide);
    if (!/^\/build\?car=VW\+Golf\+Mk6/.test(await page.getAttribute('#parts', 'href'))) throw new Error('parts link has no car');
    const nameless = await unnamed(page);
    if (nameless.length) throw new Error('unnamed controls on /garage: ' + nameless.join(' | '));
    if (await horizontalScroll(page) > 1) throw new Error('photo preview scrolls sideways');
    if (process.env.E2E_SHOTS) await page.screenshot({ path: process.env.E2E_SHOTS + '/garage-' + size + '.png', fullPage: true });
    // out of free pictures: offered an account, and the photo and mods are still there afterwards
    refuse = true;
    await page.click('[data-key=wheels_silver]');
    await page.click('#go');
    await page.click('#err a');
    await page.waitForURL(/\/login\?next=%2Fgarage&mode=signup/, { timeout: 8000 });
    await go('/garage');
    await page.waitForSelector('#before:not([hidden])', { timeout: 15000 });
    if (await page.getAttribute('[data-key=wheels_silver]', 'aria-pressed') !== 'true') throw new Error('the mods were lost on the way back');
    await go('/guides');
    if (!/Front lip/.test(await page.textContent('#forBuild'))) throw new Error('the guides page does not lead with the build');
    if (await page.inputValue('#car') !== 'VW Golf Mk6') throw new Error('the guides page forgot the car');
    await page.unroute('**/api/preview');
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
    await page.click('#demo');
    const say = () => page.evaluate(() => ['#err', '#cErr', '#cStatus'].map((s) => document.querySelector(s)?.textContent.trim()).filter(Boolean).join(' / '));
    await page.waitForFunction(() => !document.querySelector('#analyse').disabled, null, { polling: 250, timeout: 20000 }).catch(async () => { throw new Error('photos not taken: ' + await say()); });
    await page.click('#analyse');
    await page.waitForSelector('#cBody .field', { timeout: 15000 }).catch(async () => { throw new Error('confirm screen not shown: ' + await say()); });
    // the check panel is a dialog that takes focus, and every control in it has a name
    if (await page.evaluate(() => document.querySelector('#confirm').getAttribute('role')) !== 'dialog') throw new Error('check panel is not a dialog');
    if (!await page.evaluate(() => document.querySelector('#confirm').contains(document.activeElement))) throw new Error('focus did not move into the check panel');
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
  await step('community feed: the shared build, a like, and opening it in the studio', async () => {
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
    await go('/studio');
    await page.waitForFunction(() => window.__test?.ready, null, { polling: 250, timeout: 45000 });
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
    await ctx.route(/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js/, (r) => r.fulfill({ contentType: 'text/javascript', body: STUB }));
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
if (failures.length) { console.error('E2E FAILED\n' + failures.map((f) => ' - ' + f).join('\n')); process.exit(1); }
console.log('E2E passed on phone and desktop sizes.');
