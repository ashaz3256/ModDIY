// A real Postgres for tests, inside Node (PGlite): nothing to install, nothing online, gone when the test ends. It has just enough
// of Supabase (its roles, auth.users and auth.uid()) to run supabase/schema.sql and check who can do what.
//   const db = await database(); await db.as('anon', "select …"); await db.as('authenticated', "select …", { user: id });
import { readFileSync } from 'node:fs';
import { after } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

export const sqlFile = (p) => readFileSync(new URL('../supabase/' + p, import.meta.url), 'utf8');
const SUPABASE = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create schema extensions;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, email_confirmed_at timestamptz, created_at timestamptz default now(), raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.role() returns text language sql stable as $$ select current_user::text $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
grant usage on schema public, auth to anon, authenticated, service_role;
-- what a Supabase project does for every table and function made in "public": the policies are what keeps people out
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;`;

const open = [];
after(() => Promise.all(open.map((db) => db.close())));             // left open, each file waits about ten seconds before it ends

export async function database({ schema = true } = {}) {
  const db = new PGlite(); open.push(db); await db.exec(SUPABASE); if (schema) await db.exec(sqlFile('schema.sql'));
  // runs one statement as a visitor ("anon"), a signed-in person or the server, and puts the role back whatever happens
  db.as = (role, sql, { user = '', email = '', params = [] } = {}) => db.transaction(async (t) => {
    await t.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)`, [user, JSON.stringify({ sub: user, email, role })]);
    await t.exec(`set local role ${role}`); return t.query(sql, params);
  });
  return db;
}
