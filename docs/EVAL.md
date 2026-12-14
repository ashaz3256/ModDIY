# Search quality eval

`npm run eval` scores the finder's fitment and price checks offline: no network and no paid calls.
`npm test` runs the same eval (`test/eval.test.mjs`) and fails if any score drops.

## What it measures

`test/eval/corpus.json` has 29 cases. Each is a saved listing page (`test/eval/pages/*.html`), the answer a model gave
for it, and the truth decided by hand. Many answers are wrong on purpose, in the ways models go wrong: a quote that
is not on the page, a "from £29.99" price, an ex-VAT price, a coupon price, a range, an option uplift left out, a price
for a different variant, a Mk7 part for a Mk6 car, a five-door part for a three-door car, a facelift mismatch, a
made-up row index. The real pipeline (`createFinder`) runs on each, so the eval scores the layer that decides what a
shopper sees.

| Score | Meaning | Target |
|-------|---------|--------|
| Fit precision | of the parts shown as a confirmed fit ("listed"), the share that truly are | 100% |
| Fit recall | of the parts that truly are a confirmed fit, the share shown as one | at least 95% |
| Price precision | of the prices shown, the share that are right | 100% |
| Price recall | of the right prices, the share shown | at least 95% |
| Delivery accuracy | delivery pence (0, a flat rate, or unknown) is right | 100% |
| Decision accuracy | shown or hidden is right | n/a |

The "unsafe" counts are the ones that matter most: a wrong "listed", a wrong price, or a part that should be hidden but
was shown. Each must be 0.

## Result

| | Original code (`fcd99d5`) | Now |
|--|--|--|
| Fit precision | 78.3% | 100% |
| Price precision | 78.6% | 100% |
| Decision accuracy | 89.7% | 100% |
| Wrong "listed" / wrong price / wrongly shown | 5 / 3 / 3 | 0 / 0 / 0 |
| Recall (fit, price) | 100%, 100% | 100%, 100% |

The original code failed on a Mk7 part for a Mk6 car with no year, a part with no generation or body style named, a
five-door part for a three-door car, and a facelift mismatch (step 4 of the finder session fixed these).

## What it cannot measure

It does not call a live model, so it says nothing about how often a model finds the right line on a real page. That
needs paid calls. If the owner approves a capped run, add real saved pages and real model answers to the corpus (the
runner already accepts any `claim`) and the same scores apply.

## Adding a case

1. Add the page to `test/eval/pages/` (a saved listing, trimmed to what a retailer page shows).
2. Add an entry to `test/eval/corpus.json`: `car`, `mod`, `url`, `page`, the model's `claim`, and the `truth`
   (`shown`, `fit`, `pricePence`, optionally `deliveryPence`). Decide the truth from the page, not from what the code does.
3. Run `npm run eval`. A case the code gets wrong is either a finder bug or a wrong truth: check which before changing anything.
