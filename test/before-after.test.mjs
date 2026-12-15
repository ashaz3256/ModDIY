// The before / after slider (public/before-after.js): where the handle goes, and that the studio wires it to shared
// builds and the share dialog. Dragging and the pictures themselves need a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clampPct, sweepAt, keyStep, shotSize, SWEEP_SECONDS, VIEWS } from '../public/before-after.js';

test('the handle stays between 0 and 100', () => {
  assert.equal(clampPct(-5), 0);
  assert.equal(clampPct(140), 100);
  assert.equal(clampPct(37.5), 37.5);
  assert.equal(clampPct('nonsense'), 50);
});

test('the sweep starts all stock, wipes to all modded, then rests in the middle', () => {
  assert.equal(sweepAt(0), 100);
  assert.ok(sweepAt(0.65) < 100 && sweepAt(0.65) > 0);
  assert.equal(sweepAt(1.5), 0);
  assert.ok(sweepAt(SWEEP_SECONDS - 0.05) > 45);
  assert.equal(sweepAt(SWEEP_SECONDS + 0.01), null);
  // never goes backwards during the wipe
  let last = 101;
  for (let t = 0; t < 1.3; t += 0.05) { const x = sweepAt(t); assert.ok(x <= last); last = x; }
});

test('arrow keys, Home and End move the handle', () => {
  assert.equal(keyStep('ArrowLeft', 50), 45);
  assert.equal(keyStep('ArrowRight', 50, true), 70);
  assert.equal(keyStep('ArrowRight', 98), 100);
  assert.equal(keyStep('Home', 50), 0);
  assert.equal(keyStep('End', 50), 100);
  assert.equal(keyStep('a', 50), null);
});

test('upright phones get a tall picture, everything else a wide one', () => {
  const tall = shotSize(390, 844), wide = shotSize(1440, 900);
  assert.ok(tall.height > tall.width);
  assert.ok(wide.width > wide.height);
  for (const s of [tall, wide]) assert.ok(s.width <= 2048 && s.height <= 2048);   // engine/snapshot.js caps at 2048
});

test('the studio opens it from a shared build and from the share dialog', () => {
  const html = readFileSync(new URL('../public/studio.html', import.meta.url), 'utf8');
  assert.match(html, /from '\/before-after\.js'/);
  assert.match(html, /id="baShared"/);
  assert.match(html, /id="shBA"/);
  assert.match(html, /params\.get\('ba'\) === '1'/);
  // both pictures framed on one box, so stock and modded line up
  assert.match(html, /engine\.snapshot\(\{ view, width, height, box \}\)/);
  const snap = readFileSync(new URL('../public/engine/snapshot.js', import.meta.url), 'utf8');
  for (const [id] of VIEWS) assert.match(snap, new RegExp('\\b' + id + ':'));
});
