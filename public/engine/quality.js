// How much the studio draws, chosen for the device and then kept honest by the frame rate.
// Nothing here touches the page: it is given numbers and answers with numbers, so it runs in tests as it does on a phone.

// What each kind of device starts with.
//   pixelRatio: the most device pixels drawn per CSS pixel (a phone screen has up to 3; past 1.5 the eye gains little
//     and the graphics chip pays for every one)
//   minRatio: the least the frame-rate governor may drop to
//   shadowMap: side of the key light's shadow map, in pixels
//   mirror: longest side of the floor reflection's picture
//   trim: leave the cabin and the smallest parts out of the reflection and the shadow map, and parts too small to
//     see out of the main picture
export const TIERS = {
  full: { name: 'full', pixelRatio: 2, minRatio: 1, shadowMap: 2048, mirror: 1024, trim: false },
  phone: { name: 'phone', pixelRatio: 1.5, minRatio: 1, shadowMap: 1024, mirror: 512, trim: true },
};

// Which tier a device gets. width, height: the window in CSS pixels. coarse: the main pointer is a finger.
// A phone or small tablet (a finger, and a short side of 820 or less) gets "phone". A laptop with a touch screen, or a
// desktop in a narrow window, stays "full". Only the screen decides, never a guess at the hardware, so the same device
// always gets the same picture; the governor below looks after a slow one.
export function pickTier({ width = 1280, height = 800, coarse = false } = {}) {
  return coarse && Math.min(width, height) <= 820 ? TIERS.phone : TIERS.full;
}
// The pixel ratio to start with on this screen
export const startRatio = (tier, devicePixelRatio = 1) => Math.min(devicePixelRatio || 1, tier.pixelRatio);

// The governor: watches how long frames take and moves the pixel ratio between `min` and `max` to hold the frame rate.
// Feed it every frame's time with sample(ms); it answers with a new ratio when it wants one, else null.
//   - slower than `slowMs` on average over a second or so: drop by a sixth
//   - faster than `fastMs` for three such spells in a row: climb back by a tenth
//   - a frame over `gapMs` is a tab coming back or a model loading, not the frame rate, and is ignored
// It moves in steps and waits after each, so the picture does not shimmer between sizes.
export function createGovernor({ start, min, max = start, slowMs = 24, fastMs = 14, gapMs = 250, spell = 45 } = {}) {
  let ratio = start, sum = 0, n = 0, calm = 0;
  return {
    get ratio() { return ratio; },
    sample(ms) {
      if (!(ms > 0) || ms > gapMs) return null;
      sum += ms; n++;
      if (n < spell) return null;
      const mean = sum / n; sum = 0; n = 0;
      if (mean > slowMs && ratio > min) { calm = 0; ratio = Math.max(min, +(ratio * 5 / 6).toFixed(3)); return ratio; }
      if (mean < fastMs && ratio < max) { if (++calm >= 3) { calm = 0; ratio = Math.min(max, +(ratio * 1.1).toFixed(3)); return ratio; } return null; }
      calm = 0; return null;
    },
  };
}
