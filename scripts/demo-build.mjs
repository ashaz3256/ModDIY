// Writes test/fixtures/golf/golf-build.json: the scan pipeline run on our own demo photos (test/fixtures/golf/golf-*.jpg) with the
// hand-written model answer from test/fixtures/scan, so the browser tests of /scan get a real result without a paid call.
// Run: node scripts/demo-build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import jpeg from 'jpeg-js';
import { analyseScan } from '../lib/scan/analyse.mjs';

const demo = (n) => readFileSync(new URL('../test/fixtures/golf/golf-' + n + '.jpg', import.meta.url));
const url = (buf) => 'data:image/jpeg;base64,' + buf.toString('base64');
const side = jpeg.decode(demo('left'), { useTArray: true, formatAsRGBA: true });
const [x0, y0, w, h] = [0.09 * side.width, 0.6 * side.height, 0.27 * side.width, 0.33 * side.height].map(Math.round);
const crop = Buffer.alloc(w * h * 4);
for (let y = 0; y < h; y++) crop.set(side.data.subarray(((y0 + y) * side.width + x0) * 4, ((y0 + y) * side.width + x0 + w) * 4), y * w * 4);
const answer = JSON.parse(readFileSync(new URL('../test/fixtures/scan/golf-demo-answer.json', import.meta.url), 'utf8'));
// the owner told us which wheels the demo car has (2026-12-08): Golf Mk7 GTD Nogaro 18 in, listed in the Golf's manifest.
// The test fixture keeps its own answer (aftermarket), which the analyse tests check against a smaller wheel list.
answer.wheels = { style: 'factory', factoryWheel: 'nogaro', design: 'twin-spoke', description: 'GTD Nogaro 18 in, dark grey (a Golf Mk7 GTD wheel)', confidence: 0.9 };
const providers = { chat: async () => structuredClone(answer) };
const photos = { front34: url(demo('front')), side: url(demo('left')), rear34: url(demo('rear')), wheel: url(jpeg.encode({ data: crop, width: w, height: h }, 85).data) };
const { build, details } = await analyseScan({ photos, carName: 'VW Golf Mk6' }, { providers });
delete details.usage;
details.ms = 0;
writeFileSync(new URL('../test/fixtures/golf/golf-build.json', import.meta.url), JSON.stringify({ build, details }, null, 2) + '\n');
console.log(JSON.stringify(build));
