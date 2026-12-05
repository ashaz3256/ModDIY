import test from 'node:test';
import assert from 'node:assert/strict';
import { buildUrl, normaliseMods, readBuildMods, parseModText } from '../public/build-selection.js';
import { buildResultsView, resultsView } from '../public/views.js';
test('viewer handoff preserves all selections, finish, order and legacy metadata', () => {
  const items = [
    { mod: 'Gloss black spoiler' },
    { mod: 'Mirror caps & covers' },
    { mod: 'Lowered stance', fitterOnly: true },
  ];
  const url = new URL(buildUrl('2018 Audi A3 8V', items), 'http://local');
  assert.equal(url.searchParams.get('car'), '2018 Audi A3 8V');
  assert.deepEqual(readBuildMods(url.searchParams), normaliseMods(items));
  assert.equal(readBuildMods(new URLSearchParams('mod=spoiler')), null);
  assert.deepEqual(
    readBuildMods(new URLSearchParams('mod=spoiler&mod=mirror+caps')).map((m) => m.mod),
    ['spoiler', 'mirror caps'],
  );
});
test('invalid build payloads fail clearly and exact duplicate mods search once', () => {
  assert.throws(
    () => readBuildMods(new URLSearchParams('mods=broken')),
    /invalid modification list/,
  );
  assert.throws(() => normaliseMods(Array(33).fill('spoiler')));
  assert.throws(() => normaliseMods(['a'.repeat(181)]));
  assert.deepEqual(
    normaliseMods([' Spoiler ', 'spoiler', 'Mirror caps']).map((m) => m.mod),
    ['Spoiler', 'Mirror caps'],
  );
});
test('ordered sections retain empty, failed and queued selections and escape their labels', () => {
  const html = buildResultsView(
    [
      { mod: '<spoiler>', status: 'ready', products: [] },
      { mod: 'Mirror caps', status: 'error', error: 'Provider unavailable', products: [] },
      { mod: 'Suspension', status: 'waiting', products: [] },
    ],
    [],
  );
  assert.ok(html.indexOf('id="build-mod-0"') < html.indexOf('id="build-mod-1"'));
  assert.match(html, /&lt;spoiler&gt;/);
  assert.match(html, /No matching products/);
  assert.match(html, /Retry this mod/);
  assert.match(html, /Included in this search/);
});

test('one submission separates all requested parts without splitting positional descriptions', () => {
  assert.deepEqual(
    parseModText('black spoiler, mirror caps + bronze wheels; roof wrap\nside skirts').map(
      (m) => m.mod,
    ),
    ['black spoiler', 'mirror caps', 'bronze wheels', 'roof wrap', 'side skirts'],
  );
  assert.deepEqual(
    parseModText('black spoiler and mirror caps').map((m) => m.mod),
    ['black spoiler', 'mirror caps'],
  );
  assert.deepEqual(
    parseModText('front and rear spoiler').map((m) => m.mod),
    ['front and rear spoiler'],
  );
  assert.equal(parseModText('spoiler,19 inch wheels').length, 2);
  assert.equal(
    parseModText('Lowered stance', [{ mod: 'Lowered stance', fitterOnly: true }])[0].fitterOnly,
    true,
  );
});

test('provider limits are not described as an absence of matching products', () => {
  const html = resultsView([], 'live', 5, 'Usage limit reached', [{ id: 'ebay', label: 'eBay UK', status: 'partial', message: 'Usage limit reached', searchUrl: 'https://www.ebay.co.uk/sch/i.html?_nkw=calipers', usable: 0, candidates: 5 }]);
  assert.match(html, /Search temporarily limited/);
  assert.match(html, /Search on eBay UK/);
  assert.doesNotMatch(html, /No matching products/);
});
