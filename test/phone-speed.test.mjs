// What keeps the home page, /garage and /waitlist quick and still on a phone (docs/PERFORMANCE.md). Reads files only.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

const at = (p) => new URL('../public/' + p, import.meta.url), read = (p) => readFileSync(at(p), 'utf8');

test('no picture of the owner\'s car is on the site, so the home page and waitlist have no photo to wait for', () => {
  for (const page of ['index.html', 'waitlist.html']) assert.doesNotMatch(read(page), /<img|<picture|golf/i, page);
  let seen = 0;
  for (const f of readdirSync(at(''), { recursive: true }).map(String).map((x) => x.replaceAll('\\', '/'))) {
    if (f.startsWith('vendor/')) continue; seen++;
    assert.doesNotMatch(f, /^demo\/|showcase-render|golf-(front|left|right|rear|build)/, f);
    if (/\.(html|js|css|json|xml|webmanifest)$/.test(f)) assert.doesNotMatch(read(f), /\/demo\/|showcase-render|golf-(front|left|right|rear|build)\.|\b(our|try our|use our) Golf\b/i, f);
  }
  assert.ok(seen > 100, 'looked at ' + seen);
  // the only car photo left is the parts finder's illustration of a Mk7 GTI; anything new has to be added here on purpose
  const photos = readdirSync(at('assets')).filter((x) => /\.(jpe?g|png|webp|avif|gif)$/.test(x)).sort();
  assert.deepEqual(photos, ['golf-gti.webp', 'mirror-caps.webp', 'mirror-carrier.webp', 'mirror-fitted.webp', 'mirror-glass.webp', 'moddiy-share.png', 'pitlane.png']);
});

test('the page does not jump: the menu waits out of sight for site.js, and only on pages that load it', () => {
  assert.match(read('site.css'), /@media \(max-width:720px\) and \(scripting:enabled\) \{ \.site-header:not\(\.has-menu\) nav\[aria-label="Main"\] \{ display:none; \}/);
  let seen = 0;
  for (const f of readdirSync(at(''), { recursive: true }).map(String).filter((x) => x.endsWith('.html'))) { const html = read(f); if (!html.includes('class="site-header"')) continue; seen++; assert.match(html, /<script src="\/site\.js" defer><\/script>/, f + ' would have no menu on a phone'); }
  assert.ok(seen > 50, 'looked at ' + seen);
});

test('until Barlow arrives, text is set in the phone\'s own font at the same size', () => {
  const css = read('light.css'); assert.equal(/Barlow, system-ui/.test(css), false, 'a rule without the stand-in would move when the font arrives');
  for (const name of ['Barlow Arial', 'Barlow Roboto']) assert.match(css, new RegExp(`@font-face \\{ font-family:"${name}";[^}]*size-adjust:`));
});

test('Barlow is served by us: nothing asks Google for a font, and every file the styles name is here with its licence', () => {
  let seen = 0;
  for (const dir of ['../public/', '../lib/']) for (const f of readdirSync(new URL(dir, import.meta.url), { recursive: true }).map(String)) {
    if (!/\.(html|css|m?js)$/.test(f) || /^vendor[\\/]three/.test(f)) continue; seen++;
    assert.doesNotMatch(readFileSync(new URL(dir + f.replaceAll('\\', '/'), import.meta.url), 'utf8'), /fonts\.(googleapis|gstatic)\.com/, f);
  }
  assert.ok(seen > 150, 'looked at ' + seen);
  const faces = [...read('light.css').matchAll(/@font-face \{ font-family:Barlow; font-weight:(\d+); font-display:swap; src:url\(\/(assets\/fonts\/[\w-]+\.woff2)\) format\("woff2"\); unicode-range:([^;]+); \}/g)];
  assert.deepEqual(faces.map((x) => x[1]).sort(), ['400', '400', '500', '500', '600', '600', '700', '700', '800', '800'], 'five weights, each in basic Latin and accented letters');
  const { headers } = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')), kept = headers.find((h) => h.headers.some((x) => x.key === 'Cache-Control' && /max-age=31536000, immutable/.test(x.value)));
  for (const [, weight, file, range] of faces) {
    const data = readFileSync(at(file)); assert.equal(data.toString('latin1', 0, 4), 'wOF2', file); assert.ok(data.length < 17_000, `${file} is ${data.length} bytes: Google sends phones about 15 KB a weight and computers 22 KB; ours are the phone ones`);
    assert.match(file, new RegExp(`-v\\d+-${weight}(-ext)?\\.woff2$`)); assert.match('/' + file, new RegExp('^' + kept.source + '$'), 'kept for a year, so a phone fetches it once');
    assert.equal(/U\+0000-00FF/.test(range), !file.includes('-ext'), file);
  }
  assert.match(read('assets/fonts/barlow-LICENSE.txt'), /Barlow Project Authors[\s\S]+SIL OPEN FONT LICENSE Version 1\.1/);
  // a page with Barlow in it has to load the file that brings it
  for (const f of readdirSync(at(''), { recursive: true }).map(String).filter((x) => x.endsWith('.html'))) if (/Barlow(?! Condensed)/.test(read(f))) assert.match(read(f), /href="\/light\.css"/, f);
});
