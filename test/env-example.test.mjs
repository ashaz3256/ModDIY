// .env.example lists every environment variable the app reads, each with a note and no value, and the server starts
// from a copy of it as it is (every variable set to an empty string).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const EXAMPLE = readFileSync(join(ROOT, '.env.example'), 'utf8');
const listed = [...EXAMPLE.matchAll(/^([A-Z][A-Z0-9_]*)=(.*)$/gm)];

function files(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(mjs|js)$/.test(f) ? [p] : [];
  });
}
// variables read by name in the server, lib/, scripts/ and the e2e run
function readInCode() {
  const names = new Set();
  for (const f of [join(ROOT, 'server.mjs'), join(ROOT, 'test/e2e.mjs'), ...files(join(ROOT, 'lib')), ...files(join(ROOT, 'scripts'))]) {
    for (const m of readFileSync(f, 'utf8').matchAll(/\b(?:process\.env|env)\.([A-Z][A-Z0-9_]+)\b/g)) names.add(m[1]);
  }
  return names;
}

test('every variable the code reads is in .env.example', () => {
  const names = new Set(listed.map((m) => m[1]));
  const missing = [...readInCode()].filter((n) => !names.has(n));
  assert.deepEqual(missing, [], 'add these to .env.example with a one-line note');
});

test('.env.example has a note above each variable and no values', () => {
  const lines = EXAMPLE.split('\n');
  assert.equal(new Set(listed.map((m) => m[1])).size, listed.length, 'no duplicates');
  for (const [line, name, value] of listed) {
    assert.equal(value, '', name + ' must have no value in the example');
    const above = lines[lines.indexOf(line) - 1];
    assert.match(above, /^(# \S|[A-Z][A-Z0-9_]*=$)/, name + ' needs a comment line above it (or shares the one above its group)');
  }
});

test('the server starts from an unedited copy of .env.example', async (t) => {
  const port = await new Promise((ok) => { const s = createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
  // --env-file does not override a variable already set, so PORT here wins over the empty one in the file
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, PORT: String(port), PITLANE_CACHE_DIR: join(ROOT, '.pitlane-cache-e2e') };
  const child = spawn(process.execPath, ['--env-file=.env.example', 'server.mjs'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(() => child.kill());
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  const started = Date.now();
  while (!/running on port/.test(out)) {
    if (child.exitCode !== null || Date.now() - started > 15000) assert.fail('server did not start: ' + out);
    await new Promise((r) => setTimeout(r, 100));
  }
  const base = 'http://127.0.0.1:' + port;
  assert.equal((await fetch(base + '/')).status, 200);
  assert.deepEqual(await (await fetch(base + '/api/config')).json(), { supabaseUrl: '', supabaseAnonKey: '' });
  assert.deepEqual(await (await fetch(base + '/api/scan/reg')).json(), { available: false });
});
