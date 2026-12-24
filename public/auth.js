// Shared sign-in for ModDIY pages, backed by Supabase Auth.
// The server hands out the public project URL and anon key from /api/config (SUPABASE_URL, SUPABASE_ANON_KEY).
// If those are not set (local work without keys), pages stay open and nothing is recorded.

const REMEMBER = 'moddiy.remember';
const store = (k) => { try { return k(); } catch { return null; } };
const remembered = () => store(() => localStorage.getItem(REMEMBER)) !== '0';

// "Remember me" off keeps the session for this tab only.
const storage = {
  getItem: (k) => store(() => localStorage.getItem(k) ?? sessionStorage.getItem(k)),
  setItem: (k, v) => store(() => (remembered() ? localStorage : sessionStorage).setItem(k, v)),
  removeItem: (k) => store(() => { localStorage.removeItem(k); sessionStorage.removeItem(k); }),
};

export function setRemember(on) { store(() => localStorage.setItem(REMEMBER, on ? '1' : '0')); }

let client = null, configured = false;
try {
  const cfg = await fetch('/api/config').then((r) => (r.ok ? r.json() : {}));
  if (cfg.supabaseUrl && cfg.supabaseAnonKey) {
    const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
    client = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
      auth: { storage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
    configured = true;
  }
} catch (e) {
  console.warn('[auth] sign-in is unavailable:', e);
}

export const supabase = client;
export const isConfigured = () => configured;

export async function getUser() {
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return data.session?.user || null;
}

export function displayName(user) {
  return user?.user_metadata?.name || user?.email?.split('@')[0] || 'Driver';
}

// Send anyone who is not signed in to /login, and bring them back here afterwards.
export async function requireUser() {
  if (!configured) return null;
  const user = await getUser();
  if (!user) {
    // no login remembered in this browser: most likely a new visitor, so open on Create account
    const isNew = store(() => localStorage.getItem(REMEMBER)) === null;
    location.replace('/login?next=' + encodeURIComponent(location.pathname + location.search) + (isNew ? '&mode=signup' : ''));
    await new Promise(() => {}); // stop the page while the browser leaves
  }
  return user;
}

export async function authHeaders() {
  if (!client) return {};
  const { data } = await client.auth.getSession();
  return data.session ? { authorization: 'Bearer ' + data.session.access_token } : {};
}

// ---- refer a friend (lib/referrals.mjs, docs/REFERRALS.md) ----
// Your own invite code, made on first use and kept in this browser: share links carry it as ?ref=f-<code>.
const MY_CODE = 'moddiy:mycode', INVITE = 'moddiy:invite';
export async function inviteCode() {
  const user = await getUser();
  if (!user) return null;
  const kept = store(() => JSON.parse(localStorage.getItem(MY_CODE) || 'null'));
  if (kept && kept.user === user.id && /^[a-z0-9]{8}$/.test(kept.code)) return kept.code;
  try {
    const r = await fetch('/api/invite', { headers: await authHeaders() });
    const j = r.ok ? await r.json() : null;
    if (!j?.code) return null;
    store(() => localStorage.setItem(MY_CODE, JSON.stringify({ user: user.id, code: j.code })));
    return j.code;
  } catch { return null; }
}
// '&ref=f-<code>' for a share link, or '' when signed out or the invite tables are missing
export async function inviteRef() { const c = await inviteCode(); return c ? 'f-' + c : ''; }

// Someone who arrived on a friend's invite link (site.js keeps it) and is now signed in: credit the friend once.
// The server only credits accounts made in the last week, never your own code, and never twice.
async function claimInvite() {
  const ref = store(() => localStorage.getItem(INVITE));
  if (!ref || !client) return;
  const user = await getUser();
  if (!user) return;
  try {
    const r = await fetch('/api/invite/claim', { method: 'POST', headers: { 'content-type': 'application/json', ...(await authHeaders()) }, body: JSON.stringify({ ref }) });
    if (r.ok || r.status === 400 || r.status === 404) store(() => localStorage.removeItem(INVITE));
  } catch { /* try again on the next page */ }
}
if (client) {
  claimInvite();
  client.auth.onAuthStateChange((event) => { if (event === 'SIGNED_IN') claimInvite(); });
}

export async function signOut() {
  store(() => localStorage.removeItem(MY_CODE));
  if (client) await client.auth.signOut();
  location.assign('/login');
}

// ---- traction log: one row per scan, updated as it moves on (analysed, build saved) ----
export async function recordScan({ scanId, carName, photoCount, status = 'uploaded' }) {
  if (!client) return;
  const { error } = await client.from('scans').upsert(
    { scan_id: scanId, car_name: carName || null, photo_count: photoCount, status },
    { onConflict: 'user_id,scan_id' },
  );
  if (error) console.warn('[auth] could not record the scan:', error.message);
}

// Name (links to /profile) and a log-out button, for a page header.
export function mountAccount(el, user) {
  if (!el) return;
  if (!user) {
    const login = document.createElement('a'); login.className = 'tab'; login.textContent = 'Log in';
    login.href = '/login?next=' + encodeURIComponent(location.pathname + location.search);
    el.replaceChildren(login); el.hidden = false; return;
  }
  el.replaceChildren();
  const who = document.createElement('a');   // the name opens the profile page
  who.href = '/profile';
  who.style.textDecoration = 'none';
  who.className = 'acct-name';
  who.textContent = displayName(user);
  who.title = user.email || '';
  const out = document.createElement('button');
  out.type = 'button';
  out.className = 'tab acct-out';
  out.textContent = 'Log out';
  out.onclick = () => { out.disabled = true; signOut(); };
  el.append(who, out);
  el.hidden = false;
}
