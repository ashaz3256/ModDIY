// Before / after: the same car from the same angle, stock on the left and modded on the right, with a handle to drag
// between them. Opened from a shared build (/b) and from "Share your build" in the studio. Made to be screen-recorded
// for TikTok: it sweeps across once by itself when it opens, and "Play" does it again.
//
// The pictures come from the studio (public/studio.html): shots(view) returns { stock, modded } as image URLs, both
// taken with one camera so the car lines up exactly.

export const SWEEP_SECONDS = 2.6;
export const VIEWS = [['front34', 'Front'], ['side', 'Side'], ['rear34', 'Rear']];

// x: how much of the picture, from the left, shows the stock car (0 to 100)
export const clampPct = x => Math.max(0, Math.min(100, Number.isFinite(+x) ? +x : 50));

// Where the handle is t seconds into the sweep: from all-stock, wipe right to left to all-modded, rest, then settle
// in the middle so both halves show. Returns null once the sweep is over.
export function sweepAt(t) {
  if (!(t >= 0)) return 100;
  const ease = u => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2);
  if (t < 1.3) return 100 - 100 * ease(t / 1.3);
  if (t < 1.7) return 0;
  if (t < SWEEP_SECONDS) return 50 * ease((t - 1.7) / (SWEEP_SECONDS - 1.7));
  return null;
}

// Keyboard on the handle (a slider): arrows move 5, with Shift 20; Home is all modded, End all stock. null: not ours
export function keyStep(key, x, big = false) {
  const step = big ? 20 : 5;
  if (key === 'ArrowLeft' || key === 'ArrowDown') return clampPct(x - step);
  if (key === 'ArrowRight' || key === 'ArrowUp') return clampPct(x + step);
  if (key === 'Home') return 0;
  if (key === 'End') return 100;
  if (key === 'PageDown') return clampPct(x - 20);
  if (key === 'PageUp') return clampPct(x + 20);
  return null;
}

// The picture size to ask for: tall on a phone held upright (fills more of a TikTok frame), wide otherwise
export function shotSize(width, height) {
  return width < height ? { width: 960, height: 1080 } : { width: 1280, height: 800 };
}

const CSS = `
.ba { position:fixed; inset:0; z-index:60; background:rgba(8,9,11,.96); display:flex; flex-direction:column; align-items:center; justify-content:center; gap:12px; padding:14px; box-sizing:border-box; color:var(--ink,#f2f3f5); font-family:Inter,system-ui,sans-serif; }
.ba[hidden], .ba [hidden] { display:none !important; }
.ba .ba-frame { position:relative; width:min(100%, calc((100dvh - 170px) * var(--ratio))); aspect-ratio:var(--ratio); border-radius:6px; overflow:hidden; background:#e9ebee; touch-action:none; user-select:none; -webkit-user-select:none; cursor:ew-resize; }
.ba .ba-frame img { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; pointer-events:none; -webkit-user-drag:none; }
.ba .ba-frame .ba-before { clip-path:inset(0 calc(100% - var(--x) * 1%) 0 0); }
.ba .ba-line { position:absolute; top:0; bottom:0; left:calc(var(--x) * 1%); width:3px; margin-left:-1.5px; background:var(--accent,#ffcf33); box-shadow:0 0 0 1px rgba(0,0,0,.25); pointer-events:none; }
.ba .ba-knob { position:absolute; top:50%; left:calc(var(--x) * 1%); width:46px; height:46px; margin:-23px 0 0 -23px; border-radius:50%; background:var(--accent,#ffcf33); color:#08090b; display:grid; place-items:center; font:700 18px/1 Inter,system-ui,sans-serif; box-shadow:0 2px 10px rgba(0,0,0,.35); outline:none; }
.ba .ba-knob:focus-visible { box-shadow:0 0 0 3px #08090b, 0 0 0 6px var(--accent,#ffcf33); }
.ba .ba-tag { position:absolute; top:12px; padding:5px 9px; border-radius:3px; background:rgba(8,9,11,.78); color:#f2f3f5; font:700 15px/1 "Barlow Condensed",Inter,sans-serif; letter-spacing:.08em; text-transform:uppercase; pointer-events:none; transition:opacity .2s; }
.ba .ba-tag.ba-l { left:12px; } .ba .ba-tag.ba-r { right:12px; color:var(--accent,#ffcf33); }
.ba .ba-cap { position:absolute; left:0; right:0; bottom:0; padding:22px 14px 12px; background:linear-gradient(transparent, rgba(8,9,11,.82)); color:#f2f3f5; pointer-events:none; }
.ba .ba-cap b { display:block; font:700 22px/1.05 "Barlow Condensed",Inter,sans-serif; text-transform:uppercase; letter-spacing:.02em; }
.ba .ba-cap span { font-size:13px; opacity:.85; }
.ba .ba-wait { position:absolute; inset:0; display:grid; place-items:center; background:#16181c; color:#8b919c; font-size:14px; text-align:center; padding:20px; }
.ba .ba-bar { display:flex; gap:8px; flex-wrap:wrap; justify-content:center; }
.ba .ba-bar button { font:600 14px/1 Inter,system-ui,sans-serif; padding:10px 14px; border-radius:4px; border:1px solid var(--line2,#33373f); background:rgba(13,15,19,.86); color:inherit; cursor:pointer; }
.ba .ba-bar button[aria-pressed="true"] { border-color:var(--accent,#ffcf33); color:var(--accent,#ffcf33); }
.ba .ba-bar button.ba-go { background:var(--accent,#ffcf33); border-color:var(--accent,#ffcf33); color:#08090b; }
.ba .ba-bar button:disabled { opacity:.5; cursor:default; }
.ba .ba-tip { margin:0; font-size:12.5px; color:var(--muted,#8b919c); text-align:center; }
`;

// shots(view) -> Promise<{ stock, modded }>: image URLs, same camera
// title: the car's name. caption: one line under it (mods, price). calm: no automatic sweep (reduced motion)
// Returns { close }. onClose runs after it is closed, so the page can put focus back.
export function openBeforeAfter({ shots, title = 'My build', caption = '', calm = false, onClose = () => {}, doc = document }) {
  if (!doc.getElementById('ba-css')) { const s = doc.createElement('style'); s.id = 'ba-css'; s.textContent = CSS; doc.head.append(s); }
  const box = doc.createElement('div');
  box.className = 'ba'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Before and after');
  box.innerHTML = `
    <div class="ba-frame" style="--x:50;--ratio:1.6">
      <img class="ba-after" alt=""><img class="ba-before" alt="">
      <span class="ba-tag ba-l">Stock</span><span class="ba-tag ba-r">Modded</span>
      <div class="ba-cap"><b></b><span></span></div>
      <div class="ba-line"></div>
      <div class="ba-knob" role="slider" tabindex="0" aria-label="Drag between stock and modded" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50" aria-valuetext="Half stock, half modded">⇆</div>
      <div class="ba-wait" aria-live="polite">Taking the before and after…</div>
    </div>
    <div class="ba-bar" role="group" aria-label="Angle">${VIEWS.map(([id, label]) => `<button type="button" data-view="${id}" aria-pressed="false">${label}</button>`).join('')}</div>
    <div class="ba-bar"><button type="button" class="ba-go" data-act="play">Play</button><button type="button" data-act="close">Close</button></div>
    <p class="ba-tip">Drag the handle. Tip: screen-record this and press Play for your TikTok.</p>`;
  doc.body.append(box);
  const q = s => box.querySelector(s);
  const frame = q('.ba-frame'), knob = q('.ba-knob'), wait = q('.ba-wait');
  q('.ba-cap b').textContent = title; q('.ba-cap span').textContent = caption;

  let x = 50, anim = 0, busy = false, view = 'front34', closed = false;
  function setX(v) {
    x = clampPct(v); frame.style.setProperty('--x', x.toFixed(2));
    knob.setAttribute('aria-valuenow', String(Math.round(x)));
    knob.setAttribute('aria-valuetext', x >= 99 ? 'All stock' : x <= 1 ? 'All modded' : Math.round(x) + '% stock');
    q('.ba-tag.ba-l').style.opacity = x < 8 ? 0 : 1; q('.ba-tag.ba-r').style.opacity = x > 92 ? 0 : 1;
  }
  function stopSweep() { cancelAnimationFrame(anim); anim = 0; }
  function sweep() {
    stopSweep();
    const t0 = performance.now();
    const step = now => { const at = sweepAt((now - t0) / 1000); if (at === null) { setX(50); anim = 0; return; } setX(at); anim = requestAnimationFrame(step); };
    anim = requestAnimationFrame(step);
  }
  async function show(next) {
    if (busy || closed) return;
    busy = true; view = next; stopSweep();
    box.querySelectorAll('[data-view]').forEach(b => { b.setAttribute('aria-pressed', String(b.dataset.view === view)); b.disabled = true; });
    q('[data-act="play"]').disabled = true;
    wait.textContent = 'Taking the before and after…'; wait.hidden = false;
    try {
      const { stock, modded } = await shots(view);
      if (closed) return;
      await Promise.all([[q('.ba-before'), stock], [q('.ba-after'), modded]].map(([img, src]) => new Promise(ok => { img.onload = img.onerror = ok; img.src = src; })));
      const w = q('.ba-after').naturalWidth, h = q('.ba-after').naturalHeight;
      if (w && h) frame.style.setProperty('--ratio', (w / h).toFixed(4));
      wait.hidden = true;
      if (calm) setX(50); else { setX(100); sweep(); }
    } catch {
      wait.textContent = 'Could not take the pictures on this device.';
    } finally {
      busy = false;
      box.querySelectorAll('[data-view]').forEach(b => { b.disabled = false; });
      q('[data-act="play"]').disabled = false;
    }
  }

  // dragging: anywhere on the picture, mouse or finger
  const fromEvent = e => { const r = frame.getBoundingClientRect(); return ((e.clientX - r.left) / r.width) * 100; };
  let dragging = false;
  frame.addEventListener('pointerdown', e => { if (!wait.hidden) return; dragging = true; stopSweep(); frame.setPointerCapture?.(e.pointerId); setX(fromEvent(e)); e.preventDefault(); });
  frame.addEventListener('pointermove', e => { if (dragging) setX(fromEvent(e)); });
  const end = () => { dragging = false; };
  frame.addEventListener('pointerup', end); frame.addEventListener('pointercancel', end);
  knob.addEventListener('keydown', e => { const v = keyStep(e.key, x, e.shiftKey); if (v === null) return; e.preventDefault(); stopSweep(); setX(v); });

  box.addEventListener('click', e => {
    const v = e.target.closest('[data-view]'); if (v) return show(v.dataset.view);
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'play') { setX(100); sweep(); }
    if (act === 'close') close();
  });
  const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
  doc.addEventListener('keydown', onKey);

  function close() {
    if (closed) return;
    closed = true; stopSweep(); doc.removeEventListener('keydown', onKey); box.remove(); onClose();
  }
  setX(50);
  show(view).then(() => knob.focus?.({ preventScroll: true }));
  return { close, element: box };
}
