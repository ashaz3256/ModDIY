// Offline search-quality eval. No network, no paid calls.
//
// Each case in corpus.json is a saved listing page (pages/*.html), the answer a model gave for it (sometimes wrong on
// purpose: invented quotes, "from" prices, ex-VAT prices, a Mk7 part for a Mk6 car) and the truth decided by hand.
// The real finder pipeline runs on it, so this scores the verification layer: does a wrong claim ever reach the shopper?
//
// What it cannot measure is how often a live model finds the right line on a real page (recall of the model
// itself). That needs paid calls; see docs/EVAL.md.
//
//   node test/eval/run.mjs          prints the scores
//   npm run eval                    same

import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { readCatalogue } from '../../lib/builds.mjs';
import { createFinder } from '../../lib/finder.mjs';
import { sourceOf } from '../../lib/discovery.mjs';
import { parsePage } from '../../lib/sources.mjs';
import { createStore } from '../../lib/store.mjs';

const here = new URL('./', import.meta.url);

export async function loadCorpus() {
  return JSON.parse(await readFile(new URL('corpus.json', here), 'utf8'));
}

async function runCase(catalogue, c) {
  const html = await readFile(new URL(c.page, here), 'utf8');
  const lane = sourceOf(c.url);
  const title = parsePage(html, c.url).title;
  const providers = {
    async refineQuery() {
      return '';
    },
    async search(q, n, options) {
      const wanted = lane === 'retailers' ? !options.includeDomains : options.includeDomains?.some((d) => d.includes(lane));
      return wanted ? [{ url: c.url, title }] : [];
    },
    async extract() {
      return [];
    },
    async chat(prompt, data) {
      return { products: data.pages.map(() => ({ index: 0, ...c.claim })) };
    },
  };
  const finder = createFinder(catalogue, providers, createStore(), { loadPage: async () => parsePage(html, c.url), affiliate: new Map() });
  const [product] = (await finder.search(c.car, c.mod)).products;
  return product
    ? { shown: true, fit: product.fit.status, pricePence: product.pricePence, deliveryPence: product.deliveryPence }
    : { shown: false };
}

const ratio = (num, den) => (den === 0 ? null : num / den);

export function score(results) {
  const m = { cases: results.length, wrong: [] },
    missed = [];
  let shownOk = 0,
    listedShown = 0,
    listedCorrect = 0,
    listedExpected = 0,
    listedFound = 0,
    priceShown = 0,
    priceCorrect = 0,
    priceExpected = 0,
    priceFound = 0,
    deliveryChecked = 0,
    deliveryCorrect = 0,
    unsafeListed = 0,
    unsafePrice = 0,
    unsafeShown = 0;
  for (const { c, actual } of results) {
    const t = c.truth;
    const problems = [];
    if (actual.shown !== t.shown) problems.push(`shown ${actual.shown}, expected ${t.shown}`);
    else shownOk++;
    if (actual.shown && !t.shown) unsafeShown++;
    if (actual.shown && actual.fit === 'listed') {
      listedShown++;
      if (t.shown && t.fit === 'listed') listedCorrect++;
      else {
        unsafeListed++;
        problems.push('shown as a confirmed fit, truth is ' + (t.shown ? t.fit : 'not shown'));
      }
    }
    if (t.shown && t.fit === 'listed') {
      listedExpected++;
      if (actual.shown && actual.fit === 'listed') listedFound++;
    }
    if (actual.shown && actual.pricePence != null) {
      priceShown++;
      if (t.shown && t.pricePence === actual.pricePence) priceCorrect++;
      else {
        unsafePrice++;
        problems.push('price ' + actual.pricePence + ', truth ' + (t.shown ? t.pricePence : 'not shown'));
      }
    }
    if (t.shown && t.pricePence != null) {
      priceExpected++;
      if (actual.shown && actual.pricePence === t.pricePence) priceFound++;
      else if (actual.shown && actual.pricePence == null) missed.push({ id: c.id, what: 'price ' + t.pricePence + ' not extracted' });
    }
    if ('deliveryPence' in t) {
      deliveryChecked++;
      if (actual.shown && actual.deliveryPence === t.deliveryPence) deliveryCorrect++;
      else problems.push('delivery ' + (actual.shown ? actual.deliveryPence : 'n/a') + ', truth ' + t.deliveryPence);
    }
    if (problems.length) m.wrong.push({ id: c.id, problems });
  }
  m.missed = missed;
  Object.assign(m, {
    decisionAccuracy: ratio(shownOk, results.length),
    fitPrecision: ratio(listedCorrect, listedShown),
    fitRecall: ratio(listedFound, listedExpected),
    pricePrecision: ratio(priceCorrect, priceShown),
    priceRecall: ratio(priceFound, priceExpected),
    deliveryAccuracy: ratio(deliveryCorrect, deliveryChecked),
    unsafeListed,
    unsafePrice,
    unsafeShown,
  });
  return m;
}

export async function runEval() {
  const catalogue = await readCatalogue();
  const corpus = await loadCorpus();
  const results = [];
  for (const c of corpus) results.push({ c, actual: await runCase(catalogue, c) });
  return { results, metrics: score(results) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { metrics } = await runEval();
  const pct = (v) => (v == null ? 'n/a' : (100 * v).toFixed(1) + '%');
  console.log('Search quality eval (offline, ' + metrics.cases + ' saved pages)');
  console.log('  Fit precision (shown as "listed" and right)  ' + pct(metrics.fitPrecision));
  console.log('  Fit recall (right "listed" that was shown)   ' + pct(metrics.fitRecall));
  console.log('  Price precision (shown price is right)       ' + pct(metrics.pricePrecision));
  console.log('  Price recall (right price that was shown)    ' + pct(metrics.priceRecall));
  console.log('  Delivery accuracy                            ' + pct(metrics.deliveryAccuracy));
  console.log('  Show/hide decision accuracy                  ' + pct(metrics.decisionAccuracy));
  console.log('  Unsafe: wrong "listed" ' + metrics.unsafeListed + ', wrong price ' + metrics.unsafePrice + ', shown but should be hidden ' + metrics.unsafeShown);
  for (const x of metrics.missed) console.log('  ~ missed: ' + x.id + ': ' + x.what);
  for (const w of metrics.wrong) console.log('  - ' + w.id + ': ' + w.problems.join('; '));
}
