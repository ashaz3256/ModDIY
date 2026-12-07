import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { readCatalogue } from '../lib/builds.mjs';
import { createRegLookup, dvlaLookup, DVLA_URL, mockLookup, normaliseReg } from '../lib/scan/reg.mjs';
import { createApp } from '../server.mjs';

test('plates are normalised and checked', () => {
  assert.equal(normaliseReg(' ab12 cde '), 'AB12CDE');
  assert.equal(normaliseReg('ab-12-cde'), 'AB12CDE');
  for (const bad of ['', 'ABCDEF', 'AB12 CDE FGH', 'AB12<CDE>']) assert.throws(() => normaliseReg(bad), (e) => e.status === 400, bad);
});

test('mock lookup fills make, colour and year', async () => {
  const m = mockLookup();
  assert.deepEqual(await m.lookup('ab12 cde'), { make: 'Volkswagen', colour: 'Silver', colourHex: '#b4b8bd', year: 2012, fuel: 'Petrol' });
  assert.equal(await m.lookup('ZZ99 ZZZ'), null);
});

test('DVLA adapter sends the plate with the key and maps the answer; 404 is no car; errors are 502', async () => {
  const calls = [];
  const ok = async (url, init) => { calls.push({ url, init }); return { ok: true, status: 200, json: async () => ({ registrationNumber: 'MD18BMW', make: 'BMW', colour: 'BLUE', yearOfManufacture: 2018, fuelType: 'PETROL' }) }; };
  const v = await dvlaLookup({ key: 'k', fetchImpl: ok }).lookup('md18 bmw');
  assert.equal(calls[0].url, DVLA_URL);
  assert.equal(calls[0].init.headers['x-api-key'], 'k');
  assert.deepEqual(JSON.parse(calls[0].init.body), { registrationNumber: 'MD18BMW' });
  assert.deepEqual(v, { make: 'BMW', colour: 'Blue', colourHex: '#1f3e8c', year: 2018, fuel: 'Petrol' });
  assert.equal(await dvlaLookup({ key: 'k', fetchImpl: async () => ({ ok: false, status: 404 }) }).lookup('AB12CDE'), null);
  await assert.rejects(dvlaLookup({ key: 'k', fetchImpl: async () => ({ ok: false, status: 500 }) }).lookup('AB12CDE'), (e) => e.status === 502);
  await assert.rejects(dvlaLookup({ key: 'k', fetchImpl: async () => { throw new Error('offline'); } }).lookup('AB12CDE'), (e) => e.status === 502);
});

test('the service is chosen from settings; none means off', () => {
  assert.equal(createRegLookup({ env: {} }), null);
  assert.equal(createRegLookup({ env: { REG_LOOKUP: 'dvla' } }), null); // no key
  assert.equal(createRegLookup({ env: { REG_LOOKUP: 'dvla', REG_LOOKUP_KEY: 'k' } }).name, 'dvla');
  assert.equal(createRegLookup({ env: { REG_LOOKUP: 'mock' } }).name, 'mock');
});

test('GET/POST /api/scan/reg', async (t) => {
  const start = async (regLookup) => {
    const server = createApp(await readCatalogue(), { providers: { chat: async () => ({}) }, regLookup }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => new Promise((ok) => { server.close(ok); server.closeAllConnections(); }));
    return (method, body) => fetch('http://127.0.0.1:' + server.address().port + '/api/scan/reg', { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  };
  const off = await start(null);
  assert.deepEqual(await (await off('GET')).json(), { available: false });
  assert.equal((await off('POST', { reg: 'AB12CDE' })).status, 404);
  const on = await start(mockLookup());
  assert.deepEqual(await (await on('GET')).json(), { available: true });
  const r = await on('POST', { reg: 'ab12 cde' });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.vehicle.make, 'Volkswagen');
  assert.ok(!JSON.stringify(j).includes('AB12'), 'the plate is not echoed back');
  assert.equal((await on('POST', { reg: 'ZZ99ZZZ' })).status, 404);
  assert.equal((await on('POST', { reg: 'hello' })).status, 400);
});
