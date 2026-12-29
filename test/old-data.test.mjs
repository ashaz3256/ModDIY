// Old data goes when the privacy page says it does (docs/OLD_DATA.md), and nothing else ever does.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { database, sqlFile } from './pg.mjs';

const CHECK = sqlFile('migrations/2026-12-28-old-data-1-check.sql'), DAILY = sqlFile('migrations/2026-12-28-old-data-2-daily.sql');
const count = async (db, t) => (await db.query(`select count(*)::int n from ${t}`)).rows[0].n, short = (rows) => rows.map((r) => [r.what, Number(r.kept), Number(r.too_old), Number(r.deleted)]);

// one row just inside each limit, one just past it, and one brand new
async function fill(db) {
  await db.exec('alter table public.letters_of_intent disable trigger user');
  for (const [i, age] of ['0 days', '364 days', '367 days', '729 days', '732 days'].entries()) {
    const at = `now() - interval '${age}'`, who = `p${i}@example.com`;
    await db.exec(`insert into quote_requests (created_at, name, email, postcode, car, mods, contact_ok) values (${at}, 'Test Person', '${who}', 'AB1 2CD', 'Ford Fiesta', '[{"key":"wheels"}]', true);
      insert into letters_of_intent (created_at, full_name, role, email, customer_type, intent, signature, agreed) values (${at}, 'Test Person', 'Driver', '${who}', 'driver', 'use', 'Test Person', true);
      insert into car_requests (created_at, make, model, year, email, car_key) values (${at}, 'Ford', 'Fiesta', 2014, '${who}', 'ford|fiesta|2014');
      insert into build_emails (created_at, email, mods) values (${at}, '${who}', '["Stance: Lowered"]');`);
  }
  await db.exec(`insert into fitters (business_name, contact_name, email, postcode, trades, agreed) values ('Test Shop', 'Test Person', 'shop@example.com', 'AB1 2CD', '{wheels}', true);
    insert into fitter_leads (quote_id, fitter_id) select q.id, f.id from quote_requests q, fitters f`);
}

test('the check counts and deletes nothing; the real run deletes only what is past its date, and can be run again', async () => {
  const db = await database(); await fill(db);
  const dry = short((await db.exec(CHECK)).at(-1).rows); assert.deepEqual(dry, [['quote_requests', 2, 3, 0], ['letters_of_intent', 4, 1, 0], ['car_requests', 4, 1, 0], ['build_emails', 2, 3, 0]]);
  for (const t of ['quote_requests', 'letters_of_intent', 'car_requests', 'build_emails']) assert.equal(await count(db, t), 5, t + ' is untouched by the check');
  for (const no of ['false', 'null']) { await db.query(`select * from delete_old_data(${no})`); assert.equal(await count(db, 'quote_requests'), 5, no); }
  assert.deepEqual(short((await db.query('select * from delete_old_data(true)')).rows), [['quote_requests', 2, 3, 3], ['letters_of_intent', 4, 1, 1], ['car_requests', 4, 1, 1], ['build_emails', 2, 3, 3]]);
  assert.equal((await db.query("select count(*)::int n from quote_requests where created_at < now() - interval '1 year'")).rows[0].n, 0); assert.equal(await count(db, 'letters_of_intent'), 4);
  assert.equal(await count(db, 'fitter_leads'), 2, 'which shops an old request went to goes with it'); assert.equal(await count(db, 'fitters'), 1);
  assert.deepEqual(short((await db.query('select * from delete_old_data(true)')).rows).map((r) => r.slice(2)), [[0, 0], [0, 0], [0, 0], [0, 0]]);
});

test('waitlist sign-ups go after a year, like the build emails they share a table with', async () => {
  const db = await database(); await db.exec(CHECK);
  for (const [who, age] of [['new', '0 days'], ['nearly', '364 days'], ['old', '367 days']]) await db.exec(`insert into build_emails (created_at, email, mods, marketing_ok, source) values (now() - interval '${age}', '${who}@example.com', '[]', true, 'waitlist.tiktok')`);
  await db.query('select * from delete_old_data(true)');
  assert.deepEqual((await db.query('select email from build_emails order by created_at')).rows.map((r) => r.email), ['nearly@example.com', 'new@example.com']);
});

test('visitors and signed-in people cannot run it; the server can', async () => {
  const db = await database();
  for (const role of ['anon', 'authenticated']) for (const arg of ['', 'true']) await assert.rejects(db.as(role, `select * from public.delete_old_data(${arg})`), /permission denied/, role);
  assert.equal((await db.as('service_role', 'select * from public.delete_old_data()')).rows.length, 4);
});

test('a database without all the tables is fine, and running the files twice is too', async () => {
  const db = await database({ schema: false }); assert.deepEqual((await db.exec(CHECK)).at(-1).rows, []); await db.exec(CHECK);
  // pg_cron is part of Supabase, not of this small Postgres, so its two functions are stood in for
  await db.exec(`create schema cron; create table cron.job (jobname text primary key, schedule text, command text, active boolean default true);
    create function cron.schedule(text, text, text) returns void language sql as $$ insert into cron.job values ($1, $2, $3) on conflict (jobname) do update set schedule = $2, command = $3 $$`);
  assert.match(DAILY, /^create extension if not exists pg_cron/m); const daily = DAILY.replace(/^create extension.*$/m, '');
  for (let i = 0; i < 2; i++) { const { rows } = (await db.exec(daily)).at(-1); assert.equal(rows.length, 1); assert.equal(rows[0].command, 'select public.delete_old_data(true)'); await db.query(rows[0].command); }
});

test('the dates in the database are the ones on the privacy page, and schema.sql has the same function', () => {
  const page = readFileSync(new URL('../public/privacy.html', import.meta.url), 'utf8'), keep = (t) => CHECK.match(new RegExp(`'${t}',\\s+interval '([^']+)'`))[1];
  assert.match(page, /quote requests: up to one year/i); assert.equal(keep('quote_requests'), '1 year'); assert.match(page, /Letters of intent and car requests:[^<]*two years/); assert.equal(keep('letters_of_intent'), '2 years'); assert.equal(keep('car_requests'), '2 years');
  assert.match(page, /Build emails: up to one year/); assert.equal(keep('build_emails'), '1 year');
  // the waitlist is kept in build_emails too (lib/site/waitlist.mjs), so the same year must be on its own page and in the notice
  assert.match(page, /Waitlist: up to one year after you join/); assert.match(readFileSync(new URL('../public/waitlist.html', import.meta.url), 'utf8'), /We keep your email for up to a year, or until you unsubscribe/);
  const f = CHECK.slice(CHECK.indexOf('create or replace function'), CHECK.indexOf('-- The dry run')); assert.ok(sqlFile('schema.sql').includes(f));
});
