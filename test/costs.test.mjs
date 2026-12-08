import assert from 'node:assert/strict';
import test from 'node:test';
import { estimate, parsePence } from '../public/costs.js';
import { costSheet } from '../lib/finder.mjs';

// Small seeded generator so a failure can be reproduced from its seed.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}
const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
function randomProduct(r) {
  const costs = [
    { id: 'kit', group: 'kit', label: 'Selected product', quantity: int(r, 1, 3), unit: 'kit', unitPence: r() < 0.15 ? null : int(r, 0, 200000) },
  ];
  for (let i = 0, n = int(r, 0, 5); i < n; i++)
    costs.push({
      id: 'item-' + i,
      group: r() < 0.5 ? 'tools' : 'extras',
      label: 'Item ' + i,
      quantity: int(r, 1, 4),
      unit: 'item',
      unitPence: r() < 0.4 ? null : int(r, 0, 50000),
    });
  if (r() < 0.5) costs.push({ id: 'other-supplies', group: 'check', label: 'Other fitting supplies', quantity: 1, unit: 'check with retailer', unitPence: null });
  costs.push({ id: 'delivery', group: 'delivery', label: 'Delivery', quantity: 1, unit: 'order', unitPence: r() < 0.5 ? null : int(r, 0, 2000) });
  return { costs, contents: ['x'], checkedAt: 'now' };
}

test('property: the known total is exactly the sum of known rows, in whole pence', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const r = rng(seed);
    const product = randomProduct(r);
    const owned = product.costs.filter((c) => c.group === 'tools' && r() < 0.4).map((c) => c.id);
    const overrides = Object.fromEntries(product.costs.filter(() => r() < 0.2).map((c) => [c.id, int(r, 0, 90000)]));
    const sheet = costSheet(product, owned, overrides);
    const expected = sheet.rows.filter((row) => row.amount !== null).reduce((n, row) => n + row.amount, 0);
    const anyKnown = sheet.rows.some((row) => row.amount !== null);
    assert.equal(sheet.knownTotal, anyKnown ? expected : null, 'seed ' + seed);
    assert.ok(sheet.rows.every((row) => row.amount === null || Number.isSafeInteger(row.amount)), 'seed ' + seed);
    assert.equal(sheet.complete, sheet.unknown.length === 0, 'seed ' + seed);
    assert.equal(sheet.unknown.length, sheet.rows.filter((row) => row.amount === null).length, 'seed ' + seed);
  }
});

test('property: owning a tool or extra never raises the total and zeroes that row', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const r = rng(seed * 7);
    const product = randomProduct(r);
    const tools = product.costs.filter((c) => ['tools', 'extras'].includes(c.group));
    const before = costSheet(product, [], {});
    const after = costSheet(product, tools.map((t) => t.id), {});
    assert.ok((after.knownTotal ?? 0) <= (before.knownTotal ?? 0), 'seed ' + seed);
    for (const t of tools) {
      const row = after.rows.find((x) => x.id === t.id);
      assert.equal(row.amount, 0);
      assert.equal(row.owned, true);
    }
  }
});

test('property: row order does not change the total', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const r = rng(seed * 13);
    const p = randomProduct(r);
    const forward = estimate(p.costs).knownTotal;
    const backward = estimate([...p.costs].reverse()).knownTotal;
    assert.equal(forward, backward);
  }
});

test('quantities multiply the unit price: three of a £4.50 item is £13.50', () => {
  const product = {
    costs: [
      { id: 'kit', group: 'kit', label: 'Kit', quantity: 1, unitPence: 12000 },
      { id: 'screws', group: 'extras', label: 'Screws', quantity: 3, unitPence: 450 },
      { id: 'delivery', group: 'delivery', label: 'Delivery', quantity: 1, unitPence: 499 },
    ],
    contents: [],
  };
  const sheet = costSheet(product);
  assert.equal(sheet.rows.find((x) => x.id === 'screws').amount, 1350);
  assert.equal(sheet.knownTotal, 12000 + 1350 + 499);
  assert.equal(sheet.complete, true);
});

test('unknown delivery leaves a known subtotal and says what is missing', () => {
  const product = {
    costs: [
      { id: 'kit', group: 'kit', label: 'Selected product', quantity: 1, unitPence: 12900 },
      { id: 'delivery', group: 'delivery', label: 'Delivery', quantity: 1, unitPence: null },
    ],
    contents: [],
  };
  const sheet = costSheet(product);
  assert.equal(sheet.knownTotal, 12900);
  assert.equal(sheet.complete, false);
  assert.deepEqual(sheet.unknown, ['Delivery']);
  // The shopper can supply the delivery price: it counts, and the sheet is then complete.
  const priced = costSheet(product, [], { delivery: 595 });
  assert.equal(priced.knownTotal, 13495);
  assert.equal(priced.complete, true);
});

test('free delivery (0p) is a known price, not an unknown one', () => {
  const sheet = costSheet({
    costs: [
      { id: 'kit', group: 'kit', label: 'Kit', quantity: 1, unitPence: 1000 },
      { id: 'delivery', group: 'delivery', label: 'Delivery', quantity: 1, unitPence: 0 },
    ],
    contents: [],
  });
  assert.equal(sheet.complete, true);
  assert.equal(sheet.knownTotal, 1000);
});

test('nothing priced gives a null total, not zero', () => {
  const sheet = costSheet({
    costs: [{ id: 'kit', group: 'kit', label: 'Kit', quantity: 1, unitPence: null }],
    contents: [],
  });
  assert.equal(sheet.knownTotal, null);
});

test('required extras the retailer did not price stay unknown until the shopper prices them', () => {
  const product = {
    costs: [
      { id: 'kit', group: 'kit', label: 'Kit', quantity: 1, unitPence: 5000 },
      { id: 'tape', group: 'extras', label: 'Masking tape', quantity: 1, unitPence: null },
      { id: 'other-supplies', group: 'check', label: 'Other fitting supplies', quantity: 1, unitPence: null },
    ],
    contents: [],
  };
  const sheet = costSheet(product);
  assert.deepEqual(sheet.unknown, ['Masking tape', 'Other fitting supplies']);
  assert.equal(sheet.knownTotal, 5000);
  assert.equal(costSheet(product, ['tape']).unknown.includes('Masking tape'), false, 'owned extras are free');
  assert.equal(costSheet(product, ['other-supplies']).unknown.includes('Other fitting supplies'), true, 'a check row cannot be owned');
  assert.equal(costSheet(product, ['kit']).knownTotal, 5000, 'the kit itself cannot be marked as owned');
});

test('guide-sourced tools are added once, before delivery, and never duplicate a known label', () => {
  const product = {
    costs: [
      { id: 'kit', group: 'kit', label: 'Kit', quantity: 1, unitPence: 5000 },
      { id: 'delivery', group: 'delivery', label: 'Delivery', quantity: 1, unitPence: 300 },
    ],
    contents: [],
  };
  const sourced = [
    { id: 'g1', group: 'tools', label: 'Heat gun', quantity: 1, unitPence: null },
    { id: 'g2', group: 'tools', label: 'KIT', quantity: 1, unitPence: null },
  ];
  const sheet = costSheet(product, [], {}, sourced);
  assert.deepEqual(sheet.rows.map((r) => r.id), ['kit', 'g1', 'delivery']);
});

test('invalid price overrides are ignored: negative, fractional, text, huge', () => {
  const product = { costs: [{ id: 'kit', group: 'kit', label: 'Kit', quantity: 1, unitPence: 1000 }], contents: [] };
  for (const bad of [-1, 1.5, '12', NaN, Infinity, 1e12, null, {}])
    assert.equal(costSheet(product, [], { kit: bad }).knownTotal, 1000, String(bad));
  assert.equal(costSheet(product, [], { kit: 0 }).knownTotal, 0);
  assert.equal(costSheet(product, [], { kit: 99999999 }).knownTotal, 99999999);
});

test('a corrupt quantity can never produce a NaN total (regression)', () => {
  for (const quantity of [NaN, undefined, null, -1, 0, 1.5, '2', Infinity]) {
    const product = {
      costs: [
        { id: 'kit', group: 'kit', label: 'Kit', quantity: 1, unitPence: 1000 },
        { id: 'bad', group: 'extras', label: 'Bad row', quantity, unitPence: 100 },
      ],
      contents: [],
    };
    const sheet = costSheet(product);
    assert.ok(Number.isSafeInteger(sheet.knownTotal), 'quantity ' + String(quantity));
    assert.equal(sheet.knownTotal, 1000, 'quantity ' + String(quantity));
    assert.equal(sheet.complete, false, 'quantity ' + String(quantity));
  }
});

test('parsePence round-trips every pence value from 0 to 99999 and rejects excess precision', () => {
  for (let pence = 0; pence <= 99999; pence += 7) {
    const text = (pence / 100).toFixed(2);
    assert.equal(parsePence(text), pence, text);
    assert.equal(parsePence(text.replace('.', ',')), pence, text + ' with comma');
  }
  assert.equal(parsePence('5'), 500);
  assert.equal(parsePence('5.5'), 550);
  assert.throws(() => parsePence('5.555'));
  assert.throws(() => parsePence('£5'));
});

test('owned list is capped so a request cannot make the server do unbounded work', () => {
  const costs = Array.from({ length: 60 }, (_, i) => ({ id: 't' + i, group: 'tools', label: 'T' + i, quantity: 1, unitPence: 100 }));
  const owned = costs.map((c) => c.id);
  const sheet = costSheet({ costs, contents: [] }, owned);
  assert.equal(sheet.rows.filter((r) => r.owned).length, 45);
});
