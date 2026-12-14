import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creditParts } from '../public/model-credit.js';

const cars = JSON.parse(readFileSync(new URL('../public/models/cars.json', import.meta.url)));

test('every demo car credits title, author, source and licence with links, and says what changed', () => {
  for (const car of cars) {
    assert.ok(car.sources?.length, car.id + ' has sources');
    for (const s of car.sources) {
      for (const k of ['title', 'url', 'author', 'authorUrl', 'licence', 'licenceUrl', 'file']) assert.ok(s[k], `${car.id} source ${k}`);
      assert.match(s.url, /^https:\/\/sketchfab\.com\/3d-models\//);
      assert.equal(s.licenceUrl, 'https://creativecommons.org/licenses/by/4.0/');
    }
    assert.match(car.changes, /Modified by ModDIY/);
    const parts = creditParts(car);
    const links = parts.filter(p => p.href).map(p => p.href);
    for (const s of car.sources) for (const u of [s.url, s.authorUrl, s.licenceUrl]) assert.ok(links.includes(u), `${car.id} links ${u}`);
    assert.match(parts.map(p => p.text).join(''), /Modified by ModDIY/);
  }
});

test('the credits page lists every model file and source link', () => {
  const page = readFileSync(new URL('../public/credits.html', import.meta.url), 'utf8');
  for (const car of cars) for (const s of car.sources) { assert.ok(page.includes(s.url), s.url); assert.ok(page.includes(s.file), s.file); }
  assert.match(page, /not affiliated with or endorsed by Volkswagen AG, BMW AG/);
});

test('credit falls back to plain text, and drops links that are not https', () => {
  assert.deepEqual(creditParts({ credit: 'Made by me' }), [{ text: 'Made by me' }]);
  assert.deepEqual(creditParts(null), []);
  const parts = creditParts({ sources: [{ title: 'T', url: 'javascript:alert(1)', author: 'A', authorUrl: 'https://x.test', licence: 'L', licenceUrl: 'https://l.test' }], changes: 'C' });
  assert.ok(!parts.some(p => p.href && !p.href.startsWith('https://')));
});
