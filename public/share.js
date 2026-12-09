// "Share your build": a link (/b, the studio page served by server.mjs with its own preview text) that opens the same build in the studio (no account needed to look), and a picture for
// Instagram and TikTok. The link carries the whole build in its query string, so nothing is stored on our side.
//   /b?shared=1&car=Ford+Fiesta&generic=hatchback&paint=b4b8bd&mods=wheels_bronze,lowered&custom=wrap:c8141b&cost=64000
// car: what the owner typed (no number plate, ever). generic: the stand-in shape, or demo=<n> for one of our 3D cars.
// mods: studio option keys. custom: colours mixed by hand, per category. cost: the cheapest total the finder found, in pence.

const HEX = /^[0-9a-f]{6}$/i;
const SHAPES = ['hatchback', 'saloon', 'estate', 'coupe', 'suv'];
const MAX_COST = 10000000;      // £100,000: anything more is not a real parts total

const cleanCar = (s) => String(s || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);

// build: { car, shape, demo, paint, picks: { cat: key | 'custom' }, custom: { cat: '#rrggbb' }, costPence }
export function shareParams(build) {
  const q = new URLSearchParams({ shared: '1' });
  const car = cleanCar(build.car);
  if (car) q.set('car', car);
  if (SHAPES.includes(build.shape)) q.set('generic', build.shape);
  else if (Number.isInteger(build.demo) && build.demo >= 0 && build.demo < 20) q.set('demo', String(build.demo));
  const paint = String(build.paint || '').replace('#', '');
  if (HEX.test(paint)) q.set('paint', paint.toLowerCase());
  const mods = [], custom = [];
  for (const [cat, key] of Object.entries(build.picks || {})) {
    if (!key) continue;
    if (key === 'custom') { const hex = String(build.custom?.[cat] || '').replace('#', ''); if (HEX.test(hex)) custom.push(cat + ':' + hex.toLowerCase()); }
    else mods.push(key);
  }
  if (mods.length) q.set('mods', mods.join(','));
  if (custom.length) q.set('custom', custom.join(','));
  if (Number.isSafeInteger(build.costPence) && build.costPence > 0 && build.costPence <= MAX_COST) q.set('cost', String(build.costPence));
  return q;
}

export function shareUrl(origin, build) {
  return origin.replace(/\/$/, '') + '/b?' + shareParams(build).toString();
}

// Reads a shared link back. cats: the studio menu ([{ id, any, opts: [[key, ...]] }]); anything not on it is dropped,
// so a hand-edited link can only ever pick real options.
export function readShare(params, cats) {
  if (params.get('shared') !== '1') return null;
  const byKey = new Map();
  for (const c of cats || []) for (const o of c.opts || []) byKey.set(o[0], c.id);
  const picks = {}, custom = {};
  for (const key of String(params.get('mods') || '').split(',').slice(0, 40)) if (byKey.has(key)) picks[byKey.get(key)] = key;
  for (const pair of String(params.get('custom') || '').split(',').slice(0, 20)) {
    const [cat, hex] = pair.split(':');
    const c = (cats || []).find((x) => x.id === cat);
    if (c && c.any && HEX.test(hex || '')) { picks[cat] = 'custom'; custom[cat] = '#' + hex.toLowerCase(); }
  }
  const cost = Number(params.get('cost'));
  const shape = params.get('generic');
  const demo = Number(params.get('demo'));
  const paint = String(params.get('paint') || '');
  return {
    car: cleanCar(params.get('car')),
    shape: SHAPES.includes(shape) ? shape : null,
    demo: Number.isInteger(demo) && demo >= 0 && demo < 20 && params.has('demo') ? demo : null,
    paint: HEX.test(paint) ? '#' + paint.toLowerCase() : null,
    picks, custom,
    costPence: Number.isSafeInteger(cost) && cost > 0 && cost <= MAX_COST ? cost : null,
  };
}

// The words on a shared link's preview (WhatsApp, iMessage, X): built on the server from the same query string.
export function shareSummary(params, cats) {
  const s = readShare(params, cats);
  if (!s) return null;
  const n = Object.keys(s.picks).length;
  const car = s.car || 'car';
  const cost = s.costPence ? ' · £' + Math.ceil(s.costPence / 100).toLocaleString('en-GB') + ' in parts' : '';
  return {
    title: `My ${car} build on ModDIY`,
    description: `${n} ${n === 1 ? 'mod' : 'mods'}${cost}. Spin it in 3D, then build your own.`,
  };
}

// ---------- the picture (browser only) ----------
// shot: a data URL of the 3D view (engine.capture().sharp, 16:10). Returns a 1080x1350 PNG Blob, the shape Instagram
// shows in full in the feed; TikTok photo posts take it as well.
export async function drawShareCard(shot, { car, mods, costLine, url }) {
  await document.fonts?.ready;
  const W = 1080, H = 1350, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#08090b'; g.fillRect(0, 0, W, H);
  const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = shot; });
  // the car, cropped from 16:10 to fill a 1080 x 760 band
  const bandH = 760, srcH = img.width * (bandH / W);
  g.drawImage(img, 0, Math.max(0, (img.height - srcH) / 2), img.width, Math.min(img.height, srcH), 0, 150, W, bandH);
  const fade = g.createLinearGradient(0, 150 + bandH - 160, 0, 150 + bandH);
  fade.addColorStop(0, 'rgba(8,9,11,0)'); fade.addColorStop(1, 'rgba(8,9,11,1)');
  g.fillStyle = fade; g.fillRect(0, 150 + bandH - 160, W, 160);
  // header: wordmark
  g.textBaseline = 'alphabetic';
  g.font = '800 64px "Barlow Condensed", Inter, sans-serif';
  g.fillStyle = '#f2f3f5'; g.fillText('MOD', 60, 100);
  const w = g.measureText('MOD').width;
  g.fillStyle = '#ffcf33'; g.fillText('DIY', 60 + w, 100);
  g.font = '500 24px "JetBrains Mono", ui-monospace, monospace'; g.fillStyle = '#8b919c';
  g.textAlign = 'right'; g.fillText('MY BUILD', W - 60, 96); g.textAlign = 'left';
  // the car's name
  let y = 150 + bandH + 30;
  g.font = '800 84px "Barlow Condensed", Inter, sans-serif'; g.fillStyle = '#f2f3f5';
  y = wrap(g, String(car || 'My build').toUpperCase(), 60, y, W - 120, 84, 2);
  // the price
  if (costLine) { g.font = '800 64px "Barlow Condensed", Inter, sans-serif'; g.fillStyle = '#ffcf33'; y = wrap(g, costLine, 60, y + 8, W - 120, 66, 1); }
  // the mods, as a line of chips
  g.font = '600 30px Inter, system-ui, sans-serif';
  let x = 60; y += 30;
  for (const m of (mods || []).slice(0, 8)) {
    const tw = g.measureText(m).width + 36;
    if (x + tw > W - 60) { x = 60; y += 60; }
    if (y > H - 130) break;
    g.strokeStyle = '#33373f'; g.lineWidth = 2; roundRect(g, x, y, tw, 48, 6); g.stroke();
    g.fillStyle = '#f2f3f5'; g.fillText(m, x + 18, y + 35); x += tw + 12;
  }
  // footer
  g.fillStyle = '#24272e'; g.fillRect(60, H - 96, W - 120, 2);
  g.font = '500 26px "JetBrains Mono", ui-monospace, monospace'; g.fillStyle = '#8b919c';
  g.fillText('Build yours free · ' + String(url || 'moddiy.vercel.app').replace(/^https?:\/\//, '').replace(/\/.*$/, ''), 60, H - 48);
  return new Promise((ok) => c.toBlob(ok, 'image/png'));
}
function wrap(g, text, x, y, max, lh, lines) {
  const words = text.split(' ');
  let line = '', n = 0;
  for (const word of words) {
    const next = line ? line + ' ' + word : word;
    if (g.measureText(next).width > max && line) {
      y += lh; g.fillText(line, x, y); line = word; if (++n >= lines) return y;
    } else line = next;
  }
  if (line) { y += lh; g.fillText(line, x, y); }
  return y;
}
function roundRect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
