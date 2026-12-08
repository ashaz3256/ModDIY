import * as THREE from 'three';
import { run } from './anim.js';

// ---------- pieces both kinds of model car share. Everything here works in metres, front of the car towards +z ----------
export const PM = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.5, metalness: 0, ...o });
// The paint shader: two things three.js's physical material does not do on its own.
// Colour wipe: a new paint colour sweeps from nose to tail instead of switching. The old colour is kept behind a moving edge.
// Metallic flake: tiny mirror flakes lying at slightly different angles in the base coat, under a lacquer that stays smooth.
//   Each flake is a cell of FLAKE metres in the room, with its own tilt. Seen from far enough that a flake is smaller than
//   a pixel they fade out, as real ones do, leaving the finish's own roughness to stand for them.
const FLAKE = 0.0011;
export function wipeKit(mats) {
  const u = { wipeOld: { value: new THREE.Color() }, wipeEdge: { value: -99 }, flake: { value: 0 } }; let turn = 0;
  mats.forEach(m => {
    m.onBeforeCompile = sh => {
      sh.uniforms.wipeOld = u.wipeOld; sh.uniforms.wipeEdge = u.wipeEdge; sh.uniforms.flake = u.flake;
      sh.vertexShader = 'varying float vWipe; varying vec3 vFlake;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vFlake = (modelMatrix * vec4(transformed, 1.0)).xyz; vWipe = vFlake.x;');
      sh.fragmentShader = 'uniform vec3 wipeOld; uniform float wipeEdge; uniform float flake; varying float vWipe; varying vec3 vFlake;\n' + sh.fragmentShader.replace('#include <color_fragment>',
        '#include <color_fragment>\n float wq = smoothstep(wipeEdge - 0.14, wipeEdge + 0.14, vWipe); diffuseColor.rgb = mix(wipeOld, diffuseColor.rgb, wq) + vec3(0.5) * (1.0 - abs(wq * 2.0 - 1.0));')
        // after the model's own normal map, before the lacquer takes its (smooth) normal
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          if (flake > 0.0) {
            float px = max(length(dFdx(vFlake)), length(dFdy(vFlake))) / ${FLAKE.toFixed(4)};
            float show = flake * (1.0 - smoothstep(0.5, 2.2, px));
            if (show > 0.0) {
              vec3 cell = floor(vFlake / ${FLAKE.toFixed(4)});
              vec3 tilt = fract(sin(vec3(dot(cell, vec3(127.1, 311.7, 74.7)), dot(cell, vec3(269.5, 183.3, 246.1)), dot(cell, vec3(113.5, 271.9, 124.6)))) * 43758.5453) - 0.5;
              normal = normalize(normal + tilt * show);
            }
          }`);
    };
    m.customProgramCacheKey = () => 'paint'; m.needsUpdate = true;
  });
  const wipe = old => { const id = ++turn; u.wipeOld.value.copy(old); u.wipeEdge.value = 2.7; run(650, e => { if (id === turn) u.wipeEdge.value = e === 1 ? -99 : 2.7 - 5.4 * e; }); };
  // how strongly the flakes show, 0 (none: a solid colour) to about 0.5
  wipe.flake = k => { u.flake.value = k || 0; };
  Object.defineProperty(wipe, 'flakeNow', { get: () => u.flake.value });
  return wipe;
}
// bolt-on blades, cut to the car's own outline so they follow the bumper and sills
export function cutBlades(front, side, zF, zR) {
  const black = PM(0x050506, { roughness: 0.18, metalness: 0.3, clearcoat: 1 }), parts = {};
  // the outline: for each slice along `a`, the furthest point along `b`
  const outline = (pts, a, b, sign, from, to, step) => {
    const n = Math.round((to - from) / step) + 1, far = new Array(n).fill(null), low = new Array(n).fill(Infinity), at = new Array(n).fill(0);
    pts.forEach(p => { const i = Math.round((p[a] - from) / step); if (i < 0 || i >= n) return; if (far[i] === null || p[b] * sign > far[i] * sign) { far[i] = p[b]; at[i] = p.y; } });
    pts.forEach(p => { const i = Math.round((p[a] - from) / step); if (i >= 0 && i < n && far[i] !== null && Math.abs(p[b] - far[i]) < 0.1) low[i] = Math.min(low[i], p.y); });
    const out = []; for (let i = 0; i < n; i++) if (far[i] !== null) out.push({ a: from + i * step, b: far[i], y: low[i], at: at[i] });
    return out.map((q, i) => { const w = out.slice(Math.max(0, i - 2), i + 3); return { ...q, b: w.reduce((t, k) => t + k.b, 0) / w.length }; });
  };
  // a flat blade between the outline pushed out by `out` and pulled in by `inn`
  const blade = (line, a, sign, out, inn, y, thick = 0.014) => {
    const pt = (q, d) => a === 'x' ? new THREE.Vector2(q.a, q.b + d * sign) : new THREE.Vector2(q.b + d * sign, q.a);
    const shape = new THREE.Shape([...line.map(q => pt(q, out)), ...line.slice().reverse().map(q => pt(q, -inn))]);
    const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false }); g.rotateX(Math.PI / 2);
    const m = new THREE.Mesh(g, black); m.position.y = y; m.castShadow = true; return m;
  };
  const floor = pts => { const ys = pts.map(q => q.y).filter(isFinite).sort((p, q) => p - q); return ys[Math.floor(ys.length / 2)]; };
  const fl = outline(front, 'x', 'z', 1, -0.8, 0.8, 0.04).map((q, i, all) => ({ ...q, b: (q.b + all[all.length - 1 - i].b) / 2 }));
  if (fl.length > 8) {
    const y = floor(fl);
    parts.lip = blade(fl, 'x', 1, 0.022, 0.12, y);
    parts.splitter = new THREE.Group(); parts.splitter.add(blade(fl, 'x', 1, 0.065, 0.14, y));
    [fl[0], fl[fl.length - 1]].forEach(q => { const fin = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.07, 0.2), black); fin.position.set(q.a, y + 0.022, q.b - 0.03); parts.splitter.add(fin); });
  }
  parts.skirts = new THREE.Group();
  [1, -1].forEach(sg => { const sl = outline(side.filter(p => p.x * sg > 0), 'z', 'x', sg, zR + 0.55, zF - 0.55, 0.06); if (sl.length > 8) parts.skirts.add(blade(sl, 'z', sg, 0.035, 0.1, floor(sl))); });
  Object.values(parts).forEach(m => { m.visible = false; });
  return parts;
}
// headlight beams and a soft glow in each lamp, and the cabin lamp and ambient LEDs
export let kit = null;     // the lamps of the car on show; read by lamps.js
export function lampKit(extras, x, y, z, cab, leds) {
  const beams = [-x, x].map(q => { const l = new THREE.SpotLight(0xfff0d0, 0, 11, 0.5, 0.7, 1.2); l.position.set(q, y, z + 0.02); l.target.position.set(q * 1.3, 0, z + 5); extras.add(l, l.target); return l; });
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const cx = cv.getContext('2d'), gr = cx.createRadialGradient(64, 64, 2, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,244,214,.75)'); gr.addColorStop(1, 'rgba(255,240,200,0)'); cx.fillStyle = gr; cx.fillRect(0, 0, 128, 128);
  const glowMat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false });
  const glows = [-x, x].map(q => { const g = new THREE.Sprite(glowMat); g.position.set(q * 0.96, y, z); g.scale.setScalar(0.38); g.visible = false; extras.add(g); return g; });
  const cabin = new THREE.PointLight(0xfff3e0, 0, 4, 1.4); cabin.position.set(...cab); extras.add(cabin);
  const glowIn = leds.map(q => { const l = new THREE.PointLight(0x000000, 0, 1.6, 1.5); l.position.set(...q); extras.add(l); return l; });
  kit = { beams, glowMat };
  return { beams, glows, cabin, glowIn };
}
