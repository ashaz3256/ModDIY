// The car requests migration (docs/CAR_REQUESTS.md) must be safe to run on a database that already has both tables,
// and safe to run twice. No Postgres here, so this checks the SQL text for the guards that make it so.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const MIGRATION = read('supabase/migrations/2026-12-08-one-car-requests-table.sql');
const SCHEMA = read('supabase/schema.sql');
const code = (sql) => sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');

test('every change in the migration checks before it acts', () => {
  const sql = code(MIGRATION);
  for (const m of sql.matchAll(/create table ([^\n(]+)/gi)) assert.match(m[1], /^if not exists /i, m[0]);
  for (const m of sql.matchAll(/add column ([^\n]+)/gi)) assert.match(m[1], /^if not exists /i, m[0]);
  for (const m of sql.matchAll(/create index ([^\n]+)/gi)) assert.match(m[1], /^if not exists /i, m[0]);
  for (const m of sql.matchAll(/create (or replace )?function/gi)) assert.ok(m[1], 'functions are replaced, not created: ' + m[0]);
  // a constraint is added only when pg_constraint does not have it yet
  const adds = [...sql.matchAll(/add constraint (\w+)/gi)].map((m) => m[1]);
  assert.ok(adds.length >= 2);
  for (const name of adds) assert.match(sql, new RegExp("conname = '" + name + "'"), name);
  // a policy is dropped before it is created
  for (const m of sql.matchAll(/create policy ("[^"]+") on ([\w.]+)/gi)) assert.ok(sql.includes(`drop policy if exists ${m[1]} on ${m[2]}`), m[0]);
  // the copy only runs when the old table is there, and skips rows already copied
  assert.match(sql, /if to_regclass\('public\.scan_car_requests'\) is not null then\s+insert into public\.car_requests/);
  assert.match(sql, /on conflict \(car_key, user_id\) do nothing/);
  assert.match(sql, /add constraint car_requests_car_key_user_id_key unique \(car_key, user_id\)/);
  // nothing is deleted by the script itself: dropping the old table is left to the owner, by hand
  assert.doesNotMatch(sql, /\bdrop (table|function)\b/i);
  assert.match(sql, /^begin;$/m);
  assert.match(sql, /^commit;$/m);
});

test('the copied car key matches the one the server writes', async () => {
  const { carRequest } = await import('../lib/scan/requests.mjs');
  const { carRequest: formRequest } = await import('../lib/site/validate.mjs');
  assert.match(MIGRATION, /lower\(s\.make \|\| '\|' \|\| s\.model \|\| '\|' \|\| coalesce\(s\.year::text, ''\)\)/);
  assert.equal(carRequest({ make: 'Ford', model: 'Focus' }).car_key, 'ford|focus|');
  assert.equal(carRequest({ make: 'Ford', model: 'Focus', year: 2014 }).car_key, formRequest({ make: 'Ford', model: 'Focus', year: 2014, email: 'a@example.com' }).row.car_key);
});

test('schema.sql has the same end state and no longer creates the scan table', () => {
  const steps = MIGRATION.slice(MIGRATION.indexOf('-- 1. The table'), MIGRATION.indexOf('commit;')).trim();
  assert.ok(SCHEMA.includes(steps), 'schema.sql carries the migration steps word for word');
  assert.doesNotMatch(code(SCHEMA), /create table if not exists public\.scan_car_requests/);
  // the functions the server calls exist
  for (const fn of ['car_request_counts', 'top_car_requests']) assert.match(SCHEMA, new RegExp('function public\\.' + fn + '\\('));
  assert.match(read('lib/scan/requests.mjs'), /rpc\/car_request_counts/);
  assert.match(read('lib/site/routes.mjs'), /rpc\('top_car_requests'/);
});
