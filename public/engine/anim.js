// Timed animations: run(ms, step) calls step(0..1, eased out) every frame until done. With reduced motion it jumps straight to the end.
import { session } from './state.js';

const anims = [];
// The clock starts on the second frame, so a slow first frame (a material rebuilding its shader) doesn't swallow the animation
export function run(ms, step) { if (session.calm) return step(1); step(0); anims.push({ n: 0, t0: 0, ms, step }); }
// call once a frame
export function tickAnims() {
  if (anims.length) { const now = performance.now(); for (let i = anims.length - 1; i >= 0; i--) { const a = anims[i]; if (a.n++ < 2) a.t0 = now; const k = Math.min(1, (now - a.t0) / a.ms); a.step(1 - Math.pow(1 - k, 3)); if (k === 1) anims.splice(i, 1); } }
}
// true while any animation is still running
export const animating = () => anims.length > 0;
