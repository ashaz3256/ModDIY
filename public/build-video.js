// "Make a TikTok video": a vertical 9:16 clip of the build, recorded in the browser from the live 3D view. Nothing is
// uploaded: the 3D canvas is copied into a 720 x 1280 picture every frame, words are drawn on top, and MediaRecorder
// turns that into an MP4 (Safari, new Chrome) or a WebM (older Chrome, Firefox).
//
// The clip, about 11 seconds:
//   0 - 3.5 s   the car as it came ("STOCK"), turning
//   3.5 s       a flash, and the mods go on with the engine's own wipe ("MODDED")
//   3.5 - 9 s   still turning; the mods appear one by one and the price counts up ("£340 to get this look")
//   9 - 11 s    end card: the price, "Build yours free" and the site's address
//
// The timeline (videoScene) and the file type choice (pickVideoType) are plain functions so the tests can check them
// without a browser.

export const VIDEO = { W: 720, H: 1280, FPS: 30, SECONDS: 11, MODDED_AT: 3.5, END_AT: 9, BITRATE: 5_000_000 };

// The best file type this browser can record. MP4 first: TikTok, Instagram and every phone gallery take it.
const TYPES = ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
export function pickVideoType(isTypeSupported) {
  if (typeof isTypeSupported !== 'function') return null;
  for (const t of TYPES) { try { if (isTypeSupported(t)) return t; } catch { /* some browsers throw on codec strings */ } }
  return null;
}
export const videoExt = (type) => (/mp4/.test(type || '') ? 'mp4' : 'webm');

// Can this browser make the video at all? (MediaRecorder, a canvas stream and a type it can write)
export function canMakeVideo(win = globalThis) {
  const MR = win.MediaRecorder, C = win.HTMLCanvasElement;
  return !!(MR && C && C.prototype.captureStream && pickVideoType(MR.isTypeSupported?.bind(MR)));
}

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };

// What the frame at time t (seconds) shows. mods: how many mod chips there are.
export function videoScene(t, mods = 0, V = VIDEO) {
  const modded = t >= V.MODDED_AT;
  const since = t - V.MODDED_AT;
  return {
    modded,
    // a full turn and a bit over the stock and modded parts, then a slow drift under the end card
    turn: t < V.END_AT ? (t / V.END_AT) * Math.PI * 2.2 : Math.PI * 2.2 + (t - V.END_AT) * 0.25,
    fadeIn: ease(t / 0.4),
    flash: modded && since < 0.35 ? 1 - since / 0.35 : 0,
    label: modded ? 'MODDED' : 'STOCK',
    // each chip slides in 0.25 s after the last, from half a second after the mods go on
    chips: Array.from({ length: mods }, (_, i) => ease((since - 0.5 - i * 0.25) / 0.3)),
    // the price counts up from nothing over 0.9 s, starting 1.5 s after the mods go on
    price: ease((since - 1.5) / 0.9),
    priceShown: since >= 1.5,
    end: ease((t - V.END_AT) / 0.45),
    done: t >= V.SECONDS,
  };
}

// "£1,234" from pence, rounded up to the pound, like the rest of the site
export const poundsUp = (pence) => '£' + Math.ceil(Math.max(0, pence) / 100).toLocaleString('en-GB');

// ---------- browser only from here ----------

// Where the car is on the 3D canvas: a window round the middle, 5:4 so the car turning end-on still fits. The same
// idea as capture.js, a little taller.
function carWindow(src, camera) {
  const lens = Math.tan((camera.fov * Math.PI) / 360) * camera.aspect, tall = camera.aspect < 1;
  let cw = src.width * Math.min(1, 0.36 / lens), ch = cw / 1.25;
  if (ch > src.height * 0.8) { ch = src.height * 0.8; cw = ch * 1.25; }
  if (cw > src.width) { cw = src.width; ch = cw / 1.25; }
  const cx = (src.width - cw) / 2, cy = Math.max(0, Math.min(src.height - ch, src.height * (tall ? 0.40 : 0.46) - ch / 2));
  return [cx, cy, cw, ch];
}

// Records the clip. Returns { blob, type, ext }.
//   engine:   the studio's engine (public/engine/engine.js): stage, moves, lookFrom
//   stock():  take the mods off (called at the start); modded(): put them back (called at MODDED_AT)
//   car:      the car's name; mods: chip words; costPence: the build total or null; site: 'moddiy.vercel.app'
//   preview:  optional canvas to show the frames on while recording; onTime(seconds): progress
export async function recordBuildVideo({ engine, stock, modded, car, mods = [], costPence = null, site = '', preview = null, onTime = () => {} }) {
  const V = VIDEO, type = pickVideoType(MediaRecorder.isTypeSupported.bind(MediaRecorder));
  if (!type) throw new Error('This browser cannot record video.');
  await document.fonts?.ready;
  const { stage, moves } = engine, { renderer, camera, controls } = stage, src = renderer.domElement;

  // out of the driver's seat, to a three-quarter view, before the first frame
  if (moves.seated && engine.view('front34')) await new Promise((r) => setTimeout(r, 1300));
  const off = camera.position.clone().sub(controls.target);
  const radius = Math.max(5.6, Math.min(9.5, off.length()));
  const theta0 = (Math.atan2(off.x, off.z) * 180) / Math.PI;
  const wasEnabled = controls.enabled; controls.enabled = false;

  const c = document.createElement('canvas'); c.width = V.W; c.height = V.H;
  const g = c.getContext('2d');
  const pg = preview?.getContext('2d');
  const stream = c.captureStream(V.FPS);
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: V.BITRATE });
  const parts = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) parts.push(e.data); };
  const stopped = new Promise((ok, no) => { rec.onstop = ok; rec.onerror = (e) => no(e.error || new Error('Recording failed')); });

  stock();
  let isModded = false;
  const chipWords = mods.slice(0, 5);
  try {
    // let the stock car settle for a few frames before recording starts
    for (let i = 0; i < 6; i++) { engine.lookFrom(theta0, 70, radius); await frame(); }
    rec.start(250);
    const t0 = performance.now();
    for (;;) {
      const t = (performance.now() - t0) / 1000;
      const s = videoScene(t, chipWords.length);
      if (s.modded && !isModded) { isModded = true; modded(); }
      engine.lookFrom(theta0 + (s.turn * 180) / Math.PI, 70, radius);
      // the page's own loop draws this camera on the next frame; wait for it, then copy it
      await frame();
      drawFrame(g, src, camera, s, { car, chips: chipWords, costPence, site, t });
      if (pg) pg.drawImage(c, 0, 0, preview.width, preview.height);
      onTime(Math.min(t, V.SECONDS));
      if (s.done) break;
    }
    rec.stop();
    await stopped;
  } finally {
    if (rec.state !== 'inactive') try { rec.stop(); } catch { /* already stopped */ }
    stream.getTracks().forEach((tr) => tr.stop());
    if (!isModded) modded();
    controls.enabled = wasEnabled;
  }
  const blob = new Blob(parts, { type: type.split(';')[0] });
  if (!blob.size) throw new Error('The video came out empty.');
  return { blob, type: blob.type, ext: videoExt(type) };
}

const frame = () => new Promise((r) => requestAnimationFrame(() => r()));

const INK = '#f2f3f5', MUTED = '#8b919c', ACCENT = '#ffcf33', BG = '#08090b', LINE = '#33373f';
const DISPLAY = '"Barlow Condensed", Inter, sans-serif', MONO = '"JetBrains Mono", ui-monospace, monospace', BODY = 'Inter, system-ui, sans-serif';

function drawFrame(g, src, camera, s, { car, chips, costPence, site }) {
  const W = VIDEO.W, H = VIDEO.H;
  g.globalAlpha = 1; g.fillStyle = BG; g.fillRect(0, 0, W, H);

  // the car: a 720 x 576 band in the middle. TikTok covers the top ~130 px with its tabs and the bottom with its caption,
  // so the name and price sit between them; only a third row of mod chips can reach the caption.
  const bandY = 340, bandH = 576;
  const [cx, cy, cw, ch] = carWindow(src, camera);
  g.drawImage(src, cx, cy, cw, ch, 0, bandY, W, bandH);
  for (const [y0, y1, from, to] of [[bandY, bandY + 110, 1, 0], [bandY + bandH - 130, bandY + bandH, 0, 1]]) {
    const f = g.createLinearGradient(0, y0, 0, y1);
    f.addColorStop(0, `rgba(8,9,11,${from})`); f.addColorStop(1, `rgba(8,9,11,${to})`);
    g.fillStyle = f; g.fillRect(0, y0, W, y1 - y0);
  }

  // header: wordmark and address
  g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  g.font = `800 52px ${DISPLAY}`; g.fillStyle = INK; g.fillText('MOD', 48, 190);
  const w = g.measureText('MOD').width; g.fillStyle = ACCENT; g.fillText('DIY', 48 + w, 190);
  if (site) { g.font = `500 22px ${MONO}`; g.fillStyle = MUTED; g.textAlign = 'right'; g.fillText(site, W - 48, 186); g.textAlign = 'left'; }

  // the car's name and STOCK / MODDED
  g.font = `800 64px ${DISPLAY}`; g.fillStyle = INK;
  fitText(g, String(car || 'My build').toUpperCase(), 48, 262, W - 96);
  g.font = `800 34px ${DISPLAY}`;
  const lw = g.measureText(s.label).width + 36;
  if (s.modded) { g.fillStyle = ACCENT; roundRect(g, 48, 284, lw, 50, 6); g.fill(); g.fillStyle = BG; }
  else { g.strokeStyle = MUTED; g.lineWidth = 2; roundRect(g, 48, 284, lw, 50, 6); g.stroke(); g.fillStyle = MUTED; }
  g.fillText(s.label, 66, 322);

  // the price, counting up
  let y = bandY + bandH + 20;
  if (s.modded && s.priceShown && costPence) {
    g.globalAlpha = Math.min(1, s.price * 3);
    g.font = `800 92px ${DISPLAY}`; g.fillStyle = ACCENT;
    const p = poundsUp(costPence * s.price);
    g.fillText(p, 48, y + 40);
    const pw = g.measureText(p).width;
    g.font = `800 40px ${DISPLAY}`; g.fillStyle = INK; g.fillText('TO GET THIS LOOK', 48 + pw + 18, y + 38);
    g.globalAlpha = 1;
  }
  y += 72;

  // the mods, sliding in one by one
  if (s.modded) {
    g.font = `600 26px ${BODY}`;
    let x = 48;
    chips.forEach((m, i) => {
      const a = s.chips[i] || 0; if (!a) return;
      const tw = Math.min(W - 96, g.measureText(m).width + 30);
      if (x + tw > W - 48) { x = 48; y += 54; }
      if (y > H - 150) return;
      g.globalAlpha = a; const dx = (1 - a) * 30;
      g.strokeStyle = LINE; g.lineWidth = 2; roundRect(g, x + dx, y, tw, 42, 6); g.stroke();
      g.fillStyle = INK; fitText(g, m, x + dx + 15, y + 30, tw - 30);
      x += tw + 10; g.globalAlpha = 1;
    });
  }

  // the moment the mods go on
  if (s.flash) { g.globalAlpha = s.flash * 0.85; g.fillStyle = '#fff'; g.fillRect(0, bandY, W, bandH); g.globalAlpha = 1; }

  // end card
  if (s.end > 0) {
    g.globalAlpha = s.end * 0.88; g.fillStyle = BG; g.fillRect(0, 0, W, H); g.globalAlpha = s.end;
    g.textAlign = 'center';
    let ey = 520;
    if (costPence) {
      g.font = `800 150px ${DISPLAY}`; g.fillStyle = ACCENT; g.fillText(poundsUp(costPence), W / 2, ey);
      g.font = `800 52px ${DISPLAY}`; g.fillStyle = INK; g.fillText('TO GET THIS LOOK', W / 2, ey + 66); ey += 190;
    } else {
      g.font = `800 96px ${DISPLAY}`; g.fillStyle = INK; g.fillText('MY BUILD', W / 2, ey); ey += 110;
    }
    g.font = `600 34px ${BODY}`; g.fillStyle = INK; g.fillText('Build yours free', W / 2, ey + 30);
    g.font = `800 64px ${DISPLAY}`; g.fillStyle = INK;
    const mw = g.measureText('MOD').width, dw = g.measureText('DIY').width, x0 = W / 2 - (mw + dw) / 2;
    g.textAlign = 'left'; g.fillText('MOD', x0, ey + 120); g.fillStyle = ACCENT; g.fillText('DIY', x0 + mw, ey + 120);
    if (site) { g.textAlign = 'center'; g.font = `500 28px ${MONO}`; g.fillStyle = MUTED; g.fillText(site, W / 2, ey + 168); }
    g.textAlign = 'left'; g.globalAlpha = 1;
  }

  // fade in from black
  if (s.fadeIn < 1) { g.globalAlpha = 1 - s.fadeIn; g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
}

// one line, shrunk to fit
function fitText(g, text, x, y, max) {
  const was = g.font, m = /(\d+)px/.exec(was);
  let size = m ? +m[1] : 30;
  while (g.measureText(text).width > max && size > 14) { size -= 2; g.font = was.replace(/\d+px/, size + 'px'); }
  g.fillText(text, x, y); g.font = was;
}
function roundRect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
