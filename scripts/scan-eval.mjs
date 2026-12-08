// Scan eval: runs every photo set in ../test-scans/ through the scan and scores it against answers.json.
//
//   node scripts/scan-eval.mjs --dry          use cached model answers only (free; sets without a cache are skipped)
//   node scripts/scan-eval.mjs                real model calls, at most 40 per run (needs ANTHROPIC_API_KEY or GROQ_API_KEY)
//   options: --sets <dir> (default ../test-scans)  --max-calls <n> (default 40, never above 40)  --out <file>
//
// Each set is a folder with front34.jpg, side.jpg, rear34.jpg and wheel.jpg (see ../test-scans/README.md); answers.json
// in the sets folder maps folder name -> the right build fields. Model answers are cached in .scan-eval-cache/ (git
// ignored: they are derived from real photos). Results go to docs/SCAN_EVAL.md. Photos are never copied or committed.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import jpeg from 'jpeg-js';
import { analyseScan, analysisSchema, INSTRUCTIONS, SHOTS } from '../lib/scan/analyse.mjs';
import { readCars } from '../lib/scan/catalogue.mjs';
import { renderMarkdown, scoreSet, summarise } from '../lib/scan/eval.mjs';
import { resizeRGBA } from '../lib/scan/image.mjs';

export const CALL_CAP = 40;
const root = fileURLToPath(new URL('..', import.meta.url));

// Default sets folder: the nearest `test-scans` in this repo's parent folders (worktrees sit one level deeper than
// the main checkout). Falls back to ../test-scans when none exists, so the message names the expected place.
export function findSetsDir(start = root) {
  let dir = resolve(start);
  for (;;) {
    const parent = dirname(dir);
    if (parent === dir) break;
    const candidate = join(parent, 'test-scans');
    if (existsSync(candidate) && statSync(candidate).isDirectory()) return candidate;
    dir = parent;
  }
  return resolve(join(start, '..', 'test-scans'));
}

export function findSets(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => !name.startsWith('.') && statSync(join(dir, name)).isDirectory())
    .filter((name) => SHOTS.every((s) => existsSync(join(dir, name, s + '.jpg'))))
    .sort();
}

// Same size the browser sends: long side 1600 px, JPEG quality 85.
export function loadPhoto(file) {
  const img = jpeg.decode(readFileSync(file), { useTArray: true, formatAsRGBA: true, maxResolutionInMP: 60, maxMemoryUsageInMB: 1024 });
  return 'data:image/jpeg;base64,' + Buffer.from(jpeg.encode(resizeRGBA(img, 1600), 85).data).toString('base64');
}

export async function runEval({ setsDir, dry, maxCalls = CALL_CAP, providers, cacheDir = join(root, '.scan-eval-cache'), log = console.log }) {
  maxCalls = Math.min(CALL_CAP, Math.max(0, maxCalls));
  const sets = findSets(setsDir);
  const answersFile = join(setsDir, 'answers.json');
  const answers = existsSync(answersFile) ? JSON.parse(readFileSync(answersFile, 'utf8')) : {};
  const schemaKey = JSON.stringify(analysisSchema(readCars().map((c) => c.id))) + INSTRUCTIONS;
  let calls = 0;
  const results = [], skipped = [];
  for (const set of sets) {
    if (!answers[set]) { skipped.push(set + ' (no answers)'); continue; }
    const photos = Object.fromEntries(SHOTS.map((s) => [s, loadPhoto(join(setsDir, set, s + '.jpg'))]));
    const key = createHash('sha256').update(schemaKey).update(SHOTS.map((s) => photos[s]).join('|')).digest('hex').slice(0, 24);
    const cacheFile = join(cacheDir, set + '-' + key + '.json');
    const cached = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, 'utf8')) : null;
    if (!cached && dry) { skipped.push(set + ' (no cached answer)'); continue; }
    if (!cached && calls >= maxCalls) { skipped.push(set + ' (call cap reached)'); continue; }
    const wrapped = {
      async chat(instructions, payload, options) {
        if (cached) { for (const u of cached.usage || []) options.onUsage?.(u); return structuredClone(cached.answer); }
        calls++;
        const usage = [];
        const answer = await providers.chat(instructions, payload, { ...options, onUsage: (u) => { usage.push(u); options.onUsage?.(u); } });
        mkdirSync(cacheDir, { recursive: true });
        writeFileSync(cacheFile, JSON.stringify({ set, answer, usage, at: new Date().toISOString() }, null, 2));
        return answer;
      },
    };
    const started = Date.now();
    try {
      const { build, details } = await analyseScan({ photos, carName: answers[set].carName || '' }, { providers: wrapped });
      const usage = cached ? cached.usage || [] : details.usage;
      results.push(scoreSet({ set, build, answer: answers[set], ms: cached ? Date.now() - started : details.ms, usage }));
      log(set + ': ' + (Object.entries(results.at(-1).fields).filter(([, v]) => !v.ok).map(([k]) => k).join(', ') || 'all right'));
    } catch (e) {
      skipped.push(set + ' (failed: ' + e.message + ')');
    }
  }
  return { results, skipped, calls, maxCalls, sets };
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (name, fallback) => { const i = args.indexOf(name); return i === -1 ? fallback : args[i + 1]; };
  const dry = args.includes('--dry');
  const setsDir = resolve(opt('--sets', findSetsDir()));
  const out = resolve(opt('--out', join(root, 'docs', 'SCAN_EVAL.md')));
  const maxCalls = Number(opt('--max-calls', CALL_CAP));
  let providers = null;
  if (!dry) {
    if (!process.env.ANTHROPIC_API_KEY && !process.env.GROQ_API_KEY) {
      console.error('No model key. Set ANTHROPIC_API_KEY or GROQ_API_KEY, or run with --dry.');
      process.exit(1);
    }
    const { createProviders } = await import('../lib/providers.mjs');
    providers = createProviders();
  }
  const run = await runEval({ setsDir, dry, maxCalls, providers });
  const summary = summarise(run.results);
  const note = [
    run.sets.length ? '' : `No photo sets found in \`${relative(root, setsDir).replace(/\\/g, '/') || '.'}\`. Add folders as described in its README, with answers.json.`,
    run.skipped.length ? 'Skipped: ' + run.skipped.join('; ') + '.' : '',
  ].filter(Boolean).join('\n\n');
  writeFileSync(out, renderMarkdown(summary, run.results, { date: new Date().toISOString().slice(0, 10), mode: dry ? 'dry' : 'live', calls: run.calls, maxCalls: run.maxCalls, note }));
  for (const r of summary.rows) if (r.n) console.log(r.field.padEnd(22), (Math.round(r.accuracy * 100) + '%').padStart(5), `${r.right}/${r.n}`);
  console.log(`sets ${summary.sets}, calls ${run.calls}/${run.maxCalls}, written to ${out}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main();
