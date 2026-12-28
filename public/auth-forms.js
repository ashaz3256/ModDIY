// The logic behind the login, sign-up, password-reset and profile forms, kept free of the page so tests can run it
// against a mocked Supabase client. Pages pass in the real client from /auth.js.

export const validEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || '').trim());
export const MIN_PASSWORD = 8;

// Returns { ok, errors } where errors maps a field (name, email, password, confirm) to a message.
export function validateAuth({ mode, name = '', email = '', password = '', confirm = '' }) {
  const errors = {};
  if (mode === 'signup' && !String(name).trim()) errors.name = 'Enter your name.';
  if (mode !== 'reset' && !validEmail(email)) errors.email = 'Enter a valid email address.';
  if (!password) errors.password = mode === 'reset' ? 'Enter a new password.' : 'Enter your password.';
  else if (mode !== 'login' && password.length < MIN_PASSWORD) errors.password = `Use at least ${MIN_PASSWORD} characters.`;
  if (mode === 'reset' && !errors.password && password !== confirm) errors.confirm = 'The two passwords do not match.';
  return { ok: Object.keys(errors).length === 0, errors };
}

// Supabase error text in, a sentence a driver can act on out.
export function friendlyError(err) {
  const m = String((err && (err.message || err.error_description || err.code)) || '');
  const code = String((err && err.code) || '');
  if (/invalid login credentials/i.test(m)) return 'That email and password do not match.';
  if (/email not confirmed/i.test(m)) return 'Confirm your email first. Look for our link in your inbox and your junk folder. No email? Write to hello@moddiy.co.uk.';
  if (/already registered|already exists/i.test(m)) return 'There is already an account with that email. Log in instead.';
  if (/rate limit|too many|over_.*_rate_limit/i.test(m + code)) return 'Too many tries. Wait a minute and try again.';
  if (/session missing|expired|otp_expired|invalid.*(token|jwt)/i.test(m + code)) return 'This link has expired or was already used. Ask for a new reset link.';
  if (/different from the old|same password/i.test(m)) return 'Choose a password you have not used before on this account.';
  if (/weak|at least \d+ char|should be at least/i.test(m)) return `Choose a stronger password of at least ${MIN_PASSWORD} characters.`;
  if (/signups? (not allowed|are disabled)|signup is disabled/i.test(m)) return 'New accounts are switched off right now.';
  if (/failed to fetch|network|load failed/i.test(m)) return 'Could not reach the sign-in service. Check your connection and try again.';
  if (/valid email|invalid.*email/i.test(m)) return 'Enter a valid email address.';
  return 'Something went wrong. Try again in a moment.';
}

// Only same-site paths may be used as a "go here after login" target.
export const safeNext = (n, fallback = '/scan') => (typeof n === 'string' && n.startsWith('/') && !/^\/[/\\]/.test(n) && !/[\u0000-\u001f\\]/.test(n) ? n : fallback);

export function createAccountActions(supabase, { origin = '', next = '/scan' } = {}) {
  const must = ({ error }) => { if (error) throw error; };
  return {
    async logIn(email, password) {
      must(await supabase.auth.signInWithPassword({ email: String(email).trim(), password }));
      return { status: 'signed-in' };
    },
    async signUp({ name, email, password }) {
      const { data, error } = await supabase.auth.signUp({
        email: String(email).trim(), password,
        options: { data: { name: String(name).trim() }, emailRedirectTo: origin + next },
      });
      if (error) throw error;
      // Supabase hides "already registered" by returning a user with no identities.
      if (data.user && !(data.user.identities || []).length) throw new Error('already registered');
      return { status: data.session ? 'signed-in' : 'confirm-email' };
    },
    async requestReset(email) {
      must(await supabase.auth.resetPasswordForEmail(String(email).trim(), { redirectTo: origin + '/login?mode=reset' }));
      // Same answer whether or not the email has an account, so the form cannot be used to find out who is registered.
      return { status: 'sent' };
    },
    async setPassword(password) {
      must(await supabase.auth.updateUser({ password }));
      return { status: 'saved' };
    },
    async updateName(name) {
      const { data, error } = await supabase.auth.updateUser({ data: { name: String(name).trim() } });
      if (error) throw error;
      return data.user;
    },
  };
}

// Deletes the signed-in user's account through the server (it holds the key that is allowed to).
export async function deleteAccount(fetchImpl, headers) {
  const r = await fetchImpl('/api/account/delete', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ confirm: 'DELETE' }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Your account could not be deleted. Try again.');
  return true;
}
