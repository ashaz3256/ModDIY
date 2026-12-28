// Sign up, log in, password reset and profile logic (public/auth-forms.js) against a mocked Supabase Auth client.
import assert from 'node:assert/strict';
import test from 'node:test';
import { validateAuth, friendlyError, safeNext, createAccountActions, deleteAccount } from '../public/auth-forms.js';

// Behaves like supabase-js auth: { data, error } results, never throws.
function mockAuth({ confirmEmail = false } = {}) {
  const users = new Map(); // email -> { password, name, confirmed }
  const calls = [];
  let session = null, recovery = false;
  const err = (message, code) => ({ data: { user: null, session: null }, error: { message, code } });
  const auth = {
    async signUp({ email, password, options }) {
      calls.push(['signUp', email, options]);
      if (password.length < 6) return err('Password should be at least 6 characters.', 'weak_password');
      if (users.has(email)) return { data: { user: { id: 'x', identities: [] }, session: null }, error: null };
      users.set(email, { password, name: options?.data?.name, confirmed: !confirmEmail });
      const user = { id: 'u-' + email, email, identities: [{}], user_metadata: options?.data };
      session = confirmEmail ? null : { user };
      return { data: { user, session }, error: null };
    },
    async signInWithPassword({ email, password }) {
      calls.push(['signIn', email]);
      const u = users.get(email);
      if (!u || u.password !== password) return err('Invalid login credentials', 'invalid_credentials');
      if (!u.confirmed) return err('Email not confirmed', 'email_not_confirmed');
      session = { user: { email } };
      return { data: { session }, error: null };
    },
    async resetPasswordForEmail(email, opts) {
      calls.push(['reset', email, opts]);
      if (calls.filter((c) => c[0] === 'reset').length > 3) return err('For security purposes, you can only request this after 60 seconds.', 'over_email_send_rate_limit');
      if (users.has(email)) recovery = email;
      return { data: {}, error: null };
    },
    async updateUser(patch) {
      calls.push(['update', patch]);
      const email = session?.user?.email || recovery;
      if (!email) return err('Auth session missing!', 'session_not_found');
      const u = users.get(email);
      if (patch.password) {
        if (patch.password === u.password) return err('New password should be different from the old password.', 'same_password');
        u.password = patch.password;
      }
      if (patch.data?.name) u.name = patch.data.name;
      return { data: { user: { email, user_metadata: { name: u.name } } }, error: null };
    },
  };
  return { client: { auth }, users, calls, confirm: (e) => { users.get(e).confirmed = true; }, signOut: () => { session = null; } };
}

test('form checks give one clear message per field', () => {
  assert.deepEqual(validateAuth({ mode: 'login', email: 'a@b.co', password: 'x' }).errors, {}, 'login does not enforce length: old accounts may have short passwords');
  assert.deepEqual(validateAuth({ mode: 'login', email: 'nope', password: '' }).errors, { email: 'Enter a valid email address.', password: 'Enter your password.' });
  assert.deepEqual(validateAuth({ mode: 'signup', name: ' ', email: 'a@b.co', password: 'short' }).errors, { name: 'Enter your name.', password: 'Use at least 8 characters.' });
  assert.deepEqual(validateAuth({ mode: 'reset', password: 'longenough', confirm: 'different' }).errors, { confirm: 'The two passwords do not match.' });
  assert.equal(validateAuth({ mode: 'reset', password: 'longenough', confirm: 'longenough' }).ok, true);
});

test('sign up then log in, with clear errors for wrong passwords and duplicate accounts', async () => {
  const m = mockAuth();
  const a = createAccountActions(m.client, { origin: 'https://moddiy.test', next: '/studio' });
  assert.deepEqual(await a.signUp({ name: ' Sam ', email: ' sam@example.com ', password: 'goodpassword' }), { status: 'signed-in' });
  assert.equal(m.users.get('sam@example.com').name, 'Sam');
  assert.equal(m.calls[0][2].emailRedirectTo, 'https://moddiy.test/studio');
  await assert.rejects(a.signUp({ name: 'Sam', email: 'sam@example.com', password: 'goodpassword' }), (e) => friendlyError(e) === 'There is already an account with that email. Log in instead.');
  m.signOut();
  await assert.rejects(a.logIn('sam@example.com', 'wrong'), (e) => friendlyError(e) === 'That email and password do not match.');
  assert.deepEqual(await a.logIn('sam@example.com', 'goodpassword'), { status: 'signed-in' });
});

test('sign up with email confirmation switched on asks the user to check their inbox', async () => {
  const m = mockAuth({ confirmEmail: true });
  const a = createAccountActions(m.client);
  assert.deepEqual(await a.signUp({ name: 'Jo', email: 'jo@example.com', password: 'goodpassword' }), { status: 'confirm-email' });
  await assert.rejects(a.logIn('jo@example.com', 'goodpassword'), (e) => /Confirm your email first/.test(friendlyError(e)));
  m.confirm('jo@example.com');
  assert.deepEqual(await a.logIn('jo@example.com', 'goodpassword'), { status: 'signed-in' });
});

test('password reset: same answer for unknown emails, a working reset link, and clear failures', async () => {
  const m = mockAuth();
  const a = createAccountActions(m.client, { origin: 'https://moddiy.test' });
  await a.signUp({ name: 'Sam', email: 'sam@example.com', password: 'oldpassword' });
  m.signOut();
  assert.deepEqual(await a.requestReset('nobody@example.com'), { status: 'sent' }, 'does not reveal who has an account');
  assert.deepEqual(await a.requestReset('sam@example.com'), { status: 'sent' });
  assert.equal(m.calls.find((c) => c[0] === 'reset')[2].redirectTo, 'https://moddiy.test/login?mode=reset');
  await assert.rejects(a.setPassword('oldpassword'), (e) => /not used before/.test(friendlyError(e)));
  assert.deepEqual(await a.setPassword('newpassword'), { status: 'saved' });
  assert.deepEqual(await a.logIn('sam@example.com', 'newpassword'), { status: 'signed-in' });
  await a.requestReset('sam@example.com');
  await assert.rejects(a.requestReset('sam@example.com'), (e) => friendlyError(e) === 'Too many tries. Wait a minute and try again.');
  // an expired or reused reset link has no session behind it
  const fresh = createAccountActions(mockAuth().client);
  await assert.rejects(fresh.setPassword('whatever123'), (e) => /link has expired/.test(friendlyError(e)));
});

test('profile: change name, and delete account through the server', async () => {
  const m = mockAuth();
  const a = createAccountActions(m.client);
  await a.signUp({ name: 'Sam', email: 'sam@example.com', password: 'goodpassword' });
  assert.equal((await a.updateName('  Samira ')).user_metadata.name, 'Samira');

  const sent = [];
  const fakeFetch = async (url, init) => { sent.push([url, init]); return { ok: true, json: async () => ({ ok: true }) }; };
  assert.equal(await deleteAccount(fakeFetch, { authorization: 'Bearer t' }), true);
  assert.equal(sent[0][0], '/api/account/delete');
  assert.deepEqual(JSON.parse(sent[0][1].body), { confirm: 'DELETE' });
  assert.equal(sent[0][1].headers.authorization, 'Bearer t');
  const refuse = async () => ({ ok: false, json: async () => ({ error: 'Log in again, then retry.' }) });
  await assert.rejects(deleteAccount(refuse, {}), /Log in again/);
});

test('error text never leaks raw provider messages, and redirects stay on this site', () => {
  assert.equal(friendlyError({ message: 'TypeError: Failed to fetch' }), 'Could not reach the sign-in service. Check your connection and try again.');
  assert.equal(friendlyError({ message: 'duplicate key value violates unique constraint "users_pkey"' }), 'Something went wrong. Try again in a moment.');
  assert.equal(friendlyError(null), 'Something went wrong. Try again in a moment.');
  assert.equal(safeNext('/profile'), '/profile');
  assert.equal(safeNext('/hot?car=1#enter'), '/hot?car=1#enter');
  for (const bad of ['//evil.example', 'https://evil.example', '/\\evil.example', '/\t/evil.example', '/\n/evil.example', '/\r\\evil.example', '/ok\\..\\evil', null, 'javascript:alert(1)']) assert.equal(safeNext(bad), '/scan', String(bad));
});
