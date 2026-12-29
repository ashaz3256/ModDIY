// Robustness report (backlog 12): how the pixel steps of the scan hold up on night, wet, dirty and partly hidden
// versions of the photos.
//
//   node scripts/robustness-eval.mjs [--sets ../test-scans] [--out docs/SCAN_ROBUSTNESS.md]
//
// Free: no model calls. The model's answer for the clean photos is reused for every variation (our demo answer, or a
// set's cached answer from scripts/scan-eval.mjs), because the variations change pixels, not where the car is. So this
// measures paint, ride height, wheel colour and the photo checks; how the model itself copes with night or dirt needs
// a live eval run on real photos like that. Truth: answers.json for a test set; for the demo, the clean photos' result.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { analyseScan, decodePhoto, SHOTS } from '../lib/scan/analyse.mjs';
import { scoreSet } from '../lib/scan/eval.mjs';
import { resizeRGBA } from '../lib/scan/image.mjs';
import { VARIATIONS } from '../lib/scan/variations.mjs';
import { ANALYSIS_SIZE, checkPhoto } from '../public/scan/photo-check.js';
import { loadPhoto } from './scan-eval.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const SCORED = ['paint.hex', 'wheels.hex', 'rideOffsetMm'];

// [{ name, photos (data URLs), answer (model), truth (build fields) | null }]
export async function listCases(setsDir, cacheDir = join(root, '.scan-eval-cache')) {
  const jpg = (n) => 'data:image/jpeg;base64,' + readFileSync(join(root, 'test', 'fixtures', 'golf', 'golf-' + n + '.jpg')).toString('base64');
  const cases = [{
    name: 'demo-golf',
    photos: { front34: jpg('front'), side: jpg('left'), rear34: jpg('rear'), wheel: jpg('right') },
    answer: JSON.parse(readFileSync(join(root, 'test', 'fixtures', 'scan', 'golf-demo-answer.json'), 'utf8')),
    truth: null,
  }];
  const answersFile = join(setsDir, 'answers.json');
  if (!existsSync(answersFile) || !existsSync(cacheDir)) return cases;
  const answers = JSON.parse(readFileSync(answersFile, 'utf8'));
  const cached = readdirSync(cacheDir).filter((f) => f.endsWith('.json'));
  for (const set of Object.keys(answers).sort()) {
    const dir = join(setsDir, set);
    const file = cached.filter((f) => f.startsWith(set + '-')).sort((a, b) => statSync(join(cacheDir, b)).mtimeMs - statSync(join(cacheDir, a)).mtimeMs)[0];
    if (!file || !SHOTS.every((s) => existsSync(join(dir, s + '.jpg')))) continue;
    cases.push({
      name: set,
      photos: Object.fromEntries(SHOTS.map((s) => [s, loadPhoto(join(dir, s + '.jpg'))])),
      answer: JSON.parse(readFileSync(join(cacheDir, file), 'utf8')).answer,
      truth: answers[set],
    });
  }
  return cases;
}

export async function runCase(c, variations = VARIATIONS) {
  const clean = Object.fromEntries(SHOTS.map((s) => [s, decodePhoto(c.photos[s])]));
  const providers = { chat: async () => structuredClone(c.answer) };
  const run = async (images) => (await analyseScan({ photos: c.photos }, { providers, decode: (url) => images[SHOTS.find((s) => c.photos[s] === url)] })).build;
  const base = await run(clean);
  const truth = c.truth || { paint: { hex: base.paint.hex }, wheels: { hex: base.wheels.hex }, rideOffsetMm: base.rideOffsetMm };
  const rows = [];
  for (const [name, vary] of Object.entries({ clean: (x) => x, ...variations })) {
    const images = Object.fromEntries(SHOTS.map((s, i) => [s, vary(clean[s], i + 1, s)]));
    const build = await run(images);
    const score = scoreSet({ set: c.name, build, answer: truth, ms: 0, usage: [] });
    const checks = SHOTS.map((s) => checkPhoto(resizeRGBA(images[s], ANALYSIS_SIZE), s, undefined));
    rows.push({
      variation: name,
      fields: Object.fromEntries(SCORED.filter((f) => score.fields[f]).map((f) => [f, score.fields[f]])),
      paintConfidence: build.confidence.paint,
      rideConfidence: build.confidence.rideOffsetMm,
      photosRejected: checks.filter((r) => !r.ok).length,
      reasons: [...new Set(checks.flatMap((r) => r.reasons.map((x) => x.code)))],
    });
  }
  return { name: c.name, truthFrom: c.truth ? 'answers.json' : 'clean photos', rows };
}

export function renderReport(results, { date, setsLabel }) {
  const lines = [
    '# Scan robustness',
    '',
    `Run ${date} by \`node scripts/robustness-eval.mjs\` (no model calls). Cases: ${results.map((r) => r.name).join(', ')}; test sets come from \`${setsLabel}\` when they have answers and a cached model answer.`,
    'Each variation is applied to all four photos, except "hidden" (something in front of the car in the side photo only);',
    '"hiddenAll" puts it over the same place in every photo, a worst case. The model answer for the clean photos is reused, so this measures the',
    'pixel steps (paint, wheel colour, ride height) and the photo checks, not the model. "Asked" means the confirm',
    'screen would ask the user to check the field (confidence under 0.6). Tolerances as in docs/SCAN_EVAL.md.',
    '',
  ];
  const variations = [...new Set(results.flatMap((r) => r.rows.map((x) => x.variation)))];
  lines.push('| Variation | Paint right | Wheel colour right | Ride right | Wrong but asked | Photos rejected by checks |', '| --- | --- | --- | --- | --- | --- |');
  for (const v of variations) {
    const rows = results.flatMap((r) => r.rows.filter((x) => x.variation === v));
    const frac = (f) => { const s = rows.filter((x) => x.fields[f]); return s.length ? `${s.filter((x) => x.fields[f].ok).length} / ${s.length}` : '–'; };
    const wrong = rows.flatMap((x) => Object.values(x.fields).filter((f) => !f.ok));
    lines.push(`| ${v} | ${frac('paint.hex')} | ${frac('wheels.hex')} | ${frac('rideOffsetMm')} | ${wrong.length ? `${wrong.filter((f) => f.flagged).length} / ${wrong.length}` : '–'} | ${rows.reduce((n, x) => n + x.photosRejected, 0)} / ${rows.length * 4} |`);
  }
  for (const r of results) {
    lines.push('', `## ${r.name} (truth: ${r.truthFrom})`, '', '| Variation | Paint ΔE | Paint confidence | Wheel ΔE | Ride error (mm) | Ride confidence | Check reasons |', '| --- | --- | --- | --- | --- | --- | --- |');
    for (const x of r.rows)
      lines.push(`| ${x.variation} | ${x.fields['paint.hex']?.error ?? '–'} | ${x.paintConfidence} | ${x.fields['wheels.hex']?.error ?? '–'} | ${x.fields.rideOffsetMm?.error ?? '–'} | ${x.rideConfidence} | ${x.reasons.join(', ') || 'none'} |`);
  }
  return lines.join('\n') + '\n';
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
  const setsDir = resolve(opt('--sets', join(root, '..', 'test-scans')));
  const out = resolve(opt('--out', join(root, 'docs', 'SCAN_ROBUSTNESS.md')));
  const results = [];
  for (const c of await listCases(setsDir)) results.push(await runCase(c));
  writeFileSync(out, renderReport(results, { date: new Date().toISOString().slice(0, 10), setsLabel: relative(root, setsDir).replace(/\\/g, '/') || '.' }));
  for (const r of results) for (const x of r.rows) console.log(r.name, x.variation.padEnd(7), JSON.stringify(Object.fromEntries(Object.entries(x.fields).map(([k, v]) => [k, v.error]))), 'rejected', x.photosRejected);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main();
