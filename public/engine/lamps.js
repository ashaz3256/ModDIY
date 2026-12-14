// "Lights on": the room dims and the headlights fade up with a bloom halo. The bloom pass only loads and runs while the lights are on.
import * as THREE from 'three';
import { run } from './anim.js';
import { kit } from './parts.js';

export function createLamps({ renderer, scene, camera, room }, getCar) {
  const ROOM = room.map(l => [l, l.intensity]);
  let lamp = 0, lampId = 0, composer = null, bloom = null;
  function lampLevel(k) {
    lamp = k; ROOM.forEach(([l, i]) => { l.intensity = i * (1 - 0.78 * k); }); scene.environmentIntensity = scene.userData.envIntensity * (1 - 0.7 * k);
    if (kit) { kit.beams.forEach(l => { l.intensity = 90 * k; }); kit.glowMat.opacity = k; }
    if (bloom) bloom.strength = 0.8 * k;
  }
  async function loadBloom() {
    if (composer) return;
    const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }] = await Promise.all(['EffectComposer', 'RenderPass', 'UnrealBloomPass', 'OutputPass'].map(n => import(`three/addons/postprocessing/${n}.js`)));
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const c = new EffectComposer(renderer, new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 }));
    bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.8 * lamp, 0.55, 1.25);
    c.addPass(new RenderPass(scene, camera)); c.addPass(bloom); c.addPass(new OutputPass()); composer = c;
  }
  function setLamps(on) {
    const id = ++lampId, from = lamp, car = getCar();
    if (on) { loadBloom().catch(() => {}); if (car && car.lights) car.lights(true); }
    run(on ? 1100 : 700, e => { if (id !== lampId) return; lampLevel(from + ((on ? 1 : 0) - from) * e); const car = getCar(); if (e === 1 && !on && car && car.lights) car.lights(false); });
  }
  return {
    set: setLamps,
    // straight to dark, dropping any fade that is still running (a new car, or the showcase reel starting over)
    off() { lampId++; lampLevel(0); },
    // draw the frame: through the bloom pass while the lights are on
    render() {
      if (lamp > 0 && kit) kit.beams.forEach(l => { l.intensity = 90 * lamp; });     // apply() sets full beams; keep them on the fade
      if (lamp > 0 && composer) composer.render(); else renderer.render(scene, camera);
    },
    resize(w, h) { if (composer) composer.setSize(w, h); },
    get bloomLoaded() { return !!composer; },
  };
}
