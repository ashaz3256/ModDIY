import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import test from 'node:test';
import { loadCorpus, runEval, score } from './eval/run.mjs';

test('the eval corpus is well formed: unique ids, every saved page exists, truth is decided', async () => {
  const corpus = await loadCorpus();
  assert.ok(corpus.length >= 25);
  assert.equal(new Set(corpus.map((c) => c.id)).size, corpus.length);
  for (const c of corpus) {
    await access(new URL('./eval/' + c.page, import.meta.url));
    assert.ok(c.car && c.mod && c.url.startsWith('https://') && c.claim && typeof c.truth.shown === 'boolean', c.id);
    if (c.truth.shown) assert.ok(['listed', 'conditional', 'unconfirmed'].includes(c.truth.fit), c.id);
  }
});

test('search quality: no wrong fit or price ever reaches the shopper, and nothing right is lost', async () => {
  const { metrics } = await runEval();
  assert.deepEqual(metrics.wrong, [], JSON.stringify(metrics.wrong));
  assert.equal(metrics.unsafeListed, 0, 'a part was shown as a confirmed fit when it should not be');
  assert.equal(metrics.unsafePrice, 0, 'a wrong or unsupported price was shown');
  assert.equal(metrics.unsafeShown, 0, 'a part that should be hidden was shown');
  assert.equal(metrics.fitPrecision, 1);
  assert.equal(metrics.pricePrecision, 1);
  assert.equal(metrics.deliveryAccuracy, 1);
  assert.ok(metrics.fitRecall >= 0.95, 'fit recall ' + metrics.fitRecall);
  assert.ok(metrics.priceRecall >= 0.95, 'price recall ' + metrics.priceRecall);
  assert.deepEqual(metrics.missed, []);
});

test('the scorer itself flags a wrong "listed", a wrong price and a wrongly shown part', () => {
  const c = (truth) => ({ id: 'x', truth });
  const m = score([
    { c: c({ shown: true, fit: 'conditional', pricePence: 100 }), actual: { shown: true, fit: 'listed', pricePence: 100 } },
    { c: c({ shown: true, fit: 'listed', pricePence: 100 }), actual: { shown: true, fit: 'listed', pricePence: 999 } },
    { c: c({ shown: false }), actual: { shown: true, fit: 'conditional', pricePence: null } },
  ]);
  assert.equal(m.unsafeListed, 1);
  assert.equal(m.unsafePrice, 1);
  assert.equal(m.unsafeShown, 1);
  assert.equal(m.fitPrecision, 0.5);
  assert.equal(m.pricePrecision, 0.5);
});
