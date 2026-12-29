// What keeps the home page, /garage and /waitlist quick and still on a phone (docs/PERFORMANCE.md). Reads files only.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import test from 'node:test';

const at = (p) => new URL('../public/' + p, import.meta.url), read = (p) => readFileSync(at(p), 'utf8');

test('the home page has no photo to wait for, and the waitlist\'s comes in phone sizes, keeps its place and loads first', () => {
  assert.doesNotMatch(read('index.html'), /<img|golf/i, 'the owner took the Golf off the home page');
  for (const page of ['waitlist.html']) {
    const img = /<main[\s\S]*?(<img [^>]*>)/.exec(read(page))[1], set = /srcset="([^"]+)"/.exec(img)[1].split(', ').map((x) => x.split(' '));
    assert.match(img, /width="\d+" height="\d+"/, page); assert.match(img, /fetchpriority="high"/, page); assert.match(img, /sizes="[^"]+"/, page); assert.doesNotMatch(img, /loading="lazy"/, page);
    for (const [file, w] of set) { const size = statSync(at(file.slice(1))).size; if (parseInt(w) <= 800) assert.ok(size < 60 * 1024, `${file} is ${size} bytes`); }
    assert.ok(set.length >= 3, page);
  }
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
