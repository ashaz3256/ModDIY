// The community and price-alert SQL (supabase/schema.sql and its migration) matches what the server sends.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { EVENT_NAMES } from '../lib/site/routes.mjs';

const schema = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
const migration = readFileSync(new URL('../supabase/migrations/2026-12-09-community-price-alerts.sql', import.meta.url), 'utf8');
const site = readFileSync(new URL('../public/site.js', import.meta.url), 'utf8');

test('every event name the server counts is allowed by the database and the page', () => {
  for (const sql of [schema, migration]) {
    const lists = [...sql.matchAll(/site_events_name_check\s+check \(name in \(([^)]*)\)\)/g)].map((m) => m[1].match(/'([a-z_]+)'/g).map((s) => s.slice(1, -1)));
    assert.ok(lists.length >= 1);
    for (const list of lists) assert.deepEqual(list, EVENT_NAMES);
  }
  for (const name of EVENT_NAMES) assert.match(site, new RegExp("'" + name + "'"));
});

test('schema.sql has the same community and price-alert tables as the migration, safe to run again', () => {
  for (const name of ['community_builds', 'community_likes', 'price_watches']) {
    assert.match(schema, new RegExp('create table if not exists public\\.' + name + ' '));
    assert.match(migration, new RegExp('create table if not exists public\\.' + name + ' '));
    assert.match(migration, new RegExp('alter table public\\.' + name + ' enable row level security'));
  }
  assert.match(migration, /drop trigger if exists community_likes_count/);
  assert.match(migration, /create or replace function public\.community_cars/);
  // no grants to the browser roles: only the server (service role) reaches these tables
  assert.doesNotMatch(migration, /grant (select|insert|update|delete)[^;]*(community|price_watches)[^;]*to (anon|authenticated)/i);
});
