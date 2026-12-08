import assert from 'node:assert/strict';
import test from 'node:test';
import { GET, POST, scanMode } from '../lib/studio/scan.js';

const jpeg = 'data:image/jpeg;base64,' + Buffer.from('not really a jpeg').toString('base64');
const post = (images) =>
  POST(new Request('http://localhost/api/scan', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ images }),
  }));
const get = (id) => GET(new Request('http://localhost/api/scan?id=' + encodeURIComponent(id)));

function withEnv(t, vars) {
  const before = {};
  for (const [k, v] of Object.entries(vars)) {
    before[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  t.after(() => {
    for (const [k, v] of Object.entries(before)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });
}

test('configure is the default scan mode and the paid 3D route is off', async (t) => {
  withEnv(t, { SCAN_MODE: undefined, SCAN_MOCK: '1', FAL_KEY: 'unused' });
  assert.equal(scanMode(), 'configure');
  const r = await post([jpeg, jpeg, jpeg]);
  assert.equal(r.status, 404);
  const j = await r.json();
  assert.equal(j.mode, 'configure');
  assert.match(j.error, /\/api\/scan\/analyse/);
  assert.equal((await get('mock-1700000000000')).status, 404);
});

test('an unknown SCAN_MODE falls back to configure', (t) => {
  withEnv(t, { SCAN_MODE: 'something-else' });
  assert.equal(scanMode(), 'configure');
});

test('SCAN_MODE=reconstruct keeps the fal route working (mock)', async (t) => {
  withEnv(t, { SCAN_MODE: 'reconstruct', SCAN_MOCK: '1' });
  assert.equal(scanMode(), 'reconstruct');
  const r = await post([jpeg, jpeg, jpeg]);
  assert.equal(r.status, 200);
  const { id } = await r.json();
  assert.match(id, /^mock-\d+$/);
  const s = await get(id);
  assert.equal(s.status, 200);
  assert.equal((await s.json()).status, 'working');
  assert.equal((await post([jpeg])).status, 400);
});

test('SCAN_MODE=reconstruct without a key or mock says the service is not connected', async (t) => {
  withEnv(t, { SCAN_MODE: 'reconstruct', SCAN_MOCK: undefined, FAL_KEY: undefined });
  assert.equal((await post([jpeg, jpeg, jpeg])).status, 503);
});
