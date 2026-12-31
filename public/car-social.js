// Shared by /feed and /c/<handle> (docs/CAR_PAGES.md): asking the server, drawing posts and comments, and adding a photo.
import { authHeaders, getUser, isConfigured } from '/auth.js';
import { blurPeople, coverPlate, dragBox, loadPhoto, toJpeg } from '/diary-photo.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const money = (p) => '£' + (p / 100).toLocaleString('en-GB', p % 100 ? { minimumFractionDigits: 2 } : {});
export const some = (n, one, many = one + 's') => n.toLocaleString('en-GB') + ' ' + (n === 1 ? one : many);
export const say = (el, text, cls = '') => { el.className = 'status' + (cls ? ' ' + cls : ''); el.textContent = text; };
export const user = isConfigured() ? await getUser().catch(() => null) : { id: 'local' };      // no accounts set up: local work and tests
export const loginLink = (signup) => '/login?next=' + encodeURIComponent(location.pathname + location.search + location.hash) + (signup ? '&mode=signup' : '');
export function ago(t) {
  const m = Math.floor((Date.now() - Date.parse(t)) / 60000);
  if (m < 1) return 'just now'; if (m < 60) return m + ' min ago'; if (m < 1440) return Math.floor(m / 60) + ' h ago'; if (m < 10080) return some(Math.floor(m / 1440), 'day') + ' ago';
  return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
export async function call(path, body, method = body ? 'POST' : 'GET') {
  let r;
  try { r = await fetch('/api/car-pages' + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(await authHeaders().catch(() => ({}))) }, body: body ? JSON.stringify(body) : undefined }); }
  catch { throw new Error('No connection. Check your signal and try again.'); }
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) { location.assign(loginLink()); throw new Error('Log in first.'); }
  if (!r.ok) throw Object.assign(new Error(j.error || 'That didn’t work. Try again.'), { status: r.status });
  return j;
}
// your cars, asked for once
let mine; export const myCars = () => (mine ||= user ? call('/mine').then((j) => j.pages).catch(() => []) : Promise.resolve([]));

export const face = (p, link = true) => { const inside = p.avatar ? `<img src="${esc(p.avatar)}" alt="" loading="lazy">` : esc([...p.name][0].toUpperCase()); return link ? `<a class="face" href="${esc(p.url)}" tabindex="-1" aria-hidden="true">${inside}</a>` : `<span class="face" aria-hidden="true">${inside}</span>`; };
export const carRow = (p) => `<li><a href="${esc(p.url)}">${face(p, false)}<span><b>${esc(p.name)}</b><small>${esc(p.car)} · ${some(p.followers, 'follower')}</small></span></a></li>`;
// a photo that is still being checked only comes with its owner's login, which an <img> cannot send
export async function privatePictures(box) {
  for (const img of box.querySelectorAll('img[data-private]')) {
    const url = img.dataset.private; delete img.dataset.private; img.removeAttribute('data-private');
    fetch(url, { headers: await authHeaders().catch(() => ({})) }).then((r) => (r.ok ? r.blob() : null)).then((b) => { if (b) img.src = URL.createObjectURL(b); }).catch(() => {});
  }
}
export const picture = (url, waiting, rest) => `<img ${waiting ? 'data-private' : 'src'}="${esc(url)}" ${rest}>`;

export async function share(title, url, button) {
  window.modTrack?.('build_shared');
  if (navigator.share) { try { await navigator.share({ title, url }); } catch { /* closed */ } return; }
  const was = button.textContent;
  try { await navigator.clipboard.writeText(url); button.textContent = 'Link copied'; } catch { button.textContent = url; }
  setTimeout(() => { button.textContent = was; }, 2500);
}
// the first tap asks, the second does it
export function sure(b, text) { if (b.dataset.sure) return true; b.dataset.sure = '1'; b.textContent = text; return false; }

// ---------- reporting ----------
const REASONS = ['It’s rude or bullying', 'It shows a person, a number plate or an address', 'It’s spam or a scam', 'It’s illegal or dangerous', 'Something else'];
export function reportBox(kind, id) {
  const f = document.createElement('form'); f.className = 'report';
  f.innerHTML = `<select aria-label="What’s wrong with it?">${REASONS.map((r) => `<option>${esc(r)}</option>`).join('')}</select><button class="btn ghost" type="submit">Send report</button>`;
  f.onsubmit = async (e) => {
    e.preventDefault(); const b = f.querySelector('button'); b.disabled = true;
    try { await call('/report', { kind, id, reason: f.querySelector('select').value }); f.innerHTML = '<p class="status ok" role="status" style="margin:0">Thanks. We’ll look at it.</p>'; }
    catch (x) { f.innerHTML = `<p class="status err" role="alert" style="margin:0">${esc(x.message)}</p>`; }
  };
  return f;
}

// ---------- posts ----------
const comments = (n) => (n ? some(n, 'comment') : 'Comment');
export function postHtml(p) {
  return `<li class="post" id="p-${esc(p.id)}" data-id="${esc(p.id)}" data-url="${esc(p.page.url)}">
  <header>${face(p.page)}<div class="who"><a href="${esc(p.page.url)}">${esc(p.page.name)}</a><small>${esc(p.page.car)} · ${esc(ago(p.createdAt))}</small></div>
  <button type="button" class="quiet" data-do="${p.mine ? 'drop' : 'report'}">${p.mine ? 'Delete' : 'Report'}</button></header>
  ${p.text ? `<p class="text">${esc(p.text)}</p>` : ''}
  ${p.mod ? `<p class="mod"><span>${esc(p.mod.title)}</span>${p.mod.costPence != null ? `<span>${esc(money(p.mod.costPence))}</span>` : ''}</p>` : ''}
  ${p.photo ? picture(p.photo, p.photoWaiting, `class="pic" alt="Photo of ${esc(p.page.name)}, a ${esc(p.page.car)}" loading="lazy"`) : ''}
  ${p.photoWaiting ? '<p class="waits">Only you can see this photo until we’ve checked it.</p>' : ''}
  <div class="do"><button type="button" class="quiet" data-do="like" aria-pressed="${p.liked}" aria-label="Like">♥ <span>${p.likes}</span></button><button type="button" class="quiet" data-do="talk" aria-expanded="false">${comments(p.comments)}</button><button type="button" class="quiet" data-do="share">Share</button></div>
  <div class="talk" hidden></div></li>`;
}
async function talk(li, box) {
  const id = li.dataset.id, count = li.querySelector('[data-do=talk]');
  box.innerHTML = '<p class="status">Loading comments…</p>';
  const [{ comments: list }, cars] = await Promise.all([call('/posts/' + id + '/comments'), myCars()]), as = cars.filter((c) => c.status === 'public');
  const one = (c) => `<li data-id="${esc(c.id)}">${face(c.page)}<div><p><a href="${esc(c.page.url)}">${esc(c.page.name)}</a> ${esc(c.text)}</p><small>${esc(ago(c.createdAt))}</small></div><button type="button" class="quiet" data-do="${c.canDelete ? 'unsay' : 'reportC'}">${c.canDelete ? 'Delete' : 'Report'}</button></li>`;
  box.innerHTML = `<ul>${list.map(one).join('')}</ul>` + (as.length
    ? `<form>${as.length > 1 ? `<select aria-label="Comment as">${as.map((c) => `<option value="${esc(c.handle)}">As ${esc(c.name)}</option>`).join('')}</select>` : ''}<textarea maxlength="500" rows="1" required aria-label="Your comment" placeholder="Comment as ${as.length > 1 ? 'your car' : esc(as[0].name)}"></textarea><button class="btn" type="submit">Comment</button><p class="status" role="status" style="margin:0"></p></form>`
    : `<p class="help" style="margin:0">Comments are signed by your car. <a href="${user ? '/feed#start' : esc(loginLink(true))}">${user ? 'Make its page' : 'Create a free account'}</a> to join in.</p>`);
  const f = box.querySelector('form'), ul = box.querySelector('ul'); if (!f) return;
  f.onsubmit = async (e) => {
    e.preventDefault(); const s = f.querySelector('.status'), b = f.querySelector('.btn'), t = f.querySelector('textarea'); b.disabled = true; say(s, '');
    try { const { comment } = await call('/posts/' + id + '/comments', { as: f.querySelector('select')?.value || as[0].handle, text: t.value }); ul.insertAdjacentHTML('beforeend', one(comment)); t.value = ''; count.textContent = comments(ul.children.length); }
    catch (x) { say(s, x.message, 'err'); }
    b.disabled = false;
  };
}
// every button on every post in this list
export function livePosts(list, onDrop = () => {}) {
  list.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-do]'), li = e.target.closest('.post'); if (!b || !li || b.dataset.busy) return;
    const id = li.dataset.id, what = b.dataset.do, box = li.querySelector('.talk'); b.dataset.busy = '1'; li.querySelector(':scope > .err')?.remove();
    try {
      if (what === 'like') { if (!user) return location.assign(loginLink()); const j = await call('/posts/' + id + '/like', { like: b.getAttribute('aria-pressed') !== 'true' }); b.setAttribute('aria-pressed', String(j.liked)); b.querySelector('span').textContent = j.likes; }
      if (what === 'share') await share(li.querySelector('.who a').textContent + ' on ModDIY', location.origin + li.dataset.url + '#p-' + id, b);
      if (what === 'talk') { box.hidden = !box.hidden; b.setAttribute('aria-expanded', String(!box.hidden)); if (!box.hidden) await talk(li, box); }
      if (what === 'drop' && sure(b, 'Tap again to delete')) { await call('/posts/' + id, null, 'DELETE'); li.remove(); onDrop(); }
      if (what === 'report') { if (!user) return location.assign(loginLink()); b.hidden = true; li.querySelector('header').after(reportBox('post', id)); }
      const c = b.closest('.talk li');
      if (what === 'reportC') { if (!user) return location.assign(loginLink()); b.hidden = true; c.after(reportBox('comment', c.dataset.id)); }
      if (what === 'unsay' && sure(b, 'Tap again')) { await call('/comments/' + c.dataset.id, null, 'DELETE'); const ul = c.parentNode; c.remove(); li.querySelector('[data-do=talk]').textContent = comments(ul.querySelectorAll('li').length); }
    } catch (x) { li.insertAdjacentHTML('beforeend', `<p class="status err" role="alert" style="margin:0;padding:0 16px 14px">${esc(x.message)}</p>`); }
    finally { delete b.dataset.busy; }
  });
}

// ---------- adding a photo: shrunk, people blurred, plate covered, all before it leaves the device ----------
let made = 0;
export function photoPicker(host, { label = 'Add a photo', onOpen = () => {} } = {}) {
  const n = ++made, p = { canvas: null, undo: [], ready: null };
  host.classList.add('shot');
  host.innerHTML = `<label class="mono" for="shot${n}">${esc(label)}</label><input id="shot${n}" type="file" accept="image/*">
  <div hidden><p class="check-note"><b>Cover your number plate.</b> Drag a box over it. Then check the photo for faces, and cover those the same way.</p>
  <canvas aria-label="Your photo. Drag over a number plate to cover it."></canvas>
  <div class="chips"><button type="button" class="chip">Undo last box</button><button type="button" class="chip">Take the photo out</button></div>
  <p class="help"></p><label class="check"><input type="checkbox"> <span>There is no readable number plate in this photo.</span></label></div>
  <p class="status" role="status" aria-live="polite" style="margin:0"></p>`;
  const [file, none] = host.querySelectorAll('input'), box = host.querySelector('div'), view = host.querySelector('canvas'), g = view.getContext('2d'), [undo, out] = host.querySelectorAll('.chip'), people = host.querySelector('.help'), s = host.querySelector('.status');
  const show = () => g.drawImage(p.canvas, 0, 0), pixels = () => p.canvas.getContext('2d').getImageData(0, 0, view.width, view.height), put = (im) => p.canvas.getContext('2d').putImageData(im, 0, 0);
  const clear = () => { p.canvas = null; p.undo = []; box.hidden = true; file.value = ''; none.checked = false; say(s, ''); };
  file.onchange = async () => {
    const f = file.files[0]; if (!f) return clear();
    say(s, 'Getting your photo ready…');
    try {
      const canvas = p.canvas = await loadPhoto(f); p.undo = []; none.checked = false; view.width = canvas.width; view.height = canvas.height; show(); box.hidden = false; onOpen();
      people.textContent = 'Looking for people to blur…'; say(s, '');
      const found = await (p.ready = blurPeople(canvas)); if (canvas !== p.canvas) return; show();
      if (found) { const now = pixels(); p.undo = p.undo.map(() => now); }      // Undo must never bring back the picture from before the blur
      people.textContent = found === null ? 'We couldn’t check for people. Cover any faces yourself.' : found ? 'We blurred ' + some(found, 'person', 'people') + '.' : '';
    } catch (x) { clear(); say(s, x.message, 'err'); }
  };
  const at = (e) => { const r = view.getBoundingClientRect(); return { x: (e.clientX - r.left) * view.width / r.width, y: (e.clientY - r.top) * view.height / r.height }; };
  let from = null;
  view.onpointerdown = (e) => { if (p.canvas) { from = at(e); view.setPointerCapture(e.pointerId); } };
  view.onpointermove = (e) => { if (!from) return; const to = at(e); show(); g.strokeStyle = '#ffd21f'; g.lineWidth = Math.max(3, view.width / 250); g.strokeRect(from.x, from.y, to.x - from.x, to.y - from.y); };
  view.onpointerup = (e) => { if (!from) return; const b = dragBox(from, at(e), view.width, view.height); from = null; if (b) { p.undo.push(pixels()); const im = pixels(); coverPlate(im, b); put(im); } show(); };
  view.onpointercancel = () => { from = null; show(); };
  undo.onclick = () => { const was = p.undo.pop(); if (was) { put(was); show(); } };
  out.onclick = clear;
  return {
    clear, any: () => Boolean(p.canvas),
    // { photo, photoChecked } to send, or {} when there is no photo
    async value() {
      if (!p.canvas) return {};
      if (!p.undo.length && !none.checked) throw new Error('Drag a box over the number plate, or tick that there isn’t one.');
      await p.ready; if (!p.canvas) throw new Error('Add your photo again.');      // never send it before people are blurred
      return { photo: toJpeg(p.canvas), photoChecked: true };
    },
  };
}
