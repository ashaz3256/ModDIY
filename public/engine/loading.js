// Loading a car, as the customer sees it: how far along it is, when it has stalled, and what to say when it fails.
// Nothing here touches the page or the network, so it runs in tests as it does in the studio.

// A failure with a reason the page can act on and words a customer can read.
// reason: offline | missing | server | network | slow | broken | graphics | unknown
export class LoadError extends Error {
  constructor(reason, message, cause) { super(message); this.name = 'LoadError'; this.reason = reason; if (cause) this.cause = cause; }
}
const WORDS = {
  offline: 'You are offline. Reconnect, then try again.',
  missing: 'The 3D model for this car is missing from the site.',
  server: 'The site had a problem sending the 3D model. Try again in a moment.',
  network: 'The 3D model could not be downloaded. Check your connection and try again.',
  slow: 'The 3D model is taking too long to download. Check your connection and try again.',
  broken: 'The 3D model for this car could not be opened.',
  graphics: 'This browser could not start 3D graphics. Try another browser, or switch on hardware acceleration.',
  unknown: 'The 3D model could not be loaded. Try again.',
};
// which of these are worth offering "Try again" for (a missing or broken file will be just as missing next time)
export const canRetry = reason => !['missing', 'broken', 'graphics'].includes(reason);

// Turn whatever went wrong into a LoadError. online: navigator.onLine, where known
export function explainLoad(error, { online = true } = {}) {
  if (error instanceof LoadError) return error;
  const text = String((error && error.message) || error || ''), status = (error && (error.status || (error.response && error.response.status))) || +((/\b(?:responded with|status)\s*:?\s*(\d{3})\b/i.exec(text) || [])[1] || 0);
  let reason = 'unknown';
  if (!online) reason = 'offline';
  else if (status >= 500) reason = 'server';
  else if (status === 404 || status === 410 || /^No manifest at /.test(text) || /there is no car/.test(text)) reason = 'missing';
  else if (status >= 400) reason = 'missing';
  else if (/webgl|context/i.test(text)) reason = 'graphics';
  else if (/failed to fetch|networkerror|network error|load failed|err_|aborted|connection/i.test(text)) reason = 'network';
  else if ((error && error.name === 'SyntaxError') || /manifest|gltf|glb|json|unexpected|invalid|unsupported|decode|parse/i.test(text)) reason = 'broken';
  return new LoadError(reason, WORDS[reason], error);
}

// How far along a load is, from several parts of different weight (a small manifest, a large model, a wheel file,
// then building the car). Each part reports bytes; a part whose size the server did not give, or gave wrongly
// (a compressed transfer counts more bytes than the header promised), makes the whole thing "unknown" until it ends.
// onChange({ share, bytes }): share 0..1 or null when unknown; bytes received so far. share never goes backwards.
export function createProgress(parts, onChange = () => {}) {
  const state = Object.fromEntries(Object.keys(parts).map(k => [k, { loaded: 0, total: 0, done: false, vague: false }]));
  const weight = Object.values(parts).reduce((a, b) => a + b, 0);
  let best = 0;
  const tell = () => {
    let share = 0, vague = false, bytes = 0;
    for (const k in state) { const s = state[k]; bytes += s.loaded; if (s.done) share += parts[k]; else if (s.vague) vague = vague || s.loaded > 0; else if (s.total > 0) share += parts[k] * Math.min(1, s.loaded / s.total); }
    best = Math.max(best, share / weight);
    onChange({ share: vague ? null : +best.toFixed(4), bytes });
  };
  return {
    // a progress event from a loader: { lengthComputable, loaded, total }
    report(part, event) {
      const s = state[part]; if (!s || s.done || !event) return;
      s.loaded = Math.max(s.loaded, event.loaded || 0); s.total = event.lengthComputable === false ? 0 : event.total || 0;
      s.vague = !s.total || s.loaded > s.total;
      tell();
    },
    done(part) { const s = state[part]; if (!s || s.done) return; s.done = true; s.vague = false; tell(); },
    get share() { return best; },
  };
}

// Fails a load that has gone quiet. Call kick() whenever bytes arrive; if `ms` pass with none, the promise from
// wait() rejects with a "slow" LoadError. stop() ends the watch. setTimer/clearTimer are replaceable for tests.
export function watchStall(ms, { setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  let timer = null, fail = () => {}, over = false;
  const arm = () => { clearTimer(timer); if (!over) timer = setTimer(() => { over = true; fail(new LoadError('slow', WORDS.slow)); }, ms); };
  const stalled = new Promise((_, reject) => { fail = reject; });
  stalled.catch(() => {});                       // the caller races it; unraced, it must not count as unhandled
  arm();
  return { kick: arm, stop() { over = true; clearTimer(timer); }, wait: work => Promise.race([work, stalled]) };
}
