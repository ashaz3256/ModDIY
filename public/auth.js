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
    location.replace('/login?next=' + encodeURIComponent(location.pathname + location.search));
    await new Promise(() => {}); // stop the page while the browser leaves
  }
  return user;
}

export async function authHeaders() {
  if (!client) return {};
  const { data } = await client.auth.getSession();
  return data.session ? { authorization: 'Bearer ' + data.session.access_token } : {};
}

export async function signOut() {
  if (client) await client.auth.signOut();
  location.assign('/login');
}

// ---- traction log: one row per scan, marked finished when the 3D car loads ----
export async function recordScan({ scanId, carName, photoCount, status = 'uploaded' }) {
  if (!client) return;
  const { error } = await client.from('scans').upsert(
    { scan_id: scanId, car_name: carName || null, photo_count: photoCount, status },
    { onConflict: 'user_id,scan_id' },
  );
  if (error) console.warn('[auth] could not record the scan:', error.message);
}

export async function markScan(scanId, status) {
  if (!client) return;
  const patch = { status, ...(status === 'model_ready' ? { completed_at: new Date().toISOString() } : {}) };
  const { error } = await client.from('scans').update(patch).eq('scan_id', scanId);
  if (error) console.warn('[auth] could not update the scan:', error.message);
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
