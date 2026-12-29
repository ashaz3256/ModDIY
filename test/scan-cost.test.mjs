import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { analyseScan, decodePhoto, modelPhotos, SHOTS } from '../lib/scan/analyse.mjs';
import { estimate, imageTokens, renderReport, sentSize, textTokens } from '../scripts/cost-report.mjs';

const jpg = (n) => 'data:image/jpeg;base64,' + readFileSync(new URL('./fixtures/golf/golf-' + n + '.jpg', import.meta.url)).toString('base64');
const photos = { front34: jpg('front'), side: jpg('left'), rear34: jpg('rear'), wheel: jpg('right') };
const answer = JSON.parse(readFileSync(new URL('./fixtures/scan/golf-demo-answer.json', import.meta.url), 'utf8'));

test('SCAN_MODEL_PX: off sends the photos untouched; on shrinks only what the model sees', async () => {
  const images = Object.fromEntries(SHOTS.map((s) => [s, decodePhoto(photos[s])]));
  assert.deepEqual(modelPhotos(photos, images, 0), SHOTS.map((s) => photos[s]));
  const small = modelPhotos(photos, images, 512).map(decodePhoto);
  for (const img of small) assert.equal(Math.max(img.width, img.height), 512);
  assert.equal(modelPhotos(photos, images, 4000)[0], photos.front34, 'never upscaled');
  // the pixel measurements still use the full photos: same build either way
  let sent;
  const providers = { chat: async (i, p, o) => { sent = o.photos; return structuredClone(answer); } };
  const keep = process.env.SCAN_MODEL_PX;
  try {
    delete process.env.SCAN_MODEL_PX;
    const full = await analyseScan({ photos }, { providers });
    process.env.SCAN_MODEL_PX = '512';
    const shrunk = await analyseScan({ photos }, { providers });
    assert.equal(Math.max(decodePhoto(sent[1]).width, decodePhoto(sent[1]).height), 512);
    assert.deepEqual(shrunk.build, full.build);
  } finally {
    if (keep === undefined) delete process.env.SCAN_MODEL_PX; else process.env.SCAN_MODEL_PX = keep;
  }
});

test('an unreadable photo fails before the model is called', async () => {
  let calls = 0;
  await assert.rejects(
    analyseScan({ photos: { ...photos, wheel: 'data:image/jpeg;base64,' + Buffer.from('nope').toString('base64') } }, { providers: { chat: async () => { calls++; return answer; } } }),
    (e) => e.status === 400,
  );
  assert.equal(calls, 0);
});

test('cost estimate: token maths and the report', async () => {
  assert.equal(imageTokens(1600, 1200), 2560);
  assert.equal(imageTokens(5152, 3864), imageTokens(2576, 1932), 'capped at the model resolution limit');
  assert.equal(textTokens('abcdefgh'), 2);
  assert.deepEqual(sentSize(0), [1600, 1200]);
  assert.deepEqual(sentSize(1024), [1024, 768]);
  const full = await estimate({ photos, answer });
  const small = await estimate({ photos, answer, modelPx: 1024 });
  assert.equal(full.imageIn, 4 * 2560);
  assert.ok(small.imageIn < full.imageIn / 2);
  const md = renderReport({ full, small, real: [], date: 'd', smallPx: 1024 });
  assert.match(md, /\*\*Total\*\*/);
  assert.match(md, /## Two ways to cut it/);
  assert.match(md, /No real usage yet/);
  assert.match(renderReport({ full, small, real: [{ input_tokens: 12000, output_tokens: 900 }], date: 'd', smallPx: 1024 }), /Real usage from 1 cached eval calls: 12000 input and 900 output/);
});
