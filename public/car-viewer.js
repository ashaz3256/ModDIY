// One car in 3D: turn it, and change what its owner-approved parts allow. The same engine as the studio (public/engine/).
import { createEngine } from '/engine/engine.js';
import { CATS } from '/engine/mods.js';
import { creditParts, deviceNow, requestLink, rideText, versionFor } from '/car-library.js';
import { SHAPES, SHAPE_LABELS, standIn } from '/car-shapes.js';

const $ = (id) => document.getElementById(id), start = JSON.parse($('start').textContent), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const engine = createEngine($('view'), { calm, inPage: true, onLoading: (s) => {
  if (s.state === 'loading') { $('wait').hidden = false; $('wait').textContent = s.share ? `Loading the car… ${Math.round(s.share * 100)}%` : 'Loading the car…'; }
  if (s.state === 'ready') $('wait').hidden = true;
  if (s.state === 'failed') { $('wait').hidden = false; $('wait').textContent = s.message; }
} });
engine.stage.controls.enableZoom = matchMedia('(pointer: coarse)').matches;            // a mouse wheel over the car should scroll the page
const version = versionFor(deviceNow()), wrap = CATS.find((c) => c.id === 'wrap');
let car = start.car || null, ride = 0, wheel = null, asking = 0;
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const press = (box, b) => box.querySelectorAll('button, label').forEach((x) => { if (x.tagName === 'BUTTON') x.setAttribute('aria-pressed', x === b); else x.classList.toggle('on', x === b); });

function apply() {
  if (car) engine.car.base({ rideMm: ride, wheelStyle: wheel });
  engine.apply(); $('reset').hidden = !(ride || engine.pick.wrap || (car && wheel !== engine.car.wheels[0]?.id));
}
function drawPaint(on) {
  $('paint').hidden = !on; if (!on) return;
  const box = $('paints'), any = el('input', { type: 'color', value: '#1f4fd8', ariaLabel: 'Any colour' }), pickAny = el('label', { title: 'Any colour' }, any);
  const swatch = (key, label, colour) => { const b = el('button', { type: 'button', title: label, ariaLabel: label }); b.style.background = colour; b.onclick = () => { engine.pick.wrap = key; press(box, b); apply(); }; return b; };
  const first = swatch(null, 'Original colour', 'linear-gradient(135deg, #fff 50%, #aeb7c0 50%)');
  any.oninput = () => { engine.custom.wrap = any.value; engine.pick.wrap = 'custom'; press(box, pickAny); apply(); };
  box.replaceChildren(first, ...wrap.opts.map((o) => swatch(o[0], o[1], o[3])), pickAny); press(box, first);
}
function limits() { const r = car.can.ride; $('rideBar').min = r.lowest[wheel] ?? 0; $('rideBar').max = r.highest; ride = Number($('rideBar').value); $('rideSays').textContent = rideText(ride); }
function drawWheels(on) {
  $('wheels').hidden = !on; if (!on) return;
  $('wheelList').replaceChildren(...engine.car.wheels.map((w) => { const b = el('button', { type: 'button', className: 'chip', textContent: w.label === 'As modelled' ? 'Original' : w.label }); b.onclick = () => { wheel = w.id; press($('wheelList'), b); if (car.can.ride) limits(); apply(); }; b.setAttribute('aria-pressed', w.id === wheel); return b; }));
}
function controls() {
  for (const k in engine.pick) engine.pick[k] = null; ride = 0; $('rideBar').value = 0; wheel = car ? engine.car.wheels[0]?.id || null : null;
  const can = car ? car.can : { paint: true }; drawPaint(can.paint); drawWheels(car && can.wheels); $('ride').hidden = !(car && can.ride); if (car && can.ride) limits();
  $('only').hidden = !car || !!(can.paint || can.wheels || can.ride); $('reset').hidden = true; if (car) engine.car.base({ rideMm: 0, wheelStyle: wheel });
}
$('rideBar').oninput = () => { limits(); apply(); };
$('reset').onclick = () => { controls(); apply(); $('paints').querySelector('button')?.focus(); };
document.querySelectorAll('[data-view]').forEach((b) => { b.onclick = () => engine.view(b.dataset.view); });

// ---------- a car from the library ----------
async function show(next, push) {
  const mine = ++asking; if (push) history.pushState({ slug: next.slug }, '', '/cars/' + next.slug);
  $('mods').inert = true;
  try { await engine.showModel({ manifest: `manifest.json?v=${next.v}`, from: `/api/cars/${next.slug}/files/`, file: `${version}.glb?v=${next.v}` }); }
  catch {
    if (mine !== asking) return;
    $('mods').hidden = true; const again = el('button', { type: 'button', className: 'btn', textContent: 'Try again' }); again.onclick = () => show(next, false); $('wait').append(' ', again); return;
  }
  if (mine !== asking) return;                                                            // they picked another car meanwhile
  car = next; $('mods').inert = false; $('mods').hidden = false; controls(); apply(); words(); others(); window.shownCar = car.slug;
}
function words() {
  document.title = car.name + ' in 3D: try paint, wheels and ride height | ModDIY'; $('name').textContent = car.name; $('changes').textContent = car.changes; $('source').href = car.url;
  $('creditLine').replaceChildren(...creditParts(car.credit, car.sources).map((p) => (p.href ? el('a', { href: p.href, rel: 'noopener', textContent: p.text }) : p.text)));
  $('report').href = 'mailto:hello@moddiy.co.uk?subject=' + encodeURIComponent('Report a model: ' + car.name) + '&body=' + encodeURIComponent('What is wrong with this model?\n\n\nPage: https://moddiy.co.uk/cars/' + car.slug);
}
let list = null;
async function others() {
  try { list = list || (await (await fetch('/api/cars')).json()).cars; } catch { return; }
  const rest = list.filter((c) => c.slug !== car.slug).sort((a, b) => (b.type === car.type) - (a.type === car.type)).slice(0, 8); $('more').hidden = !rest.length;
  $('others').replaceChildren(...rest.map((c) => { const a = el('a', { href: '/cars/' + c.slug }, el('img', { src: `/api/cars/${c.slug}/files/thumb.webp?v=${c.v}`, alt: '', loading: 'lazy', width: 640, height: 400 }), el('b', { textContent: c.name })); a.onclick = (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); show(c, true).then(() => { $('name').tabIndex = -1; $('name').focus({ preventScroll: true }); }); scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' }); }; return el('li', {}, a); }));
}
addEventListener('popstate', async () => { const slug = location.pathname.split('/')[2], c = (list || []).find((x) => x.slug === slug) || (start.car && start.car.slug === slug ? start.car : null); if (c) show(c, false); else location.reload(); });

// ---------- a car we do not have: the closest body shape, and said to be one ----------
function shape(chosen) {
  const spec = standIn(start.wanted, chosen), paint = chosen && engine.pick.wrap; engine.showFallback(spec); $('wait').hidden = true; controls();
  if (paint) { engine.pick.wrap = paint; const b = $('paints').children[paint === 'custom' ? wrap.opts.length + 1 : 1 + wrap.opts.findIndex((o) => o[0] === paint)]; if (b) press($('paints'), b); }   // another shape, same paint
  apply();
  $('nearText').textContent = `${start.wanted ? `We don’t have a 3D model of the ${start.wanted}` : 'We don’t have a 3D model of this exact car'}${chosen ? '. You picked' : `, so this is ${spec.known || !start.wanted ? 'the closest body shape' : 'a guess at its body shape'}`}: ${spec.type === 'suv' ? 'SUV' : SHAPE_LABELS[spec.type].toLowerCase()}. Pick another shape below if it’s wrong.`;
  $('shapes').hidden = false; $('shapeList').replaceChildren(...SHAPES.map((s) => { const b = el('button', { type: 'button', className: 'chip', textContent: SHAPE_LABELS[s] }); b.setAttribute('aria-pressed', s === spec.type); b.onclick = () => { shape(s); $('shapeList').querySelector('[aria-pressed=true]').focus(); }; return b; }));
  $('ask').href = requestLink(start.wanted); $('ask').textContent = start.wanted ? 'Request the ' + start.wanted : 'Request your car'; window.shownCar = 'shape:' + spec.type;
}

window.library = { engine, version, held: () => engine.held() };
if (start.car) await show(start.car, false); else shape();
