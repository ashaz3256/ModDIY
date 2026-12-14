// Loading a car as the customer sees it (public/engine/loading.js): progress that never runs backwards, a stalled
// download that gives up, and every kind of failure turned into words a customer can read.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LoadError, explainLoad, canRetry, createProgress, watchStall } from '../public/engine/loading.js';

test('every failure gets a reason and a sentence a customer can read', () => {
  const cases = [
    [Object.assign(new Error('fetch for "/models/golf.glb" responded with 404: Not Found'), { response: { status: 404 } }), 'missing'],
    [new Error('fetch for "/models/golf.glb" responded with 404: Not Found'), 'missing'],
    [new Error('No manifest at manifests/nope.json'), 'missing'],
    [new Error('loadCar: there is no car "nope"'), 'missing'],
    [new Error('fetch for "/models/m5.glb" responded with 503: Service Unavailable'), 'server'],
    [new TypeError('Failed to fetch'), 'network'],
    [new TypeError('NetworkError when attempting to fetch resource.'), 'network'],
    [new TypeError('Load failed'), 'network'],
    [new SyntaxError('Unexpected token < in JSON at position 0'), 'broken'],
    [new Error('THREE.GLTFLoader: Unsupported asset. glTF versions >=2.0 are supported.'), 'broken'],
    [new Error('manifest: "roles" must be an object'), 'broken'],
    [new Error('Error creating WebGL context.'), 'graphics'],
    [new Error('something nobody thought of'), 'unknown'],
    [null, 'unknown'], ['a bare string', 'unknown'],
  ];
  for (const [error, reason] of cases) {
    const e = explainLoad(error);
    assert.ok(e instanceof LoadError); assert.equal(e.reason, reason, String(error && error.message));
    assert.match(e.message, /^[A-Z].*\.$/, 'a whole sentence'); assert.ok(e.message.length < 120);
    assert.doesNotMatch(e.message, /glb|gltf|fetch|404|manifest|undefined|null|Error/i, 'no jargon: ' + e.message);
    if (error) assert.equal(e.cause, error, 'the real error is kept for the console');
  }
  // offline wins over whatever the browser said
  assert.equal(explainLoad(new TypeError('Failed to fetch'), { online: false }).reason, 'offline');
  // one that is already explained passes through untouched
  const mine = new LoadError('slow', 'Too slow.'); assert.equal(explainLoad(mine), mine);
});

test('"Try again" is offered only where trying again can help', () => {
  for (const r of ['offline', 'network', 'server', 'slow', 'unknown']) assert.equal(canRetry(r), true, r);
  for (const r of ['missing', 'broken', 'graphics']) assert.equal(canRetry(r), false, r);
});

test('progress adds up its parts by weight and never runs backwards', () => {
  const seen = [], p = createProgress({ manifest: 2, model: 90, wheels: 4, build: 4 }, s => seen.push(s));
  p.done('manifest'); assert.equal(seen.at(-1).share, 0.02);
  p.report('model', { lengthComputable: true, loaded: 1000, total: 4000 }); assert.equal(seen.at(-1).share, 0.245); assert.equal(seen.at(-1).bytes, 1000);
  p.report('model', { lengthComputable: true, loaded: 3000, total: 4000 }); assert.equal(seen.at(-1).share, 0.695);
  p.report('model', { lengthComputable: true, loaded: 2000, total: 4000 }); assert.equal(seen.at(-1).share, 0.695, 'a late, smaller report does not pull it back');
  p.done('model'); assert.equal(seen.at(-1).share, 0.92);
  p.done('wheels'); p.done('build'); assert.equal(seen.at(-1).share, 1);
  p.report('model', { lengthComputable: true, loaded: 1, total: 4000 }); p.done('nope'); p.report('nope', {});
  assert.equal(p.share, 1);
  for (let i = 1; i < seen.length; i++) assert.ok(seen[i].share >= seen[i - 1].share);
});

test('progress says "unknown" rather than guess when the server gives no size, or the wrong one', () => {
  const seen = [], p = createProgress({ manifest: 2, model: 90, build: 8 }, s => seen.push(s));
  p.done('manifest');
  p.report('model', { lengthComputable: false, loaded: 500000, total: 0 });
  assert.equal(seen.at(-1).share, null); assert.equal(seen.at(-1).bytes, 500000, 'but it still says how much has arrived');
  p.done('model'); assert.equal(seen.at(-1).share, 0.92, 'known again once the part is in');
  // a compressed transfer: more bytes counted than the header promised
  const q = [], z = createProgress({ model: 1 }, s => q.push(s));
  z.report('model', { lengthComputable: true, loaded: 100, total: 1000 }); assert.equal(q.at(-1).share, 0.1);
  z.report('model', { lengthComputable: true, loaded: 1500, total: 1000 }); assert.equal(q.at(-1).share, null);
  z.done('model'); assert.equal(q.at(-1).share, 1);
});

// a clock the test moves by hand
function clock() { let now = 0, id = 0; const timers = new Map(); return { setTimer: (fn, ms) => { timers.set(++id, [now + ms, fn]); return id; }, clearTimer: i => timers.delete(i), tick(ms) { now += ms; for (const [i, [at, fn]] of [...timers]) if (at <= now) { timers.delete(i); fn(); } }, get waiting() { return timers.size; } }; }

test('a download that goes quiet is given up on; one that keeps arriving is not', async () => {
  const c = clock(), w = watchStall(30000, c); let settle; const work = new Promise(r => { settle = r; });
  const result = w.wait(work).then(v => ['ok', v], e => ['failed', e]);
  for (let i = 0; i < 10; i++) { c.tick(20000); w.kick(); }           // 200 seconds, but bytes every 20
  settle('the car'); assert.deepEqual(await result, ['ok', 'the car']);
  w.stop(); assert.equal(c.waiting, 0, 'no timer left behind');

  const d = clock(), v = watchStall(30000, d);
  const stalled = v.wait(new Promise(() => {})).then(x => ['ok', x], e => ['failed', e]);
  d.tick(10000); v.kick(); d.tick(29000); d.tick(2000);
  const [how, error] = await stalled;
  assert.equal(how, 'failed'); assert.ok(error instanceof LoadError); assert.equal(error.reason, 'slow'); assert.equal(canRetry(error.reason), true);
  v.kick(); assert.equal(d.waiting, 0, 'once it has given up, a late byte does not start it again');
});

test('a watch that is stopped never fires, and one never waited on raises nothing', async () => {
  const c = clock(), w = watchStall(1000, c); w.stop(); c.tick(5000); assert.equal(c.waiting, 0);
  const d = clock(); watchStall(1000, d); d.tick(5000);              // fires with nobody listening: must not be an unhandled rejection
  await new Promise(r => setImmediate(r));
});
