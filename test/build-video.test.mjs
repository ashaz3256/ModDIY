// The TikTok video's timeline and file type choice (public/build-video.js). The recording itself needs a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { VIDEO, videoScene, pickVideoType, videoExt, canMakeVideo, poundsUp } from '../public/build-video.js';

test('the clip is vertical 9:16 and 8 to 15 seconds long', () => {
  assert.equal(VIDEO.W / VIDEO.H, 9 / 16);
  assert.ok(VIDEO.SECONDS >= 8 && VIDEO.SECONDS <= 15);
  assert.ok(VIDEO.MODDED_AT > 0 && VIDEO.MODDED_AT < VIDEO.END_AT && VIDEO.END_AT < VIDEO.SECONDS);
});

test('stock first, then modded, then the end card', () => {
  const a = videoScene(1, 3), b = videoScene(VIDEO.MODDED_AT + 0.1, 3), c = videoScene(VIDEO.END_AT + 1, 3);
  assert.equal(a.modded, false); assert.equal(a.label, 'STOCK'); assert.equal(a.end, 0);
  assert.equal(b.modded, true); assert.equal(b.label, 'MODDED'); assert.ok(b.flash > 0);
  assert.ok(c.end > 0.9);
  assert.equal(videoScene(VIDEO.SECONDS, 3).done, true);
  assert.equal(videoScene(VIDEO.SECONDS - 0.1, 3).done, false);
});

test('the price counts up to the full total and the chips all arrive before the end card', () => {
  const late = videoScene(VIDEO.END_AT - 0.01, 6);
  assert.equal(late.price, 1);
  assert.deepEqual(late.chips, [1, 1, 1, 1, 1, 1]);
  assert.equal(videoScene(VIDEO.MODDED_AT + 0.2, 2).priceShown, false);
  // the car keeps turning the same way, with no jump at the end card
  let last = -1;
  for (let t = 0; t <= VIDEO.SECONDS; t += 0.05) { const { turn } = videoScene(t); assert.ok(turn >= last); last = turn; }
});

test('MP4 is chosen when the browser can write it, WebM otherwise, nothing when it can write neither', () => {
  assert.match(pickVideoType((t) => t.startsWith('video/mp4')), /^video\/mp4/);
  assert.match(pickVideoType((t) => t.startsWith('video/webm')), /^video\/webm;codecs=vp9/);
  assert.equal(pickVideoType(() => false), null);
  assert.equal(pickVideoType(() => { throw new Error('bad codec'); }), null);
  assert.equal(pickVideoType(undefined), null);
  assert.equal(videoExt('video/mp4;codecs=avc1'), 'mp4');
  assert.equal(videoExt('video/webm'), 'webm');
});

test('no video button where the browser cannot record', () => {
  assert.equal(canMakeVideo({}), false);
  function C() {} C.prototype.captureStream = () => {};
  assert.equal(canMakeVideo({ HTMLCanvasElement: C, MediaRecorder: { isTypeSupported: () => true } }), true);
  assert.equal(canMakeVideo({ HTMLCanvasElement: C, MediaRecorder: { isTypeSupported: () => false } }), false);
});

test('prices are whole pounds, rounded up', () => {
  assert.equal(poundsUp(34001), '£341');
  assert.equal(poundsUp(123400), '£1,234');
  assert.equal(poundsUp(0), '£0');
});

// ---- tracking: the video events and where visitors came from (?ref=tiktok) ----
import { readFileSync } from 'node:fs';
import { EVENT_NAMES, refTable } from '../lib/site/routes.mjs';
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('video_made and video_shared are counted in every list, and the migration adds them', () => {
  assert.ok(EVENT_NAMES.includes('video_made') && EVENT_NAMES.includes('video_shared'));
  const page = JSON.parse(/var EVENTS = (\[[^\]]+\])/.exec(read('public/site.js'))[1].replace(/'/g, '"'));
  assert.deepEqual(page, EVENT_NAMES);
  for (const file of ['supabase/schema.sql', 'supabase/migrations/2026-12-11-video-events.sql']) {
    const lists = [...read(file).matchAll(/name in \(([^)]+)\)/g)].map((m) => m[1].replace(/'/g, '').split(','));
    assert.ok(lists.length);
    for (const l of lists) assert.deepEqual(l, EVENT_NAMES);
    assert.match(read(file), /function public\.site_ref_stats\(p_from date\)/);
  }
  assert.match(read('public/studio.html'), /modTrack\?\.\('video_made'\)/);
  assert.match(read('public/studio.html'), /&ref=tiktok/);
});

test('the source table adds up visits, builds and shares per ?ref=, biggest first, and skips rows with none', () => {
  const t = refTable([
    { ref: 'tiktok', name: 'visit', events: 5, visitors: 4 }, { ref: 'tiktok', name: 'build_started', events: 2 },
    { ref: 'tiktok', name: 'video_shared', events: 1 }, { ref: 'tiktok', name: 'build_shared', events: 1 },
    { ref: 'insta', name: 'visit', events: 9, visitors: 9 }, { ref: null, name: 'visit', events: 50 },
  ]);
  assert.deepEqual(t, [
    { ref: 'insta', visits: 9, visitors: 9, builds: 0, shared: 0 },
    { ref: 'tiktok', visits: 5, visitors: 4, builds: 2, shared: 2 },
  ]);
  assert.deepEqual(refTable([]), []);
});

test('a visit keeps its source for the rest of the tab, and TikTok links count as tiktok', () => {
  const site = read('public/site.js');
  assert.match(site, /sessionStorage\.setItem\('moddiy:ref'/);
  assert.match(site, /tiktok/);
});
