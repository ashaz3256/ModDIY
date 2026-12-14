import assert from 'node:assert/strict';
import test from 'node:test';
import { whiteBalance } from '../lib/scan/paint.mjs';
import { dirty, hidden, night, VARIATIONS, wet } from '../lib/scan/variations.mjs';
import { listCases, renderReport, runCase } from '../scripts/robustness-eval.mjs';

const flat = (rgb, w = 40, h = 30) => ({ width: w, height: h, data: Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => (i % 4 === 3 ? 255 : rgb[i % 4])) });
const mean = (img, c) => { let s = 0; for (let i = c; i < img.data.length; i += 4) s += img.data[i]; return s / (img.data.length / 4); };

test('variations: seeded, same size, and they do what they say', () => {
  const img = flat([150, 150, 150]);
  for (const f of [night, wet, dirty, hidden]) {
    const a = f(img, 7), b = f(img, 7);
    assert.deepEqual(a.data, b.data, f.name + ' is repeatable');
    assert.equal(a.data.length, img.data.length);
    assert.equal(img.data[0], 150, f.name + ' leaves the input alone');
  }
  const n = night(img);
  assert.ok(mean(n, 0) < 110 && mean(n, 0) > mean(n, 2) + 20, 'darker and orange');
  assert.ok(mean(dirty(img), 0) !== 150);
  const h = hidden(img);
  assert.ok(h.data.some((v, i) => i % 4 === 0 && v === 58), 'a block is drawn');
  assert.equal(VARIATIONS.hidden(img, 1, 'front34'), img, 'hidden only touches the side photo');
});

test('light the white balance cannot fully correct is reported as a residual', () => {
  const ref = (rgb) => Array.from({ length: 100 }, () => rgb);
  assert.ok(whiteBalance([{ kind: 'white', pixels: ref([0.62, 0.6, 0.58]) }]).residual < 0.05);
  // sodium street light: almost no blue, and dim
  assert.ok(whiteBalance([{ kind: 'white', pixels: ref([0.25, 0.15, 0.04]) }]).residual > 0.4);
});

test('robustness report on the demo car: wrong answers at night or partly hidden are sent to the user', async () => {
  const cases = await listCases('no-such-folder');
  assert.deepEqual(cases.map((c) => c.name), ['demo-golf']);
  const r = await runCase(cases[0]);
  const row = (v) => r.rows.find((x) => x.variation === v);
  assert.equal(row('clean').fields['paint.hex'].error, 0);
  for (const v of ['night', 'hidden']) {
    const wrong = Object.entries(row(v).fields).filter(([, f]) => !f.ok);
    for (const [k, f] of wrong) assert.ok(f.flagged, `${v} ${k} is wrong but not flagged`);
  }
  assert.equal(row('dirty').fields['paint.hex'].ok, true);
  assert.match(renderReport([r], { date: 'd', setsLabel: 'x' }), /\| night \|/);
});
