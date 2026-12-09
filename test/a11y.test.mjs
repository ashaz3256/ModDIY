// Screen-reader helpers shared by /scan and /studio (public/a11y.js). The browser side is checked by npm run test:e2e.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { colourName, colourPhrase } from '../public/a11y.js';

test('colour pickers are read as a colour name, not only a hex code', () => {
  const cases = {
    '#000000': 'black', '#111111': 'black', '#303238': 'dark grey', '#828484': 'grey', '#b4b8bd': 'light grey', '#ffffff': 'white',
    '#c8141b': 'red', '#0f2a5c': 'dark blue', '#9fc3ff': 'light blue', '#1e5e3a': 'dark green', '#ffcf33': 'yellow',
    '#ff8800': 'orange', '#6b4423': 'brown', '#7b3fa0': 'purple', '#f5a9c8': 'light pink', '#14a0a0': 'turquoise',
  };
  for (const [hex, name] of Object.entries(cases)) assert.equal(colourName(hex), name, hex);
  assert.equal(colourName('#C8141B'), 'red'); // either case
  assert.equal(colourPhrase('#0F2A5C'), 'dark blue, #0f2a5c');
  for (const bad of ['', null, undefined, '#fff', 'red', '#12345g']) { assert.equal(colourName(bad), ''); assert.equal(colourPhrase(bad), ''); }
});

test('the helper loads outside a browser (no document) and every page that needs it imports it', () => {
  for (const page of ['public/scan.html', 'public/studio.html']) {
    const html = readFileSync(new URL('../' + page, import.meta.url), 'utf8');
    assert.match(html, /from ["']\/a11y\.js["']/, page);
    assert.equal((html.match(/<main>/g) || []).length, 1, page + ' has one main landmark');
    // a label pointing at a hidden file input cannot be reached with the keyboard; real buttons open the picker
    assert.doesNotMatch(html, /<label[^>]*for="(pick|scanFile)"/, page);
  }
});
