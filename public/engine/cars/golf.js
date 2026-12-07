import * as THREE from 'three';
import { CATS } from '../mods.js';
import { pick, custom, session } from '../state.js';
import { run } from '../anim.js';
import { wipeKit, cutBlades, lampKit } from '../parts.js';

// ---------- a parts-based model: every material is named, so paint, wheels, glass and trim change live ----------
export function modelCar(root) {
  const P = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.5, metalness: 0, ...o });
  const paint = P(session.prepared?.paint || 0xb4b8bd, { metalness: 0.7, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08 });
  const rims = P(session.prepared?.wheels || 0x2b2d31, { metalness: 0.45, roughness: 0.35 });
  const roof = paint.clone(), calipers = P(0x1c1d20, { metalness: 0.5, roughness: 0.4 });
  const trim = P(0xe6e9ed, { metalness: 1, roughness: 0.14 });
  const glassR = P(0x1a2229, { transparent: true, opacity: 0.5, roughness: 0.05, metalness: 0.3 });
  const glassF = P(0x1a2229, { transparent: true, opacity: 0.4, roughness: 0.05, metalness: 0.3 });
  const lens = P(0x07090c, { transparent: true, opacity: 0.6, roughness: 0.05, clearcoat: 1 });   // smoked headlights
  const badge = P(0x08090b, { roughness: 0.25, metalness: 0.4 });
  const led = P(0x9aa0a6, { emissive: 0xffffff, emissiveIntensity: 0, metalness: 0.8, roughness: 0.2 });
  const chrome = P(0xdfe3e8, { metalness: 1, roughness: 0.15 }), dark = P(0x101114, { roughness: 0.7 });
  const tailR = P(0xc2161d, { metalness: 0.7, roughness: 0.28, emissive: 0xff1a1a, emissiveIntensity: 0.15 });
  const tailLens = P(0x5c0509, { transparent: true, opacity: 0.74, roughness: 0.04, clearcoat: 1, emissive: 0xff1010, emissiveIntensity: 0 });
  const bowl = P(0x4a4d52, { metalness: 1, roughness: 0.35, emissive: 0xfff1cc, emissiveIntensity: 0 });
  // cabin: each surface gets its own finish, so a retrim or trim wrap shows
  const leather = P(0x17181b, { roughness: 0.5 }), stitch = P(0x6f7278, { roughness: 0.8 }), dashTrim = P(0x050506, { roughness: 0.12, clearcoat: 1 });
  const CABIN = [
    [/^seate_leather$/, leather], [/^stitches/, stitch], [/^piano_black$/, dashTrim],
    [/^alcantara$/, P(0x1d1e22, { roughness: 0.97 })], [/^headliner$/, P(0x35373b, { roughness: 0.97 })], [/^carpet$/, P(0x0b0b0c, { roughness: 1 })],
    [/^plastic_smooth_int$/, P(0x1a1b1f, { roughness: 0.55 })], [/^plastic_rough_int$/, P(0x131417, { roughness: 0.88 })], [/^dash_main$/, P(0x16171a, { roughness: 0.75 })],
    [/^(swheel_leather|swheel_fakeleather|poked_leather)$/, P(0x141518, { roughness: 0.6 })], [/^carbon$/, P(0x0c0d0f, { roughness: 0.3, clearcoat: 1 })],
    [/^(chrome_satin|int_chrome)$/, P(0xaeb2b8, { metalness: 1, roughness: 0.35 })], [/^seatbelts$/, P(0x202124, { roughness: 0.9 })],
    [/^(int_emissive|ac_emissive)$/, P(0x202225, { emissive: 0xdfe8ff, emissiveIntensity: 0.6 })], [/^int_red$/, P(0x9a1016, { roughness: 0.4 })],
  ];
  const RULES = [...CABIN,
    [/^Paint_roof$/, roof], [/^Material_337$/, calipers], [/^Paint/, paint], [/^wheel_badge_black$/, rims], [/^(chrome_ext|window_borders)$/, trim],
    [/^GlassDarkMtl$/, glassR], [/^GlassMtl$/, glassF], [/^(angeleye|light_led)$/, led],
    [/^(EXT_Tyre|Tire)$/, P(0x0c0c0d, { roughness: 0.9 })],
    // tail lights: a dark cherry lens over red reflectors, so they have depth
    [/^Glasstail$/, tailLens],
    [/chrome_lights_red|reflector_tail/, tailR], [/^silver_satin_headlights$/, bowl],
    [/^(indicators|Material_274)$/, P(0xd9811e, { roughness: 0.3 })],
    [/^licplate_front$/, P(0xecece8)], [/^licplate_rear$/, P(0xe8c428)],
    [/brakediscs|wheel_nuts|exhaust|tailpipes$|silver_satin|reverse_glass/, P(0x9a9da2, { metalness: 1, roughness: 0.4 })],
    [/chrome|mirrors/, chrome],
  ];
  const HIDE = /^(GlassInt|rlogo|apr_logo1|r_logo_dash|stickers)$/;
  root.traverse(o => {
    if (!o.isMesh) return;
    const n = o.material.name || '';
    if (HIDE.test(n)) { o.visible = false; return; }
    o.material = /Rim_a_Badges/.test(o.name) ? chrome : /Rim_a_/.test(o.name) ? rims : /headlight/i.test(o.name) && n === 'GlassMtl' ? lens : (RULES.find(r => r[0].test(n)) || [0, dark])[1];
  });
  // all the badges are one piece: keep only the centre emblem (blacked out) and drop the model lettering
  const logos = root.getObjectByName('ext_chrome');
  if (logos) logos.traverse(o => {
    if (!o.isMesh || !o.geometry.index) return;
    o.updateWorldMatrix(true, false);
    const pos = o.geometry.attributes.position, idx = o.geometry.index, v = new THREE.Vector3(), keep = [];
    const side = i => Math.abs(v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).x);
    for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2); if (Math.max(side(a), side(b), side(c)) < 0.13) keep.push(a, b, c); }
    o.geometry = o.geometry.clone(); o.geometry.setIndex(keep); o.material = badge;
  });
  // the body drops on its wheels: everything except the wheels and brake discs moves down
  const hub = root.getObjectByName('WHEEL_LF'), body = hub ? hub.parent.children.filter(c => !/^(WHEEL|DISC)_/.test(c.name)) : [];
  root.updateMatrixWorld(true);
  const down = hub ? new THREE.Vector3(0, -1, 0).transformDirection(hub.parent.matrixWorld.clone().invert()) : new THREE.Vector3();
  body.forEach(c => { c.userData.p0 = c.position.clone(); });
  const spoiler = root.getObjectByName('spoiler');
  // ---- bolt-on blades, cut to the car's own outline so they follow the bumper, sills and spoiler ----
  const extras = new THREE.Group(); root.add(extras);
  let parts = {};
  const { beams, glows, cabin, glowIn } = lampKit(extras, 0.58, 0.5, 1.93, [0, 1.12, -0.1], [[-0.42, 0.32, 0.75], [0.42, 0.32, 0.75], [-0.7, 0.55, 0.1], [0.7, 0.55, 0.1], [0, 0.3, -0.5]]);
  let lit = false, inside = false;
  function lights(on) { lit = on; apply(); }
  const OUT = ['wrap', 'wheels', 'calipers', 'roof', 'splitter', 'skirts', 'spoiler', 'tint', 'trim', 'lights', 'stance'], IN = ['seats', 'stitch', 'ambient', 'dash'];
  function sit(on) { inside = on; me.cats = on ? IN : OUT; apply(); }
  if (hub) {
    root.updateMatrixWorld(true);
    const wheelBox = new THREE.Box3().setFromObject(hub), ground = wheelBox.min.y;
    const zF = hub.getWorldPosition(new THREE.Vector3()).z, zR = root.getObjectByName('WHEEL_LR').getWorldPosition(new THREE.Vector3()).z;
    const front = [], side = [], v = new THREE.Vector3();
    const each = (obj, fn) => obj.traverse(o => { if (!o.isMesh || !o.visible || o.material !== paint) return; const pos = o.geometry.attributes.position; for (let i = 0; i < pos.count; i++) fn(v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld)); });
    body.forEach(c => each(c, p => {
      if (p.y > ground + 0.24) return;
      if (p.z > zF + 0.45) front.push(p.clone()); else if (p.z < zF - 0.5 && p.z > zR + 0.5) side.push(p.clone());
    }));
    parts = cutBlades(front, side, zF, zR); Object.values(parts).forEach(m => extras.add(m));
  }
  const sw = id => { if (pick[id] === 'custom') return custom[id]; const o = CATS.find(c => c.id === id).opts.find(o => o[0] === pick[id]); return o && o[3]; };
  // transitions: paint wipes, wheels turn once, the body eases down
  const wipeBody = wipeKit([paint]), wipeRoof = wipeKit([roof]), hubs = ['WHEEL_LF', 'WHEEL_RF', 'WHEEL_LR', 'WHEEL_RR'].map(n => root.getObjectByName(n)).filter(Boolean);
  hubs.forEach(h => { h.userData.r0 = h.rotation.x; });
  let first = true, ride = 0, rideTo = 0, rideId = 0;
  const pose = () => { extras.position.y = -0.045 * ride; body.forEach(c => { c.position.copy(c.userData.p0).addScaledVector(down, 0.045 * ride); }); };
  function apply() {
    const oldPaint = paint.color.clone(), oldRoof = roof.color.clone(), oldRim = rims.color.getHex();
    paint.color.set(sw('wrap') || '#b4b8bd');
    const satin = pick.wrap === 'wrap_satin_black' || pick.wrap === 'wrap_nardo_grey';
    paint.metalness = sw('wrap') ? 0.2 : 0.7; paint.roughness = satin ? 0.5 : 0.3; paint.clearcoat = satin ? 0 : 1;
    roof.copy(paint); if (pick.roof) { roof.color.set(0x0a0a0b); roof.metalness = 0.3; roof.roughness = 0.2; roof.clearcoat = 1; }
    calipers.color.set(sw('calipers') || '#1c1d20'); calipers.metalness = pick.calipers ? 0.2 : 0.5;
    rims.color.set(sw('wheels') || '#2b2d31');
    leather.color.set(sw('seats') || '#17181b'); stitch.color.set(sw('stitch') || '#6f7278');
    dashTrim.color.set(sw('dash') || '#050506'); dashTrim.metalness = pick.dash === 'dash_silver' ? 0.9 : 0; dashTrim.roughness = pick.dash === 'dash_silver' ? 0.4 : 0.12;
    const amb = sw('ambient'); glowIn.forEach(l => { l.color.set(amb || '#000000'); l.intensity = amb ? 0.9 : 0; }); cabin.intensity = inside ? (amb ? 0.5 : 1.6) : 0;
    const del = pick.trim === 'chrome_delete'; trim.color.set(del ? 0x07080a : 0xe6e9ed); trim.metalness = del ? 0.3 : 1; trim.roughness = del ? 0.22 : 0.14;
    glassR.opacity = pick.tint === 'tint_rear' ? 0.93 : 0.5; glassR.color.set(pick.tint === 'tint_rear' ? 0x030405 : 0x1a2229);
    led.emissiveIntensity = pick.lights === 'led_headlights' || lit ? 2.5 : 0;
    bowl.emissiveIntensity = lit ? 2.2 : 0; lens.opacity = lit ? 0.22 : 0.6; tailR.emissiveIntensity = lit ? 1.6 : 0.15; tailLens.emissiveIntensity = lit ? 1.1 : 0; glows.forEach(g => { g.visible = lit; }); beams.forEach(l => { l.intensity = lit ? 90 : 0; });
    if (spoiler) spoiler.visible = !!pick.spoiler;
    const on = (m, yes) => { if (m) m.visible = yes; };
    on(parts.lip, pick.splitter === 'front_lip'); on(parts.splitter, pick.splitter === 'front_splitter');
    on(parts.skirts, pick.skirts === 'side_blades');
    const want = pick.stance === 'lowered' ? 1 : 0;
    if (first) { ride = rideTo = want; pose(); }
    else {
      if (!paint.color.equals(oldPaint)) wipeBody(oldPaint); if (!roof.color.equals(oldRoof)) wipeRoof(oldRoof);
      if (rims.color.getHex() !== oldRim) run(600, e => hubs.forEach(h => { h.rotation.x = h.userData.r0 + e * Math.PI * 2; }));
      if (want !== rideTo) { const a = ride, id = ++rideId; rideTo = want; run(600, e => { if (id !== rideId) return; ride = a + (want - a) * e; pose(); }); } else pose();
    }
    first = false;
  }
  const me = { group: root, apply, lights, sit, tick() {}, cats: OUT, all: [...OUT, ...IN], seats: { front: [[-0.36, 1.05, -0.16], [-0.2, 0.84, 0.9]], back: [[0, 1.04, -1.0], [0, 0.8, 0.9]] } };
  return me;
}
