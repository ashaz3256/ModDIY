// Paint on the real models, in Node: the four finishes as layers (base coat under lacquer), what each sets on the paint,
// the roof and the wheels, and that taking a finish off puts the car back exactly.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openCar, cars, THREE } from './engine-harness.mjs';
import { TUNING, tuningFor } from '../public/engine/manifest.js';
import { FINISHES } from '../public/engine/mods.js';
const state = await import('../public/engine/state.js');

const paintOf = root => { const out = new Set(); root.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) if (m.customProgramCacheKey && m.customProgramCacheKey() === 'paint') out.add(m); }); return [...out]; };

test('the four finishes are physically different kinds of paint', () => {
  const f = TUNING.finish;
  assert.deepEqual(Object.keys(f), FINISHES.map(x => x[0]), 'one set of numbers per finish in the menu, in the same order');
  for (const [name, n] of Object.entries(f)) for (const k of ['metalness', 'roughness', 'clearcoat', 'clearcoatRoughness', 'flake']) assert.ok(n[k] >= 0 && n[k] <= 1, name + '.' + k + ' is between 0 and 1');
  // gloss and metallic: a full, smooth lacquer over a base that is not itself mirror-smooth
  for (const k of ['gloss', 'metallic']) { assert.equal(f[k].clearcoat, 1); assert.ok(f[k].clearcoatRoughness <= 0.05, k + ': smooth lacquer'); assert.ok(f[k].roughness >= 0.25, k + ': the base coat scatters'); }
  assert.equal(f.gloss.metalness, 0, 'solid paint is pigment, not metal'); assert.equal(f.gloss.flake, 0);
  assert.ok(f.metallic.metalness >= 0.6 && f.metallic.flake > 0, 'metallic paint has metal flake in the base');
  assert.ok(f.satin.clearcoat < 0.3 && f.satin.roughness > 0.35 && f.satin.roughness < 0.65, 'satin: little lacquer, a soft sheen');
  assert.equal(f.matte.clearcoat, 0); assert.ok(f.matte.roughness > 0.8 && f.matte.metalness === 0, 'matte scatters nearly everything');
  assert.ok(f.gloss.clearcoat > f.satin.clearcoat && f.satin.roughness < f.matte.roughness, 'gloss, satin and matte are in order of shine');
});

for (const entry of cars) {
  test(entry.id + ': paint, roof and wheels can take a lacquer, and each finish sets every layer', async () => {
    const { car, root, manifest, pick } = await openCar(entry.id), T = tuningFor(manifest), paints = paintOf(root);
    assert.ok(paints.length >= 1, 'the paint uses the paint shader');
    for (const m of paints) assert.ok(m.isMeshPhysicalMaterial, 'paint material "' + m.name + '" has a lacquer layer');
    const stock = car.state(), stockMats = paints.map(m => [m.color.getHex(), m.metalness, m.roughness, m.clearcoat, m.clearcoatRoughness, m.map]);
    assert.equal(stock.finish.clearcoat, 1, 'paint as modelled is lacquered'); assert.ok(stock.lacquerRoughness > 0 && stock.lacquerRoughness <= 0.1, 'with a nearly smooth lacquer (' + stock.lacquerRoughness + ')');
    assert.equal(stock.flake, 0);
    for (const [name] of FINISHES) {
      const n = T.finish[name];
      pick.wrap = 'wrap_deep_blue'; pick.wheels = 'wheels_bronze'; state.finish.wrap = name; state.finish.wheels = name; car.apply();
      const st = car.state();
      assert.deepEqual(st.finish, { metalness: n.metalness, roughness: n.roughness, clearcoat: n.clearcoat }, name + ' base and lacquer');
      assert.equal(st.lacquerRoughness, n.clearcoatRoughness, name + ' lacquer roughness'); assert.equal(st.flake, n.flake, name + ' flake');
      assert.deepEqual(st.rimsFinish, { metalness: n.metalness, roughness: n.roughness }, name + ' on the wheels'); assert.equal(st.rimsLacquer, n.clearcoat, name + ' lacquer on the wheels');
      assert.equal(st.paint, '#1d4596'); assert.equal(st.rims, '#8c6a3c');
      // a catalogue wheel takes the same finish
      car.setWheel('mesh'); car.apply(); assert.equal(car.state().rimsLacquer, n.clearcoat, name + ' on a catalogue wheel'); car.setWheel(car.wheels[0].id); car.apply();
    }
    // a wrap with no finish chosen is gloss or satin vinyl, with no flake
    delete state.finish.wrap; delete state.finish.wheels; pick.wheels = null; pick.wrap = 'wrap_deep_blue'; car.apply();
    assert.equal(car.state().finish.clearcoat, 1); assert.equal(car.state().flake, 0); assert.equal(car.state().lacquerRoughness, T.wrap.clearcoatRoughness);
    pick.wrap = 'wrap_satin_black'; car.apply(); assert.equal(car.state().finish.clearcoat, 0); assert.equal(car.state().finish.roughness, T.wrap.satinRoughness);
    // everything off: the car is exactly as it was
    pick.wrap = null; car.apply();
    assert.deepEqual(car.state(), stock);
    assert.deepEqual(paints.map(m => [m.color.getHex(), m.metalness, m.roughness, m.clearcoat, m.clearcoatRoughness, m.map]), stockMats, 'every paint material is back as modelled');
  });

  test(entry.id + ': the finish a car arrives with (a build\'s paint.finish) is its standard paint, flake and all', async () => {
    const { car, manifest, pick } = await openCar(entry.id), T = tuningFor(manifest);
    for (const [name] of FINISHES) {
      const n = T.finish[name];
      car.base({ paint: { hex: '#7a1f2b', finish: name } }); car.apply();
      const st = car.state();
      assert.equal(st.paint, '#7a1f2b'); assert.deepEqual(st.finish, { metalness: n.metalness, roughness: n.roughness, clearcoat: n.clearcoat }, name); assert.equal(st.flake, n.flake, name + ' flake'); assert.equal(st.lacquerRoughness, n.clearcoatRoughness);
      // a wrap goes over it and comes off again
      pick.wrap = 'wrap_satin_black'; car.apply(); assert.equal(car.state().flake, 0); assert.equal(car.state().finish.clearcoat, 0);
      pick.wrap = null; car.apply(); assert.deepEqual(car.state(), st, name + ' is back after the wrap');
    }
    car.base({}); car.apply(); assert.equal(car.state().flake, 0);
  });
}

test('the paint shader: flake tilts the base coat only, fades when a flake is smaller than a pixel, and keeps the colour wipe', async () => {
  const { root } = await openCar('bmw-1-series-f20'), m = paintOf(root)[0];
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader };
  m.onBeforeCompile(sh);
  assert.ok(sh.uniforms.flake && sh.uniforms.wipeEdge && sh.uniforms.wipeOld);
  assert.match(sh.vertexShader, /vFlake = \(modelMatrix \* vec4\(transformed, 1\.0\)\)\.xyz/);
  const f = sh.fragmentShader, at = s => { const i = f.indexOf(s); assert.ok(i > 0, 'the shader has ' + s); return i; };
  // three.js takes the lacquer's normal from the surface before any bump or flake, so the order is what keeps the lacquer smooth
  assert.ok(at('#include <normal_fragment_begin>') < at('normal = normalize(normal + tilt * show)') && at('normal = normalize(normal + tilt * show)') < at('#include <clearcoat_normal_fragment_begin>'), 'flake comes after the surface normal and before the lacquer');
  assert.match(THREE.ShaderChunk.clearcoat_normal_fragment_begin, /nonPerturbedNormal/, 'this three.js still gives the lacquer the smooth normal');
  assert.match(f, /smoothstep\(0\.5, 2\.2, px\)/); assert.match(f, /mix\(wipeOld, diffuseColor\.rgb, wq\)/);
});
