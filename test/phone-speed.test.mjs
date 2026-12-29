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
