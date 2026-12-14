import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { validateCatalogue, validateCatalogueGuide, validateGuidesFile, httpsUrl } from '../lib/guide-schema.mjs';

const publicDir = fileURLToPath(new URL('../public/', import.meta.url));
const guides = JSON.parse(await readFile(new URL('../public/guides.json', import.meta.url), 'utf8'));
const catalogue = JSON.parse(await readFile(new URL('../data/catalogue.json', import.meta.url), 'utf8'));
const copy = (v) => structuredClone(v);
const has = (problems, pattern) => assert.ok(problems.some((p) => pattern.test(p)), 'expected a problem matching ' + pattern + ' in:\n' + problems.join('\n'));

test('public/guides.json is valid: every step list has a named, public source', () => {
  assert.deepEqual(validateGuidesFile(guides), []);
});

test('data/catalogue.json guides are valid: every step traces to a source page, diagrams exist', () => {
  assert.deepEqual(validateCatalogue(catalogue, { publicDir }), []);
  assert.ok(catalogue.kits.length >= 1);
});

test('guides.json: steps without a source are rejected', () => {
  const g = copy(guides);
  g.mods.spoiler = { steps: ['Remove the old spoiler carefully before fitting the new one.'] };
  has(validateGuidesFile(g), /no source is given/);
});

test('guides.json: a source without a name or a public link is rejected', () => {
  const steps = ['Remove the old spoiler carefully before fitting the new one.'];
  for (const [source, pattern] of [
    [{ url: 'https://maker.co.uk/manual.pdf' }, /needs a name/],
    [{ name: 'Maker manual' }, /public https address/],
    [{ name: 'Maker manual', url: 'http://maker.co.uk/manual.pdf' }, /public https address/],
    [{ name: 'Maker manual', url: 'https://localhost/manual.pdf' }, /public https address/],
    [{ name: 'Maker manual', url: 'https://user:pw@maker.co.uk/m.pdf' }, /public https address/],
    ['Maker manual', /source with a name and link/],
  ]) {
    const g = copy(guides);
    g.mods.spoiler = { steps, source };
    has(validateGuidesFile(g), pattern);
  }
});

test('guides.json: empty, blank or non-text steps are rejected', () => {
  const source = { name: 'Maker manual', url: 'https://maker.co.uk/manual.pdf' };
  for (const steps of [[], ['x'], [''], [42], 'not a list']) {
    const g = copy(guides);
    g.mods.spoiler = { steps, source };
    assert.ok(validateGuidesFile(g).length, JSON.stringify(steps));
  }
});

test('guides.json: a source with no steps, a bad kit link or an invented-looking price is rejected', () => {
  const g = copy(guides);
  g.mods.spoiler = { source: { name: 'Maker manual', url: 'https://maker.co.uk/manual.pdf' } };
  has(validateGuidesFile(g), /no steps from it/);
  for (const price of ['cheap', '12', '£12.5', '$12.00', '£1,200.00']) {
    const k = copy(guides);
    k.mods.spoiler = { kit: { name: 'Maker cap', url: 'https://maker.co.uk/cap', price } };
    has(validateGuidesFile(k), /price must look like/);
  }
  const k = copy(guides);
  k.mods.spoiler = { kit: { name: 'Maker cap', url: 'javascript:alert(1)', price: '£12.50' } };
  has(validateGuidesFile(k), /kit link/);
  const ok = copy(guides);
  ok.mods.spoiler = { kit: { name: 'Maker cap', url: 'https://maker.co.uk/cap', price: '£129.00' }, steps: ['Remove the old spoiler carefully before fitting the new one.'], source: { name: 'Maker manual', url: 'https://maker.co.uk/manual.pdf' } };
  assert.deepEqual(validateGuidesFile(ok), []);
});

test('guides.json: structural damage is reported rather than thrown', () => {
  for (const bad of [null, [], 'x', {}, { cats: [], mods: {} }, { cats: {}, mods: 5 }, { cats: { front: 'text' }, mods: {} }])
    assert.ok(validateGuidesFile(bad).length > 0, JSON.stringify(bad));
  const g = copy(guides);
  g.cats.front.what = 'short';
  has(validateGuidesFile(g), /sentence/);
});

test('catalogue guide: a step with no page (no source) is rejected', () => {
  const guide = copy(catalogue.kits[0].guide);
  delete guide.steps[1].page;
  has(validateCatalogueGuide(guide, { publicDir }), /step 2.*source/);
});

test('catalogue guide: a step whose page has no source note is rejected', () => {
  const guide = copy(catalogue.kits[0].guide);
  guide.steps[0].page = 99;
  has(validateCatalogueGuide(guide, { publicDir }), /page 99 has no source note/);
});

test('catalogue guide: out-of-order and duplicate steps are rejected', () => {
  const a = copy(catalogue.kits[0].guide);
  a.steps.push({ ...a.steps[0], id: 'late' }, { ...a.steps[0], id: 'later', page: 1 });
  has(validateCatalogueGuide(a, { publicDir }), /out of order|no source note/);
  const b = copy(catalogue.kits[0].guide);
  b.steps[1].id = b.steps[0].id;
  has(validateCatalogueGuide(b, { publicDir }), /duplicate id/);
});

test('catalogue guide: missing diagram files, unknown diagram keys and missing alt text are rejected', () => {
  const a = copy(catalogue.kits[0].guide);
  const key = Object.keys(a.diagrams)[0];
  a.diagrams[key].image = '/assets/does-not-exist.webp';
  has(validateCatalogueGuide(a, { publicDir }), /does not exist/);
  const b = copy(catalogue.kits[0].guide);
  b.steps[0].diagram = 'nonsense';
  has(validateCatalogueGuide(b, { publicDir }), /unknown diagram/);
  const c = copy(catalogue.kits[0].guide);
  c.diagrams[Object.keys(c.diagrams)[0]].alt = '';
  has(validateCatalogueGuide(c, { publicDir }), /alt text/);
});

test('catalogue guide: a bad source link, no steps or no source notes is rejected', () => {
  const a = copy(catalogue.kits[0].guide);
  a.url = 'http://insecure.example.com/x.pdf';
  has(validateCatalogueGuide(a, { publicDir }), /public https/);
  const b = copy(catalogue.kits[0].guide);
  b.steps = [];
  has(validateCatalogueGuide(b, { publicDir }), /no steps/);
  const c = copy(catalogue.kits[0].guide);
  c.sourceNotes = [];
  has(validateCatalogueGuide(c, { publicDir }), /sourceNotes/);
  has(validateCatalogueGuide(null), /no guide/);
});

test('catalogue guide: help topics need lowercase trigger words, an answer and a page', () => {
  const g = copy(catalogue.kits[0].guide);
  g.helpTopics.push({ mentions: ['Glue'], answer: 'ok', page: 0 });
  const problems = validateCatalogueGuide(g, { publicDir });
  has(problems, /lowercase/);
  has(problems, /needs an answer/);
  has(problems, /booklet page/);
});

test('an unmatched saved kit may have no steps but must say what to check', () => {
  assert.deepEqual(validateCatalogueGuide({ status: 'missing', check: 'Ask the supplier for the booklet.' }), []);
});

test('httpsUrl accepts only public https links', () => {
  assert.equal(httpsUrl('https://www.maxtondesign.co.uk/pdf/manual.pdf'), true);
  for (const bad of ['http://a.co.uk/x', 'https://localhost/x', 'https://192.168.1.2/x', 'ftp://a.co.uk', '', null, 'x', 'https://intranet/x'])
    assert.equal(httpsUrl(bad), false, String(bad));
});
