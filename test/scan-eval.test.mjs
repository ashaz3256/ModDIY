import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { CALL_CAP, findSets, findSetsDir, runEval } from '../scripts/scan-eval.mjs';
import { costOf, renderMarkdown, scoreSet, summarise } from '../lib/scan/eval.mjs';
import { resizeRGBA } from '../lib/scan/image.mjs';

// A temporary sets folder built from our own demo photos (not ../test-scans), with a fake model: no paid calls.
const answer = JSON.parse(readFileSync(new URL('./fixtures/scan/golf-demo-answer.json', import.meta.url), 'utf8'));
function makeSets(t) {
  const dir = mkdtempSync(join(tmpdir(), 'scan-eval-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const set = join(dir, 'demo-golf');
  mkdirSync(set);
  for (const [shot, demo] of [['front34', 'front'], ['side', 'left'], ['rear34', 'rear'], ['wheel', 'right']])
    copyFileSync(new URL('./fixtures/golf/golf-' + demo + '.jpg', import.meta.url), join(set, shot + '.jpg'));
  mkdirSync(join(dir, 'half-set'));
  copyFileSync(new URL('./fixtures/golf/golf-front.jpg', import.meta.url), join(dir, 'half-set', 'front34.jpg'));
  writeFileSync(join(dir, 'answers.json'), JSON.stringify({
    'demo-golf': { car: 'vw-golf-mk6', paint: { hex: '#828484', finish: 'metallic' }, wheels: { style: 'aftermarket' }, rideOffsetMm: 0, variants: { frontBumper: 'gti' }, tint: { rear: true }, mods: [] },
  }));
  return { dir, cache: join(dir, '.cache') };
}
const fake = () => {
  const p = { calls: 0, chat: async (i, payload, o) => { p.calls++; o.onUsage?.({ model: 'claude-opus-5-5', input_tokens: 10000, output_tokens: 1000 }); return structuredClone(answer); } };
  return p;
};

test('the eval scores a set, caches the model answer, and --dry reuses it without calls', async (t) => {
  const { dir, cache } = makeSets(t);
  assert.deepEqual(findSets(dir), ['demo-golf']); // half-set has only one photo
  const providers = fake();
  const live = await runEval({ setsDir: dir, dry: false, providers, cacheDir: cache, log: () => {} });
  assert.equal(providers.calls, 1);
  assert.equal(live.calls, 1);
  assert.equal(readdirSync(cache).length, 1);
  const r = live.results[0];
  assert.equal(r.fields.car.ok, true);
  assert.equal(r.fields['paint.hex'].ok, true);
  assert.equal(r.fields['variants.frontBumper'].ok, false); // answer says gti, scan said standard
  assert.equal(r.fields['variants.frontBumper'].flagged, false); // confident and wrong: the report shows it
  assert.equal(r.cost.usd, 0.06); // 10k in x $4/M + 1k out x $20/M
  const dry = await runEval({ setsDir: dir, dry: true, providers: null, cacheDir: cache, log: () => {} });
  assert.equal(dry.calls, 0);
  assert.deepEqual(dry.results[0].fields, r.fields);
  assert.equal(dry.results[0].cost.usd, 0.06);
});

test('the call cap is enforced and can never be raised above 40', async (t) => {
  const { dir, cache } = makeSets(t);
  const providers = fake();
  const run = await runEval({ setsDir: dir, dry: false, maxCalls: 0, providers, cacheDir: cache, log: () => {} });
  assert.equal(providers.calls, 0);
  assert.deepEqual(run.skipped, ['demo-golf (call cap reached)']);
  assert.equal((await runEval({ setsDir: dir, dry: true, maxCalls: 500, cacheDir: cache, log: () => {} })).maxCalls, CALL_CAP);
  assert.equal(CALL_CAP, 40);
  const none = await runEval({ setsDir: join(dir, 'missing'), dry: true, cacheDir: cache, log: () => {} });
  assert.deepEqual(none.sets, []);
});

test('scoring, summary and report', () => {
  const build = { car: 'vw-golf-mk6', paint: { hex: '#a9adb0', finish: 'gloss' }, wheels: { style: 'unknown', hex: null }, rideOffsetMm: -20, variants: { frontBumper: 'r' }, tint: { rear: false }, mods: ['lowered'], confidence: { car: 0.9, paint: 0.7, wheels: 0.3, rideOffsetMm: 0.4, variants: 0.9, tint: 0.8, mods: 0.7 } };
  const want = { car: 'vw-golf-mk6', paint: { hex: '#aaaeb1', finish: 'metallic' }, wheels: { style: 'unknown', hex: '#c9ccd1' }, rideOffsetMm: 0, variants: { frontBumper: 'r' }, tint: { rear: false }, mods: [] };
  const s = scoreSet({ set: 'x', build, answer: want, ms: 1500, usage: [{ model: 'qwen/qwen3.8-27b', input_tokens: 1 }] });
  assert.equal(s.fields['paint.hex'].ok, true);
  assert.equal(s.fields['paint.finish'].ok, false);
  assert.equal(s.fields['wheels.hex'].ok, false);
  assert.equal(s.fields.rideOffsetMm.error, 20);
  assert.equal(s.fields.rideOffsetMm.flagged, true);
  assert.equal(s.fields.mods.ok, false);
  assert.equal(s.cost.known, false);
  const sum = summarise([s]);
  assert.equal(sum.rows.find((r) => r.field === 'car').accuracy, 1);
  assert.equal(sum.rows.find((r) => r.field === 'rideOffsetMm').wrongFlagged, 1);
  const md = renderMarkdown(sum, [s], { date: '2026-12-07', mode: 'dry', calls: 0, maxCalls: 40 });
  assert.match(md, /\| car \| 100% \| 1 \/ 1 \|/);
  assert.match(md, /unknown for this model/);
  assert.match(renderMarkdown(summarise([]), [], { date: 'd', mode: 'dry', calls: 0, maxCalls: 40, note: 'No photo sets found.' }), /No photo sets found/);
  assert.deepEqual(costOf([]), { usd: 0, known: false });
});

test('resize keeps the aspect ratio and averages pixels', () => {
  const data = new Uint8Array(4 * 4 * 4).map((_, i) => (i % 4 === 3 ? 255 : (Math.floor(i / 4) % 2) * 200));
  const out = resizeRGBA({ width: 4, height: 4, data }, 2);
  assert.equal(out.width, 2);
  assert.equal(out.data[0], 100);
  assert.equal(resizeRGBA({ width: 3, height: 2, data: new Uint8Array(24) }, 10).width, 3);
});

test('findSetsDir finds the nearest test-scans folder in a parent, or falls back to ../test-scans', (t) => {
  const base = mkdtempSync(join(tmpdir(), 'scan-dir-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const repo = join(base, 'worktrees', 'scan');
  mkdirSync(repo, { recursive: true });
  assert.equal(findSetsDir(repo), join(base, 'worktrees', 'test-scans'));
  mkdirSync(join(base, 'test-scans'));
  assert.equal(findSetsDir(repo), join(base, 'test-scans'));
  mkdirSync(join(base, 'worktrees', 'test-scans'));
  assert.equal(findSetsDir(repo), join(base, 'worktrees', 'test-scans'));
});
