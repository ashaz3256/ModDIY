import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { readModsCatalogue } from './lib/mods.mjs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildSheet, guideInfo, matchBuild, readCatalogue } from './lib/builds.mjs';
import { answerInstall, validPhoto } from './lib/fit-help.mjs';
import { createProviders, publicMessage, SEARCH_MESSAGES, remoteFile, WorkshopError } from './lib/providers.mjs';
import { createGuideHelpApi } from './lib/guide-help.mjs';
import { createFinder, costSheet } from './lib/finder.mjs';
import { createGuides, publicGuide } from './lib/guides.mjs';
import { createConfiguredStore } from './lib/store-supabase.mjs';
import { clean } from './lib/sources.mjs';
import { analyseScan, validateInput } from './lib/scan/analyse.mjs';
import { useScan } from './lib/scan/limit.mjs';
import { carRequestPaths, carRequestRoute, logUnsupported, memoryRequestStore } from './lib/scan/requests.mjs';
import { createRegLookup } from './lib/scan/reg.mjs';
import { buildRoute, createBuildStore } from './lib/scan/builds.mjs';
import { createSiteApi } from './lib/site/routes.mjs';
import { createSupabase } from './lib/site/supabase.mjs';
import { shopMeta } from './lib/site/shops.mjs';
import { createNotifier } from './lib/site/notify.mjs';
import { createCommunityApi, memoryCommunityStore, supabaseCommunityStore } from './lib/community.mjs';
import { createDiaryApi, diarySummary, memoryDiaryStore, publicDiary, supabaseDiaryStore } from './lib/diary.mjs';
import { createCarPagesApi, memoryCarPageStore, pageSummary, supabaseCarPageStore } from './lib/car-pages.mjs';
import { createReferralApi, memoryReferralStore, supabaseReferralStore } from './lib/referrals.mjs';
import { createMailer, createPriceWatchApi, memoryWatchStore, supabaseWatchStore } from './lib/price-watch.mjs';
import { shareSummary } from './public/share.js';
import { insuranceOptions } from './lib/insurance.mjs';
import { renderPlan } from './lib/build-plan-page.mjs';
import { motPage } from './lib/mot-pages.mjs';
import { createCarsApi, fileCarFlags, memoryCarFlags, supabaseCarFlags } from './lib/cars.mjs';

const publicRoot = fileURLToPath(new URL('./public/', import.meta.url));
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.txt': 'text/plain',
  '.jpg': 'image/jpeg',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary',
  '.hdr': 'image/vnd.radiance',
  '.mp4': 'video/mp4',
};
// 3D Build Studio pages, served without the .html ending.
const studioPages = { '/diary': '/diary.html', '/studio': '/studio.html', '/scan': '/scan.html', '/garage': '/garage.html', '/hot': '/hot.html', '/race': '/race.html', '/login': '/login.html', '/loi': '/loi.html', '/profile': '/profile.html', '/privacy': '/privacy.html', '/terms': '/terms.html', '/credits': '/credits.html', '/request-car': '/request-car.html', '/waitlist': '/waitlist.html', '/stats': '/stats.html', '/community': '/community.html', '/feed': '/feed.html', '/repairs': '/repairs.html', '/fitters': '/fitters.html', '/shops': '/shops.html', '/my-shop': '/my-shop.html', '/guides': '/guides.html', '/mod-check': '/mod-check.html', '/quote-check': '/quote-check.html', '/mot': '/mot.html', '/how-it-works': '/how-it-works.html', '/parts': '/parts.html' };
// Mod ideas pages (lib/ideas.mjs): static files in public/ideas/, served without the .html ending like Vercel's cleanUrls.
const ideasPage = (path) => (path === '/ideas' || path === '/ideas/' ? '/ideas/index.html' : /^\/(?:ideas|guides)\/[a-z0-9-]+$/.test(path) ? path + '.html' : '');
const SHORT_LINKS = { '/tiktok': 'tiktok', '/insta': 'insta', '/youtube': 'youtube' };
// '/' is the landing page; the product finder is /demo and /build.
const finderPaths = ['/demo', '/build'];
// The studio's AI render and photo-scan endpoints are web-standard handlers (Request in, Response out).
// They load on first use, so the product finder starts and its tests run without their packages or keys.
// The paths are written out in full so a bundler can see which packages these need.
const studioApi = {
  '/api/preview': () => import('./lib/studio/preview.js'),
  '/api/scan': () => import('./lib/studio/scan.js'),
};
// Accounts (Supabase Auth). The URL and anon key are public by design; row-level security protects the data.
// The user's access token from an `Authorization: Bearer <token>` header, or ''.
const bearer = (req) => /^Bearer (.+)$/i.exec(req.headers.authorization || '')?.[1] || '';
const supabaseConfig = () => ({
  supabaseUrl: process.env.SUPABASE_URL || '',
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY || '',
});
async function requireSignedIn(req) {
  const { supabaseUrl, supabaseAnonKey } = supabaseConfig();
  if (!supabaseUrl || !supabaseAnonKey) return; // accounts not configured: keep local work open
  const token = bearer(req);
  if (!token) fail(401, 'Log in to scan your car.');
  const r = await fetch(new URL('/auth/v1/user', supabaseUrl), {
    headers: { apikey: supabaseAnonKey, authorization: 'Bearer ' + token },
  }).catch(() => null);
  if (!r || !r.ok) fail(401, 'Your session has ended. Log in again to scan your car.');
}
// AI pictures cost a few pence each, so they are counted (in Supabase when it is set up, so the count holds across
// servers): a few a day without an account, more with one, and a ceiling for the whole site. docs/PHOTO_PREVIEW.md
const PREVIEWS = { guest: 3, member: 15, site: 60 };
async function chargePreview(req, site) {
  const day = 86400, { supabaseUrl, supabaseAnonKey } = supabaseConfig(), token = bearer(req);
  let user = null;
  if (token && supabaseUrl && supabaseAnonKey) {
    const r = await fetch(new URL('/auth/v1/user', supabaseUrl), { headers: { apikey: supabaseAnonKey, authorization: 'Bearer ' + token } }).catch(() => null);
    user = r?.ok ? (await r.json().catch(() => null))?.id || null : null;
  }
  const refuse = (message, code) => { throw Object.assign(new Error(message), { status: 429, code }); };
  try { await (user ? site.limit(req, 'preview-user', PREVIEWS.member, day, user) : site.limit(req, 'preview-guest', PREVIEWS.guest, day)); }
  catch (e) {
    if (e.status !== 429) throw e;
    if (user) refuse('You have used today’s ' + PREVIEWS.member + ' pictures. Come back tomorrow for more.', 'used');
    refuse('That’s your ' + PREVIEWS.guest + ' free pictures for today.', 'login');
  }
  await chargeSite(req, site, refuse);
}
// the ceiling for the whole site. A second try at a picture that came back unchanged counts here too, but not against the visitor
async function chargeSite(req, site, refuse = (message, code) => { throw Object.assign(new Error(message), { status: 429, code }); }) {
  const max = Number.parseInt(process.env.PREVIEW_DAILY_MAX || '', 10);
  try { await site.limit(req, 'preview-site', Number.isFinite(max) && max >= 0 ? max : PREVIEWS.site, 86400, 'all'); }
  catch (e) { if (e.status !== 429) throw e; refuse('We’ve made all the pictures we can today. Try again tomorrow.', 'busy'); }
}
async function studio(req, res, u, site, makePicture) {
  const handler = (await studioApi[u.pathname]())[req.method];
  if (!handler) fail(405, 'Method unavailable.');
  // Photo scans cost money per call: when accounts are switched on, only signed-in users can start one.
  if (u.pathname === '/api/scan' && req.method === 'POST') {
    await requireSignedIn(req);
    await site.record(req, 'scan_started', '/scan');
  }
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
  if (!headers.has('x-forwarded-for')) headers.set('x-forwarded-for', req.socket.remoteAddress || 'unknown');
  let payload;
  if (req.method === 'POST') {
    const chunks = [];
    let size = 0;
    for await (const c of req) {
      size += c.length;
      if (size > 24 * 1024 * 1024) fail(413, 'This upload is too large.');
      chunks.push(c);
    }
    payload = Buffer.concat(chunks);
  }
  const out = await handler(
    new Request(new URL(u.pathname + u.search, 'http://' + (req.headers.host || 'localhost')), {
      method: req.method,
      headers,
      body: payload,
    }),
    u.pathname === '/api/preview' ? { charge: () => chargePreview(req, site), again: () => chargeSite(req, site), ...(makePicture ? { make: makePicture } : {}) } : undefined,
  );
  res.writeHead(out.status, Object.fromEntries(out.headers));
  res.end(Buffer.from(await out.arrayBuffer()));
}
// A browser asking for a page gets a proper HTML 404/500 page. API calls and everything else keep the JSON error.
async function errorPage(req, res, status) {
  const file = status === 404 ? '404.html' : status >= 500 ? 'error.html' : '';
  const asksForPage = req.method === 'GET' && req.headers.accept?.includes('text/html') && !String(req.url).startsWith('/api/');
  if (!file || !asksForPage) return false;
  try {
    const data = await readFile(new URL('./public/' + file, import.meta.url));
    res.writeHead(status, { 'Content-Type': types['.html'], 'Cache-Control': 'no-store' });
    res.end(data);
    return true;
  } catch {
    return false;
  }
}
const attr = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export async function sharedStudio(html, searchParams) {
  const cats = (await readModsCatalogue()).categories.map((c) => ({ id: c.id, any: c.any, opts: c.options.map((o) => [o.key]) }));
  const s = shareSummary(searchParams, cats);
  if (!s) return html;
  const meta = `<title>${attr(s.title)}</title>
<meta property="og:title" content="${attr(s.title)}"><meta property="og:description" content="${attr(s.description)}">
<meta property="og:image" content="https://moddiy.co.uk/assets/moddiy-share.png"><meta name="twitter:card" content="summary_large_image">`;
  return Buffer.from(html.toString('utf8').replace(/<title>[^<]*<\/title>/, () => meta));
}
// A public diary's link preview. Anything wrong (unknown id, private diary, database down) leaves the page as it is.
export async function sharedDiary(html, id, { store, host, record = () => {} }) {
  try {
    if (!/^[0-9a-f-]{36}$/i.test(id || '')) return html;
    const row = await store.get(id.toLowerCase());
    if (!row || !row.is_public) return html;
    const entries = await store.entries(row.id);
    const d = publicDiary(row, entries);
    const s = diarySummary(d);
    const pic = [...d.entries].reverse().find((e) => e.photo)?.photo;
    const image = pic && host ? 'https://' + host + pic : 'https://moddiy.co.uk/assets/moddiy-share.png';
    await record();
    const meta = `<title>${attr(s.title)}</title>
<meta property="og:title" content="${attr(s.title)}"><meta property="og:description" content="${attr(s.description)}">
<meta property="og:image" content="${attr(image)}"><meta name="twitter:card" content="summary_large_image">`;
    return Buffer.from(html.toString('utf8').replace(/<title>[^<]*<\/title>/, () => meta));
  } catch { return html; }
}
// /c/<handle> with the car's own name and cover photo in its link preview. A hidden page keeps the plain title.
export function sharedCarPage(html, found, host) {
  if (found.status !== 'public') return html;
  const s = pageSummary(found.page), pic = found.page.cover?.url || found.page.avatar?.url || found.page.album[0]?.url;
  const meta = `<title>${attr(s.title)}</title>
<meta property="og:title" content="${attr(s.title)}"><meta property="og:description" content="${attr(s.description)}">
<meta property="og:image" content="${attr(pic && host ? 'https://' + host + pic : 'https://moddiy.co.uk/assets/moddiy-share.png')}"><meta name="twitter:card" content="summary_large_image">`;
  return Buffer.from(html.toString('utf8').replace(/<title>[^<]*<\/title>/, () => meta));
}
function json(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}
function fail(status, message) {
  throw new WorkshopError(status, message);
}
async function body(req, max) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || ''))
    fail(415, 'Send JSON for this request.');
  if (Number(req.headers['content-length']) > max) fail(413, 'This upload is too large.');
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > max) fail(413, 'This upload is too large.');
    chunks.push(c);
  }
  let value;
  try {
    value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    fail(400, 'Invalid JSON request.');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(400, 'Send a JSON object.');
  return value;
}
function booklet(data) {
  if (typeof data !== 'string' || !data.startsWith('data:application/pdf;base64,'))
    fail(400, 'Choose a PDF fitting booklet.');
  const raw = data.slice(28);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(raw)) fail(400, 'The PDF attachment is unreadable.');
  const bytes = Buffer.from(raw, 'base64');
  if (bytes.length > 12 * 1024 * 1024) fail(413, 'Choose a PDF under 12 MB.');
  if (bytes.subarray(0, 5).toString() !== '%PDF-') fail(400, 'Choose an actual PDF file.');
  return bytes;
}
export function createApp(catalogue, options = {}) {
  const providers = options.providers || createProviders(options);
  const store = options.store || createConfiguredStore(options.cacheDir);
  // Saved results are reused for 6 hours: each live search spends paid search credits.
  const finder = createFinder(catalogue, providers, store, { savedFreshMs: 6 * 60 * 60 * 1000, ...options });
  const guides = createGuides(providers, store, options);
  const images = new Map();
  const buildStore = options.buildStore || createBuildStore({ ...supabaseConfig(), fetchImpl: options.fetchImpl });
  const requestMemory = memoryRequestStore();
  const regLookup = options.regLookup !== undefined ? options.regLookup : createRegLookup({ fetchImpl: options.fetchImpl });
  const site = options.site || createSiteApi();
  // Community feed and price alerts (lib/community.mjs, lib/price-watch.mjs): Supabase with the service role when it is
  // set up, otherwise memory (local work and tests). Sign-in is still checked with Supabase Auth whenever it is configured.
  const env = options.env || process.env;
  const sb = options.supabase || createSupabase(env, options.fetchImpl);
  const communityStore = options.communityStore || (sb.hasService ? supabaseCommunityStore(sb) : memoryCommunityStore());
  const community = createCommunityApi({
    store: communityStore,
    supabase: sb, catalogue: readModsCatalogue, limit: site.limit, record: site.record,
    owners: () => (env.OWNER_EMAILS || '').toLowerCase().split(/[\s,;]+/).filter(Boolean),
    notify: (m) => createNotifier(env, options.fetchImpl).send(m), now: options.now,
  });
  // Build diaries (lib/diary.mjs, docs/DIARY.md): the same store choice as the community feed.
  const diaryStore = options.diaryStore || (sb.hasService ? supabaseDiaryStore(sb) : memoryDiaryStore());
  const diary = createDiaryApi({ store: diaryStore, supabase: sb, catalogue: readModsCatalogue, limit: site.limit, record: site.record, communityStore,
    owners: () => (env.OWNER_EMAILS || '').toLowerCase().split(/[\s,;]+/).filter(Boolean) });
  // Car pages (lib/car-pages.mjs, docs/CAR_PAGES.md): a profile for each car, with posts, comments and followers
  const carPages = createCarPagesApi({
    store: options.carPageStore || (sb.hasService ? supabaseCarPageStore(sb) : memoryCarPageStore()), diaryStore, supabase: sb, limit: site.limit, record: site.record,
    owners: () => (env.OWNER_EMAILS || '').toLowerCase().split(/[\s,;]+/).filter(Boolean), notify: (m) => createNotifier(env, options.fetchImpl).send(m),
  });
  // The car library (lib/cars.mjs, docs/CAR_LIBRARY.md). privateCars is only given by "npm run local:cars", below
  const carsDir = options.carsDir || resolve(process.env.CARS_DIR || '.cars');
  const cars = createCarsApi({
    root: options.carsRoot || fileURLToPath(new URL('./', import.meta.url)), carsDir, privateCars: options.privateCars || null, supabase: sb, limit: site.limit, owners: () => (env.OWNER_EMAILS || '').toLowerCase().split(/[\s,;]+/).filter(Boolean),
    flags: options.carFlags || (sb.hasService ? supabaseCarFlags(sb) : process.env.VERCEL ? memoryCarFlags() : fileCarFlags(resolve(carsDir, 'flags.json'))),
  });
  // Refer a friend (lib/referrals.mjs, docs/REFERRALS.md): invite links and who brought each new account in
  const invites = createReferralApi({
    store: options.referralStore || (sb.hasService ? supabaseReferralStore(sb) : memoryReferralStore()),
    supabase: sb, limit: site.limit, localUser: sb.configured ? null : { id: 'local', created_at: new Date().toISOString() },
  });
  const priceWatch = createPriceWatchApi({
    store: options.watchStore || (sb.hasService ? supabaseWatchStore(sb) : memoryWatchStore()),
    supabase: sb, finder, mailer: options.mailer || createMailer({ env, fetchImpl: options.fetchImpl }), env, limit: site.limit, record: site.record,
  });
  // "Ask about this step" on the DIY guides (lib/guide-help.mjs, docs/INSTALL_GUIDES.md)
  const guideHelp = createGuideHelpApi({ providers, limit: site.limit });
  return createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    try {
      // with the cars that are for this computer only, answer to this computer's own name and no other
      if (options.privateCars && !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host || '')) fail(403, 'Open this page as localhost.');
      const u = new URL(req.url, 'http://localhost'),
        path = u.pathname,
        params = Object.fromEntries(u.searchParams);
      // The mods catalogue (data/mods-catalogue.json), for the 3D engine: public/engine/mods.js reads its menu from here.
      if (path === '/api/mods-catalogue' && req.method === 'GET') {
        const body = JSON.stringify(await readModsCatalogue());
        res.writeHead(200, { 'Content-Type': types['.json'], 'Cache-Control': 'public, max-age=300' });
        return res.end(body);
      }
      // a car request with no email is a signed-in one (docs/CAR_REQUESTS.md): the site route hands it to this
      const carRequestAuth = () => ({ token: bearer(req), ...supabaseConfig(), fetchImpl: options.fetchImpl || fetch });
      const signedInCarRequest = (data) => carRequestRoute({ method: 'POST', path: '/api/car-requests', body: data, auth: carRequestAuth(), memory: requestMemory });
      if (path.startsWith('/api/') && (await site.handle(req, res, u, { json, readBody: body, signedInCarRequest }))) return;
      if (path.startsWith('/api/') && (await community(req, res, u, { json, readBody: body }))) return;
      if (path.startsWith('/api/') && (await diary(req, res, u, { json, readBody: body }))) return;
      if (path.startsWith('/api/') && (await carPages(req, res, u, { json, readBody: body }))) return;
      if (path.startsWith('/api/') && (await cars.api(req, res, u, { json, readBody: body }))) return;
      if (path.startsWith('/api/') && (await invites(req, res, u, { json, readBody: body }))) return;
      if (path.startsWith('/api/') && (await priceWatch(req, res, u, { json, readBody: body }))) return;
      if (path.startsWith('/api/') && (await guideHelp(req, res, u, { json, readBody: body }))) return;
      if (studioApi[path]) return await studio(req, res, u, site, options.makePicture);
      // Saved builds (docs/BUILD_SCHEMA.md): POST /api/builds, GET /api/builds, GET /api/builds/<id>.
      if (path === '/api/builds' || path.startsWith('/api/builds/')) {
        const token = bearer(req);
        const data = req.method === 'POST' ? await body(req, 64000) : null;
        if (data) await site.limit(req, 'builds', 60, 3600);
        const out = await buildRoute({ method: req.method, path, body: data, token, store: buildStore });
        return json(res, out.status, out.data);
      }
      // Signed-in car requests (lib/scan/requests.mjs): GET /api/car-requests/counts, and the old /api/scan/ aliases.
      if (carRequestPaths.includes(path)) {   // a POST to /api/car-requests is answered by the site route above
        const data = req.method === 'POST' ? await body(req, 4000) : null;
        const out = await carRequestRoute({ method: req.method, path, body: data, auth: carRequestAuth(), memory: requestMemory });
        return json(res, out.status, out.data);
      }
      // Optional number plate lookup (lib/scan/reg.mjs): GET says whether it is on; POST {reg} looks one up.
      if (path === '/api/scan/reg') {
        if (req.method === 'GET') return json(res, 200, { available: !!regLookup });
        if (req.method !== 'POST') fail(405, 'Method unavailable.');
        if (!regLookup) fail(404, 'Number plate lookup is not switched on.');
        await requireSignedIn(req);
        // the same limits, and the same count, as the quote checker's box below
        await site.limit(req, 'quote-check-car', 60, 3600);
        await site.limit(req, 'quote-check-car', 1500, 3600, 'everyone');
        const data = await body(req, 2000);
        const vehicle = await regLookup.lookup(data.reg);
        if (!vehicle) fail(404, 'No car found for that number plate. Type your car instead.');
        return json(res, 200, { vehicle });
      }
      // The quote checker's number plate box (docs/QUOTE_CHECK.md). No account needed, so it is limited: 60 an hour per
      // connection (phones on one mobile network, or a whole room on one Wi-Fi, share an address), and 1,500 an hour for the site so nobody
      // can copy the DVLA's records through it. The plate goes to the DVLA only: it is not stored, logged or sent back.
      if (path === '/api/quote-check/car') {
        if (req.method !== 'POST') fail(405, 'Method unavailable.');
        if (!regLookup) fail(404, 'Number plate lookup is not switched on.');
        await site.limit(req, 'quote-check-car', 60, 3600);
        await site.limit(req, 'quote-check-car', 1500, 3600, 'everyone');
        const found = await regLookup.lookupMot((await body(req, 2000)).reg);
        if (!found) fail(404, 'No car found for that number plate. Check it, or choose your car below.');
        return json(res, 200, found);
      }
      if (req.method === 'GET') {
        if (path === '/api/config') return json(res, 200, supabaseConfig());
        // Insurance quote links for the MOT and legal check (lib/insurance.mjs): plain links, or affiliate links once
        // the owner's programme IDs are set.
        if (path === '/api/insurance') return json(res, 200, { options: insuranceOptions() });
        if (path === '/api/example') {
          if (u.search && !matchBuild(catalogue, params))
            fail(404, 'This saved selection is unavailable. Search by car and modification.');
          return json(res, 200, finder.card(finder.saved));
        }
        // Existing viewer links and read-only catalogue endpoints continue to resolve.
        if (path === '/api/build' || path === '/api/guide') {
          const selection = path === '/api/build' && !u.search ? catalogue.demo : params;
          const old = matchBuild(catalogue, selection);
          if (!old) fail(404, 'No matching saved kit.');
          if (path === '/api/build') return json(res, 200, buildSheet(old));
          if (params.kit_id !== old.kit.id) fail(404, 'No fitting guide for this kit.');
          const info = guideInfo(old.kit.guide);
          if (!info.available) fail(409, info.check);
          return json(res, 200, {
            ...info,
            steps: old.kit.guide.steps,
            diagrams: old.kit.guide.diagrams,
          });
        }
        const item = path.match(/^\/api\/products\/([a-f0-9]{32})(\/photo)?$/);
        if (item) {
          const product = await finder.product(item[1]);
          if (!item[2]) return json(res, 200, finder.card(product));
          if (!product.image) fail(404, 'The retailer did not supply a product photo.');
          let file = images.get(product.id);
          if (!file) {
            const imageUrl = new URL(product.image),
              listingUrl = new URL(product.url);
            if (
              imageUrl.protocol === 'http:' &&
              listingUrl.protocol === 'https:' &&
              imageUrl.host === listingUrl.host
            )
              imageUrl.protocol = 'https:';
            try {
              file = await remoteFile(imageUrl.href, {
                maxBytes: 6000000,
                timeout: 13000,
                accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif',
              });
            } catch {
              fail(404, 'Retailer image unavailable.');
            }
            if (!/^image\/(avif|jpeg|png|gif|webp)$/.test(file.type))
              fail(404, 'Retailer image unavailable.');
            if (images.size >= 15) images.delete(images.keys().next().value);
            images.set(product.id, file);
          }
          res.writeHead(200, { 'Content-Type': file.type, 'Cache-Control': 'private, max-age=1800' });
          return res.end(file.buffer);
        }
        const doc = path.match(/^\/api\/booklets\/([a-f0-9]{32})\/([a-f0-9]{32})$/);
        if (doc) {
          const p = await finder.product(doc[1]);
          await guides.get(doc[2], p);
          const file = await store.get('booklet', doc[2]);
          if (!file) fail(404, 'Booklet unavailable.');
          res.writeHead(200, {
            'Content-Type': 'application/pdf',
            'Content-Disposition': 'inline; filename="fitting-booklet.pdf"',
            'Cache-Control': 'private, no-store',
          });
          return res.end(file);
        }
      }
      if (req.method === 'POST' && path.startsWith('/api/')) {
        // Scans cost money per call: when accounts are switched on, only signed-in users can start one.
        if (path === '/api/scan/analyse') await requireSignedIn(req);
        const data = await body(
          req,
          path === '/api/guide' ? 17 * 1024 * 1024 : path === '/api/scan/analyse' ? 16 * 1024 * 1024 : path === '/api/help' ? 5 * 1024 * 1024 : 32000,
        );
        if (path === '/api/scan/analyse') {
          // per-user daily limit, counted in Supabase only once the request is known to be well formed
          validateInput(data);
          const token = bearer(req);
          const auth = { token, ...supabaseConfig(), fetchImpl: options.fetchImpl || fetch };
          await useScan(auth);
          await site.limit(req, 'scan-site', Number(process.env.SCAN_SITE_DAILY_MAX) || 100, 86400, 'all');
          await site.record(req, 'scan_started', '/scan');
          const result = await analyseScan(data, { providers });
          await logUnsupported(result.details, auth);
          await site.record(req, 'scan_finished', '/scan');
          return json(res, 200, result);
        }
        if (path === '/api/search') {
          // JSON whitespace heartbeats prevent idle reverse proxies from discarding a live search.
          const heartbeat = setInterval(() => {
            if (res.destroyed || res.writableEnded) return;
            if (!res.headersSent) res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
            res.write(' ');
          }, options.searchHeartbeatMs || 5000);
          const stop = () => clearInterval(heartbeat);
          res.once('close', stop);
          try {
            const result = await finder.search(data.car, data.mod, async () => {
              await site.limit(req, 'search', 40, 3600);
              await site.limit(req, 'search-day', 80, 86400);
              await site.limit(req, 'search-site', Number(process.env.SEARCH_DAILY_MAX) || 200, 86400, 'all');
            });
            if (!res.destroyed) {
              if (res.headersSent) res.end(JSON.stringify(result));
              else json(res, 200, result);
            }
          } catch (error) {
            if (!res.headersSent) throw error;
            if (!res.destroyed) res.end(JSON.stringify({ error: publicMessage(error, 'Search could not finish. Please retry.', SEARCH_MESSAGES), code: error.code }));
          } finally { stop(); res.off('close', stop); }
          return;
        }
        if (['/api/fitment', '/api/guide', '/api/help'].includes(path)) {
          await site.limit(req, 'finder-ai', 30, 3600);
          await site.limit(req, 'finder-ai-day', 100, 86400);
          await site.limit(req, 'finder-ai-site', Number(process.env.FINDER_AI_DAILY_MAX) || 500, 86400, 'all');
        }
        const p = await finder.product(data.productId);
        if (path === '/api/costs')
          return json(
            res,
            200,
            costSheet(p, data.owned, data.prices, await guides.requirements(p, data.guideId)),
          );
        if (path === '/api/fitment') return json(res, 200, await finder.checkFit(p, data.answer));
        if (path === '/api/guide') {
          const result = await guides.open(p, {
            guideId: data.guideId,
            url: data.manualUrl,
            upload: data.booklet ? booklet(data.booklet) : null,
          });
          return json(res, 200, publicGuide(result));
        }
        if (path === '/api/help') {
          const guide = await guides.get(data.guideId, p);
          const step = guide.steps.find((s) => s.id === data.stepId);
          const question = clean(data.question);
          if (!step || !question || question.length > 1200)
            fail(400, 'Choose a guide step and enter a question of up to 1,200 characters.');
          if (!validPhoto(data.photo))
            fail(400, 'Choose a JPEG, PNG or WebP photo up to 3 MB after resizing.');
          return json(
            res,
            200,
            await answerInstall(providers, p, guide, step, {
              question,
              photo: data.photo,
              history: data.history,
            }),
          );
        }
      }
      if (path.startsWith('/api/')) fail(404, 'Unknown API request.');
      if (!['GET', 'HEAD'].includes(req.method)) fail(405, 'Method unavailable.');
      // the launch video came down on 29 December 2026: old links go to the home page
      if (path === '/launch' || path === '/launch.html') { res.writeHead(302, { Location: '/', 'Cache-Control': 'no-cache' }); return res.end(); }
      // short links to say or show in a video: moddiy.co.uk/tiktok is the waitlist, counted as TikTok on /stats (docs/WAITLIST.md)
      const short = SHORT_LINKS[path.toLowerCase().replace(/\/$/, '')];
      if (short) { res.writeHead(302, { Location: '/waitlist?ref=' + short, 'Cache-Control': 'no-cache' }); return res.end(); }
      // /mot/<car> is a page about one car, one make, or the ranking (lib/mot-pages.mjs). It only changes when we deploy, so
      // Vercel's edge may keep it for a day.
      const motName = /^\/mot\/([a-z0-9-]{1,60})$/.exec(path)?.[1];
      if (motName) {
        const html = await motPage(motName); if (!html) fail(404, 'No such car.');
        res.writeHead(200, { 'Content-Type': types['.html'], 'Cache-Control': 'public, max-age=300, s-maxage=86400, stale-while-revalidate=604800' });
        return res.end(req.method === 'HEAD' ? undefined : html);
      }
      // /plan is someone's build plan (docs/BUILD_PLAN.md). The car and mods are in the address, so there is nothing to keep
      if (path === '/plan') {
        res.writeHead(200, { 'Content-Type': types['.html'], 'Cache-Control': 'private, no-cache' });
        return res.end(req.method === 'HEAD' ? undefined : renderPlan(u.searchParams));
      }
      // /cars is the 3D car library and /cars/<car> one car. Never kept by a cache: a car the owner takes down must go at once
      if (path === '/cars' || path.startsWith('/cars/')) {
        const html = await cars.page(path, u.searchParams); if (!html) fail(404, 'No such car.');
        res.writeHead(200, { 'Content-Type': types['.html'], 'Cache-Control': 'private, no-cache' });
        return res.end(req.method === 'HEAD' ? undefined : html);
      }
      // /shops/<slug> is a fitter's public page (docs/SHOP_PAGES.md): public/shop.html with the shop's name in its title
      const shopPage = /^\/shops\/[a-z0-9-]{1,60}$/.test(path) ? path.slice(7) : '';
      // /c/<handle> is one car's page
      const carHandle = /^\/c\/([a-z0-9-]{3,30})$/.exec(path)?.[1] || '';
      const file = resolve(
        publicRoot,
        '.' + (finderPaths.includes(path) ? '/finder.html' : path === '/' ? '/index.html' : path === '/b' ? '/studio.html' : path === '/d' ? '/diary.html' : carHandle ? '/car-page.html' : shopPage ? '/shop.html' : studioPages[path] || ideasPage(path) || decodeURIComponent(path)),
      );
      if (!file.startsWith(resolve(publicRoot) + sep) || !types[extname(file)])
        fail(404, 'File unavailable.');
      let data = await readFile(file);
      // /b is a shared build link (public/share.js): the studio, with its own title and preview text for WhatsApp,
      // iMessage and X. It has its own path because on Vercel /studio is a plain static file that never reaches this server.
      if (path === '/b') data = await sharedStudio(data, u.searchParams);
      // /d?id=<diary> is a public build diary's share link: the diary page with the diary's own preview text and photo
      if (path === '/d') data = await sharedDiary(data, u.searchParams.get('id'), { store: diaryStore, host: req.headers.host, record: () => site.record(req, 'share_opened', '/d') });
      if (carHandle) {
        const found = await carPages.find(carHandle);
        if (!found) fail(404, 'No such car page.');
        data = sharedCarPage(data, found, req.headers.host); await site.record(req, 'share_opened', '/c');
      }
      if (shopPage) {
        const shop = site.shops ? await site.shops.find(shopPage) : null;
        if (!shop) fail(404, 'No such shop.');
        data = shopMeta(data, shop);
      }
      res.writeHead(200, { 'Content-Type': types[extname(file)], 'Cache-Control': 'no-cache' });
      res.end(req.method === 'HEAD' ? undefined : data);
    } catch (e) {
      if (res.headersSent || res.destroyed) return;
      const status = e instanceof WorkshopError ? e.status : e.code === 'ENOENT' || e.code === 'EISDIR' ? 404 : e instanceof URIError ? 400 : 500;
      if (await errorPage(req, res, status)) return;
      if (e instanceof WorkshopError)
        {
          if (e.provider) console.error('provider failure', e.provider, e.code, e.status, e.message);
          return json(res, e.status, { error: publicMessage(e), code: e.code });
        }
      if (e.code === 'ENOENT' || e.code === 'EISDIR')
        return json(res, 404, { error: 'File unavailable.' });
      if (e instanceof URIError) return json(res, 400, { error: 'Invalid URL.' });
      json(res, 500, { error: 'The workshop could not complete this request. Try again.' });
    }
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const port = Number(process.env.PORT || 3000);
  // --private-cars (npm run local:cars) adds the prototype cars, and then only this computer can open the site, not the whole network
  const own = process.argv.includes('--private-cars'), from = './scripts/cars/private.mjs';
  createApp(await readCatalogue(), {
    cacheDir: process.env.PITLANE_CACHE_DIR || resolve('.pitlane-cache'), ...(own ? { privateCars: (await import(from)).privateCars } : {}),
  }).listen(port, own ? '127.0.0.1' : '0.0.0.0', () => console.log('ModDIY is running on port ' + port + (own ? ', with the prototype cars, for this computer only' : '')));
}
// On Vercel the platform imports this file and serves its default export; public/ is also served as static files.
export default process.env.VERCEL
  ? createApp(await readCatalogue(), { cacheDir: process.env.PITLANE_CACHE_DIR || '/tmp/pitlane-cache' })
  : undefined;
