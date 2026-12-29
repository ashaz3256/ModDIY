// Cost report (backlog 15): what one scan costs, step by step, and what two changes would save.
//
//   node scripts/cost-report.mjs [--out docs/SCAN_COST.md]
//
// Free: no model calls. Token counts are estimates from the request we actually build (photo sizes, instructions,
// schema, the size of a real structured answer). When scripts/scan-eval.mjs has cached real usage, those numbers are
// reported next to the estimate. Prices: USD per million tokens, from PRICES in lib/scan/eval.mjs.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { analyseScan, analysisSchema, INSTRUCTIONS, SHOTS } from '../lib/scan/analyse.mjs';
import { readCars } from '../lib/scan/catalogue.mjs';
import { PRICES } from '../lib/scan/eval.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

// Image tokens are roughly width x height / 750, capped by the model's resolution limit (2576 px long side on the
// current high-resolution models, about 4784 tokens). Text is roughly 4 characters a token. Estimates only: the
// API's token counter or a live eval run gives the real figure.
export const imageTokens = (w, h, maxSide = 2576) => {
  const k = Math.min(1, maxSide / Math.max(w, h));
  return Math.ceil((w * k * h * k) / 750);
};
export const textTokens = (s) => Math.ceil(String(s).length / 4);
// Effort "low" (lib/providers.mjs). Thinking cannot be switched off on Opus 5.5 and is billed as output; this is an
// allowance until a live run measures it.
export const THINKING_ALLOWANCE = { low: 400, high: 3000 };

const usd = (inTok, outTok, model) => ((inTok * PRICES[model][0] + outTok * PRICES[model][1]) / 1e6);

// A phone photo (4:3) reaches the server at PAGE_PX on its long side (public/scan.html shrinks it). The demo photos
// are smaller than that, so the token estimate uses this size rather than theirs; they are used to time the pixel steps.
export const PAGE_PX = 1600;
export const sentSize = (modelPx) => {
  const long = modelPx ? Math.min(PAGE_PX, modelPx) : PAGE_PX;
  return [long, Math.round((long * 3) / 4)];
};

export async function estimate({ photos, answer, modelPx = 0 }) {
  const [w, h] = sentSize(modelPx);
  const sent = SHOTS.map(() => ({ width: w, height: h }));
  const perImage = sent.map((img) => imageTokens(img.width, img.height));
  const ids = readCars().map((c) => c.id);
  const textIn = textTokens(INSTRUCTIONS) + textTokens(JSON.stringify(analysisSchema(ids))) + textTokens(JSON.stringify({ task: 'Analyse these four photos of one car.', photoOrder: SHOTS })) + 60;
  const answerOut = textTokens(JSON.stringify(answer));
  // the pixel steps: time the whole scan with a free fake model
  const t = Date.now();
  await analyseScan({ photos }, { providers: { chat: async () => structuredClone(answer) } });
  const pixelMs = Date.now() - t;
  return {
    sizes: sent.map((img) => `${img.width}x${img.height}`),
    imageIn: perImage.reduce((a, b) => a + b, 0),
    perImage,
    textIn,
    answerOut,
    thinkingOut: THINKING_ALLOWANCE.low,
    pixelMs,
  };
}

export function realUsage(cacheDir = join(root, '.scan-eval-cache')) {
  if (!existsSync(cacheDir)) return [];
  return readdirSync(cacheDir).filter((f) => f.endsWith('.json')).flatMap((f) => JSON.parse(readFileSync(join(cacheDir, f), 'utf8')).usage || []);
}

export function renderReport({ full, small, real, date, smallPx }) {
  const model = 'claude-opus-5-5';
  const inTok = (e) => e.imageIn + e.textIn;
  const outTok = (e) => e.answerOut + e.thinkingOut;
  const cost = (e, m = model) => usd(inTok(e), outTok(e), m);
  const money = (v) => '$' + v.toFixed(4);
  const share = (part, e) => Math.round((100 * part) / (inTok(e) * PRICES[model][0] + outTok(e) * PRICES[model][1]) * 1) + '%';
  const lines = [
    '# Scan cost',
    '',
    `Run ${date} by \`node scripts/cost-report.mjs\` (no model calls), for four phone photos as the page sends them (${PAGE_PX} px long side, 4:3). One scan makes **one** model call;`,
    'everything else (photo checks on the phone, paint, ride height, wheel colour, privacy) costs no API money.',
    `Prices per million tokens: ${Object.entries(PRICES).map(([m, [i, o]]) => `${m} $${i} in / $${o} out`).join('; ')}.`,
    'Token figures are estimates (image tokens about width x height / 750; text about 4 characters a token; a thinking',
    `allowance of ${full.thinkingOut} tokens at effort "low"), so treat them as within about 25%. A live eval run gives real ones.`,
    '',
    '## Cost per scan, by step (Claude Opus 5.5, photos sent at 1600 px)',
    '',
    '| Step | Where | Tokens | Cost |',
    '| --- | --- | --- | --- |',
    '| Photo checks, people blurred | phone | 0 | $0 |',
    `| Four photos into the model, each ${full.sizes[0]} | API input | ${full.imageIn} | ${money((full.imageIn * PRICES[model][0]) / 1e6)} (${share(full.imageIn * PRICES[model][0], full)}) |`,
    `| Instructions and answer form | API input | ${full.textIn} | ${money((full.textIn * PRICES[model][0]) / 1e6)} (${share(full.textIn * PRICES[model][0], full)}) |`,
    `| Structured answer | API output | ${full.answerOut} | ${money((full.answerOut * PRICES[model][1]) / 1e6)} (${share(full.answerOut * PRICES[model][1], full)}) |`,
    `| Thinking (allowance) | API output | ${full.thinkingOut} | ${money((full.thinkingOut * PRICES[model][1]) / 1e6)} (${share(full.thinkingOut * PRICES[model][1], full)}) |`,
    `| Paint, ride height, wheel colour, plates | server, about ${full.pixelMs} ms of CPU on the demo photos | 0 | about $0 |`,
    `| **Total** | | ${inTok(full)} in, ${outTok(full)} out | **${money(cost(full))}** |`,
    '',
    `At the default limit of 10 scans a day, the most one user can cost is ${money(cost(full) * 10)} a day.`,
    '',
  ];
  if (real.length) {
    const i = real.reduce((n, u) => n + (u.input_tokens || 0), 0) / real.length, o = real.reduce((n, u) => n + (u.output_tokens || 0), 0) / real.length;
    lines.push(`Real usage from ${real.length} cached eval calls: ${Math.round(i)} input and ${Math.round(o)} output tokens a scan on average.`, '');
  } else lines.push('No real usage yet: the eval has not been run live (no photo sets, and it costs money). This report will show it once it has.', '');
  lines.push(
    '## Two ways to cut it',
    '',
    `### 1. Send smaller photos to the model (setting \`SCAN_MODEL_PX\`, built, off by default)`,
    '',
    `Photos are the largest part of the bill. The model only identifies the car and marks boxes; the colour and ride height are`,
    `measured on the full photos, which the server has either way. With \`SCAN_MODEL_PX=${smallPx}\` the model sees each photo at ${small.sizes[0]}:`,
    `${small.imageIn} image tokens instead of ${full.imageIn}, so **${money(cost(small))} a scan instead of ${money(cost(full))}** (${Math.round(100 * (1 - cost(small) / cost(full)))}% less).`,
    'Risk: smaller boxes are less exact, which matters most for the tyre and arch line used by ride height (the pixel step',
    `refines them, but needs the box in the right place). Before switching it on: run \`node scripts/scan-eval.mjs\` twice on the`,
    `test sets, without and with \`SCAN_MODEL_PX=${smallPx}\`, and keep it only if paint and ride accuracy hold.`,
    '',
    '### 2. A cheaper model for the one call (setting `ANTHROPIC_MODEL`, already there)',
    '',
    '| Model | Cost a scan (1600 px) | With smaller photos |',
    '| --- | --- | --- |',
    ...['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'].map((m) => `| ${m} | ${money(cost(full, m))} | ${money(cost(small, m))} |`),
    '',
    'Sonnet 5.5 halves the cost at the same token counts. Haiku 5.5 is about 40 times cheaper than Opus, but identifying a',
    'car generation and bumper variant is the hard part of this call, so it needs the eval to prove itself. Same test: run',
    'the eval with `ANTHROPIC_MODEL=claude-sonnet-5-5` (then Haiku) and compare car, bumper and mods accuracy. The answer',
    'form is the same for every model, so nothing else changes. Both levers stack.',
    '',
    'Not worth it here: prompt caching (the instructions and form are only a few thousand tokens and come before four new',
    'photos every time, so the saving is small), and the Batch API (half price, but the user is waiting for the answer).',
    '',
  );
  return lines.join('\n');
}

async function main() {
  const args = process.argv.slice(2);
  const out = resolve(args.includes('--out') ? args[args.indexOf('--out') + 1] : join(root, 'docs', 'SCAN_COST.md'));
  const jpg = (n) => 'data:image/jpeg;base64,' + readFileSync(join(root, 'test', 'fixtures', 'golf', 'golf-' + n + '.jpg')).toString('base64');
  const photos = { front34: jpg('front'), side: jpg('left'), rear34: jpg('rear'), wheel: jpg('right') };
  const answer = JSON.parse(readFileSync(join(root, 'test', 'fixtures', 'scan', 'golf-demo-answer.json'), 'utf8'));
  const smallPx = 1024;
  const full = await estimate({ photos, answer });
  const small = await estimate({ photos, answer, modelPx: smallPx });
  writeFileSync(out, renderReport({ full, small, real: realUsage(), date: new Date().toISOString().slice(0, 10), smallPx }));
  console.log(JSON.stringify({ full, small }));
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main();
