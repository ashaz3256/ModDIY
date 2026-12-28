// Who may add rows to the database without going through the site's server, on a real Postgres inside Node (test/pg.mjs):
// supabase/migrations/2026-12-28-server-saves-forms.sql and the same rules in supabase/schema.sql.
import assert from 'node:assert/strict';
import test from 'node:test';
import { database, sqlFile } from './pg.mjs';

const FILE = sqlFile('migrations/2026-12-28-server-saves-forms.sql');
const ME = '11111111-1111-4111-8111-111111111111', YOU = '22222222-2222-4222-8222-222222222222';
const FORMS = {
  letters_of_intent: "insert into letters_of_intent (full_name, role, email, customer_type, intent, signature, agreed) values ('Test Person', 'Driver', 'a@example.com', 'driver', 'use', 'Test Person', true)",
  quote_requests: "insert into quote_requests (name, email, postcode, car, mods, contact_ok) values ('Test Person', 'a@example.com', 'AB1 2CD', 'Ford Fiesta', '[{\"key\":\"wheels\"}]', true)",
  data_requests: "insert into data_requests (email, kind) values ('a@example.com', 'delete')",
};
const mine = (over = {}) => { const r = { make: 'Ford', model: 'Focus', source: 'request', user: ME, email: null, key: null, ...over }; return `insert into car_requests (make, model, source, user_id, email, car_key) values ('${r.make}', '${r.model}', '${r.source}', ${r.user ? `'${r.user}'` : 'null'}, ${r.email ? `'${r.email}'` : 'null'}, '${r.key || (r.make + '|' + r.model + '|').toLowerCase()}') on conflict (car_key, user_id) do nothing`; };
const many = (table, n, cols, value) => `insert into ${table} (${cols}) select ${value} from generate_series(1, ${n}) i`;
async function people(options) { const db = await database(options); await db.exec(`insert into auth.users (id, email) values ('${ME}', 'me@example.com'), ('${YOU}', 'you@example.com')`); return db; }

async function check(db) {
  for (const [table, sql] of Object.entries(FORMS)) {
    for (const role of ['anon', 'authenticated']) await assert.rejects(db.as(role, sql, { user: role === 'anon' ? '' : ME }), /permission denied/, table + ' ' + role);
    await db.as('service_role', sql); assert.equal((await db.query(`select count(*)::int n from ${table}`)).rows[0].n, 1, 'the server still saves ' + table);
  }
  const me = (sql) => db.as('authenticated', sql, { user: ME });
  await assert.rejects(db.as('anon', mine({ user: null, email: 'a@example.com' })), /permission denied/);
  for (const bad of [{ user: YOU }, { user: null, email: 'a@example.com' }, { email: 'a@example.com' }, { source: 'form' }, { key: 'volkswagen|golf|2015' }]) await assert.rejects(me(mine(bad)), /row-level security|names_someone/, JSON.stringify(bad));
  await me(mine()); await me(mine()); await me(mine({ model: 'Fiesta', source: 'scan' })); assert.equal((await me('select count(*)::int n from car_requests')).rows[0].n, 2, 'asking twice counts once');
  await db.as('service_role', "insert into car_requests (make, model, year, email, car_key) values ('Ford', 'Focus', 2014, 'b@example.com', 'ford|focus|2014')");
  // each account has a limit, and setting an old date does not get round it
  const old = "now() - interval '3 days'", limits = [
    ['scans', 500, 'scan_id, status, created_at', `'s' || i, 'uploaded', ${old}`], ['builds', 200, 'source, build, created_at', `'studio', '{"schema":1}'::jsonb, ${old}`], ['car_requests', 98, 'make, model, source, car_key, created_at', `'Ford', 'M' || i, 'request', 'ford|m' || i || '|', ${old}`]];
  for (const [table, n, cols, value] of limits) {
    await assert.rejects(me(many(table, n + 1, cols, value)), /reached the limit/, table); await me(many(table, n, cols, value));
    await assert.rejects(me(many(table, 1, cols, value.replace(/\bi\b/g, '9999'))), /reached the limit/, table);
    assert.equal((await db.query(`select count(*)::int n from ${table} where user_id = $1 and created_at < now() - interval '1 day'`, [ME])).rows[0].n, 0, 'dated today, whatever was sent');
    await db.as('authenticated', many(table, 1, cols, value), { user: YOU }); // somebody else is not affected
  }
  // the scan page writes the same row again as the scan moves on
  const step = (status) => db.as('authenticated', `insert into scans (scan_id, car_name, photo_count, status) values ('abc', 'Ford Focus', 4, '${status}') on conflict (user_id, scan_id) do update set status = excluded.status`, { user: YOU });
  await step('uploaded'); await step('analysed'); assert.equal((await db.query("select status from scans where scan_id = 'abc'")).rows[0].status, 'analysed');
  await assert.rejects(db.as('authenticated', "insert into scans (scan_id, car_name) values ('long', repeat('x', 81))", { user: YOU }), /scans_short_text/);
  // nobody can call the helper on its own
  await assert.rejects(db.as('authenticated', 'select public.own_rows_cap()', { user: YOU }), /permission denied|trigger/);
}

test('the forms are saved by the server only, and one account can keep so much', async () => { await check(await people()); });

test('the migration does the same to a database made before it, keeps every row, and can be run twice', async () => {
  const db = await people();
  // put back what an older database has
  await db.exec(`drop trigger own_rows_cap on scans; drop trigger own_rows_cap on builds; drop trigger own_rows_cap on car_requests; alter table scans drop constraint scans_short_text; drop policy "own car requests: insert" on car_requests;
    grant insert on letters_of_intent, quote_requests, data_requests, car_requests to anon, authenticated;
    create policy "anyone can sign" on letters_of_intent for insert to anon, authenticated with check (agreed); create policy "anyone can ask for quotes" on quote_requests for insert to anon, authenticated with check (contact_ok);
    create policy "anyone can ask about their data" on data_requests for insert to anon, authenticated with check (status = 'open'); create policy "anyone can request a car" on car_requests for insert to anon, authenticated with check (true);`);
  await db.as('authenticated', "insert into scans (scan_id, car_name) values ('old', repeat('x', 200))", { user: YOU }); await db.as('anon', FORMS.data_requests);
  for (let i = 0; i < 2; i++) { const left = (await db.exec(FILE)).at(-1).rows.map((r) => r.table_name + ' ' + r.grantee); assert.deepEqual(left, ['builds authenticated', 'car_requests authenticated', 'scans authenticated']); }
  assert.equal((await db.query("select length(car_name)::int n from scans where scan_id = 'old'")).rows[0].n, 200, 'an old long name is left alone'); await db.exec('delete from data_requests');
  await check(db);
});

test('a report on a review is remembered for its month; other counters go after two days', async () => {
  const db = await people(), hit = async (key, seconds) => (await db.query('select * from rate_limit_hit($1, 1, $2)', [key, seconds])).rows[0].ok;
  await db.exec("insert into rate_limits (key, window_start, hits) values ('report:r1:me', now() - interval '20 days', 1), ('report:r2:me', now() - interval '32 days', 1), ('events:me', now() - interval '3 days', 1)");
  for (let i = 0; i < 1500; i++) await hit('other:' + (i % 7), 60);
  assert.deepEqual((await db.query("select key from rate_limits where key like 'report:%' or key like 'events:%'")).rows.map((r) => r.key), ['report:r1:me']);
  const month = 30 * 86400; let counted = 0; for (let i = 0; i < 30; i++) if (await hit('report:r3:me', month)) counted++; assert.equal(counted, 1);
});

test('schema.sql ends in the same place, and running it again does not open anything', async () => {
  const schema = sqlFile('schema.sql'), part = (from, to) => FILE.slice(FILE.indexOf(from), FILE.indexOf(to)).trim();
  assert.ok(schema.includes(part('-- How much one person can keep', '-- 4. A report')), 'the limits'); assert.ok(schema.includes(part('create or replace function public.rate_limit_hit', 'commit;')), 'the counter');
  for (const file of ['schema.sql', 'migrations/2026-12-08-one-car-requests-table.sql', 'migrations/2026-12-09-quote-requests.sql']) assert.doesNotMatch(sqlFile(file), /grant insert[^;]*to anon/i, file);
  const db = await people(); await db.exec(schema); for (const sql of Object.values(FORMS)) await assert.rejects(db.as('anon', sql), /permission denied/);
});
