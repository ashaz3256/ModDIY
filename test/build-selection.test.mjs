import test from 'node:test';
import assert from 'node:assert/strict';
import { buildUrl, normaliseMods, readBuildMods } from '../public/build-selection.js';
import { buildResultsView } from '../public/views.js';
test('viewer handoff preserves all selections, finish, order and fitter-only status', () => {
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
test('ordered sections retain empty, failed and fitter-only selections and escape their labels', () => {
  const html = buildResultsView(
    [
      { mod: '<spoiler>', status: 'ready', products: [] },
      { mod: 'Mirror caps', status: 'error', error: 'Provider unavailable', products: [] },
      { mod: 'Suspension', status: 'fitter', products: [] },
    ],
    [],
  );
  assert.ok(html.indexOf('id="build-mod-0"') < html.indexOf('id="build-mod-1"'));
  assert.match(html, /&lt;spoiler&gt;/);
  assert.match(html, /No matching products/);
  assert.match(html, /Retry this mod/);
  assert.match(html, /Professional fitting required/);
});
