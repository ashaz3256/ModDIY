// Insurance quote links (lib/insurance.mjs, public/insurance-quotes.js, docs/INSURANCE.md).
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { INSURERS, insuranceOptions } from '../lib/insurance.mjs';
import { insuranceHtml, loadInsurance } from '../public/insurance-quotes.js';
import { EVENT_NAMES } from '../lib/site/routes.mjs';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('with no settings every link is a plain https link to the insurer and nothing is marked sponsored', () => {
  const list = insuranceOptions({});
  assert.equal(list.length, INSURERS.length);
  for (const o of list) {
    assert.equal(o.sponsored, false, o.id);
    assert.equal(o.url, INSURERS.find((i) => i.id === o.id).url);
    assert.match(o.url, /^https:\/\//);
  }
  assert.ok(list.some((o) => o.kind === 'compare') && list.some((o) => o.kind === 'specialist'));
});

test('an Awin programme is tagged only when the publisher ID is set and that advertiser is listed as approved', () => {
  const onlyId = insuranceOptions({ AWIN_PUBLISHER_ID: '123456' });
  assert.ok(onlyId.every((o) => !o.sponsored), 'an ID alone tags nothing');
  const list = insuranceOptions({ AWIN_PUBLISHER_ID: '123456', AWIN_PROGRAMMES: 'eurocarparts, GoCompare' });
  const gc = list.find((o) => o.id === 'gocompare');
  assert.equal(gc.sponsored, true);
  const u = new URL(gc.url);
  assert.equal(u.hostname, 'www.awin1.com');
  assert.equal(u.searchParams.get('awinmid'), '117439');
  assert.equal(u.searchParams.get('awinaffid'), '123456');
  assert.equal(u.searchParams.get('ued'), 'https://www.gocompare.com/car-insurance/');
  assert.equal(list.find((o) => o.id === 'moneysupermarket').sponsored, false, 'not approved yet');
  assert.ok(insuranceOptions({ AWIN_PUBLISHER_ID: '12ab', AWIN_PROGRAMMES: 'gocompare' }).every((o) => !o.sponsored), 'bad ID');
});

test('INSURANCE_LINKS sets direct partner links and wins over Awin; anything malformed is ignored', () => {
  const list = insuranceOptions({
    AWIN_PUBLISHER_ID: '123456',
    AWIN_PROGRAMMES: 'gocompare',
    INSURANCE_LINKS: JSON.stringify({ adrianflux: 'https://partner.example.co.uk/af?ref=moddiy', gocompare: 'https://track.example.com/gc', keithmichaels: 'http://insecure.example.com/', greenlight: 'javascript:alert(1)', nobody: 'https://x.example.com/' }),
  });
  const by = Object.fromEntries(list.map((o) => [o.id, o]));
  assert.deepEqual([by.adrianflux.url, by.adrianflux.sponsored], ['https://partner.example.co.uk/af?ref=moddiy', true]);
  assert.equal(by.gocompare.url, 'https://track.example.com/gc');
  assert.equal(by.keithmichaels.sponsored, false);
  assert.equal(by.greenlight.sponsored, false);
  assert.equal(list.length, INSURERS.length);
  for (const bad of ['not json', '[]', '"x"', 'null']) assert.ok(insuranceOptions({ INSURANCE_LINKS: bad }).every((o) => !o.sponsored), bad);
});

test('the box escapes text, marks sponsored links, says when a link may pay a commission, and drops non-https links', () => {
  const opts = insuranceOptions({ AWIN_PUBLISHER_ID: '123456', AWIN_PROGRAMMES: 'gocompare' });
  const html = insuranceHtml(opts, { declare: 3 });
  assert.match(html, /3 mods in this build are worth telling your insurer about/);
  assert.match(html, /rel="sponsored noopener"[^>]*data-insurer="gocompare"/);
  assert.match(html, /rel="noopener"[^>]*data-insurer="adrianflux"/);
  assert.match(html, /may pay ModDIY a commission/);
  assert.doesNotMatch(insuranceHtml(insuranceOptions({})), /commission/, 'no commission line when nothing is tagged');
  assert.match(insuranceHtml(insuranceOptions({}), { declare: 1 }), /1 mod in this build is worth/);
  assert.match(insuranceHtml(insuranceOptions({}), { declare: 2, where: 'you picked' }), /2 mods you picked are worth/);
  const evil = insuranceHtml([{ id: 'x', name: '<img src=x onerror=1>', kind: 'compare', note: '"', url: 'https://a.example.com/' }, { id: 'y', name: 'Y', url: 'javascript:alert(1)' }]);
  assert.doesNotMatch(evil, /<img/);
  assert.doesNotMatch(evil, /javascript:/);
  assert.equal(insuranceHtml([]), '');
});

test('the client loads the list once and copes with a failed request', async () => {
  let calls = 0;
  const fake = async () => { calls++; return { ok: false }; };
  assert.deepEqual(await loadInsurance(fake), []);
  assert.deepEqual(await loadInsurance(fake), []);
  assert.equal(calls, 1);
});

test('insurance_clicked is counted everywhere the event names live', () => {
  assert.ok(EVENT_NAMES.includes('insurance_clicked'));
  assert.match(read('public/site.js'), /'insurance_clicked'/);
  assert.match(read('supabase/schema.sql'), /'insurance_clicked'/);
  assert.ok(readdirSync(new URL('../supabase/migrations/', import.meta.url)).includes('2026-12-15-insurance-events.sql'));
  assert.match(read('public/stats.html'), /insurance_clicked: 'Clicks to an insurer'/);
});

test('the studio legal check and /mod-check show the insurer links, and the server serves them', () => {
  const studio = read('public/studio.html');
  assert.match(studio, /import \{ showInsurance \} from '\/insurance-quotes\.js'/);
  assert.match(studio, /showInsurance\(\$\('lIns'\)/);
  const check = read('public/mod-check.html');
  assert.match(check, /import \{ showInsurance \} from '\/insurance-quotes\.js'/);
  assert.match(check, /id="ins"/);
  assert.match(read('server.mjs'), /path === '\/api\/insurance'\) return json\(res, 200, \{ options: insuranceOptions\(\) \}\)/);
});
