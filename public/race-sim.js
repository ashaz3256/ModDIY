// The drag race (/race, docs/HOT.md): a quarter mile where only your timing counts. Every car is the same, so a time can be
// compared with a friend's. Pure numbers here, the drawing is in race.html.
export const QUARTER = 402.336;                       // metres
export const STEP = 1 / 240;                          // seconds: a fixed step, so the same taps always give the same time
const TOP = [17, 28, 40, 52, 68], PULL = [10.5, 8.1, 6.2, 4.8, 3.7];   // m/s at the red line, and m/s² of pull, in each gear
export const GEARS = TOP.length;
export const SWEET = [0.86, 0.96];                    // the green part of the rev counter
const torque = (r) => 0.62 + 0.38 * Math.sin(Math.PI * Math.min(1, r) ** 1.6);

export const newRun = () => ({ t: 0, x: 0, v: 0, gear: 0, cut: 0, done: false, shifts: [] });
export const revs = (run) => Math.min(1.04, 0.12 + 0.88 * run.v / TOP[run.gear]);
export function shift(run) {
  if (run.done || run.gear >= GEARS - 1 || run.cut > 0) return null;
  const r = revs(run), how = r < SWEET[0] ? 'early' : r <= SWEET[1] ? 'perfect' : 'late';
  run.gear++; run.cut = how === 'perfect' ? 0.09 : 0.28; run.shifts.push(how);
  return how;
}
export function step(run, dt = STEP) {
  if (run.done) return run;
  const pull = run.cut > 0 || run.v >= TOP[run.gear] ? 0 : PULL[run.gear] * torque(revs(run));
  run.cut = Math.max(0, run.cut - dt);
  run.v = Math.max(0, run.v + (pull - 0.00045 * run.v * run.v) * dt);
  const x = run.x + run.v * dt;
  if (x >= QUARTER) { run.t += dt * (QUARTER - run.x) / (x - run.x); run.x = QUARTER; run.done = true; }
  else { run.x = x; run.t += dt; }
  return run;
}
// where a car that takes `total` seconds from the green light is after t seconds
export const ghostAt = (t, total) => QUARTER * Math.min(1, Math.max(0, t / total)) ** 1.62;

export const RIVALS = [{ name: 'Learner', ms: 15200 }, { name: 'Regular', ms: 13600 }, { name: 'Racer', ms: 12500 }];
export const seconds = (ms) => (ms / 1000).toFixed(3);
// a friend's time from a link: only a believable time, and a name with plain letters and numbers in it
export const cleanName = (s) => String(s || '').replace(/[^A-Za-z0-9 .'-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 30);
export function challenge(search) {
  const p = new URLSearchParams(search), ms = Number(p.get('t'));
  return Number.isInteger(ms) && ms >= 11600 && ms <= 60000 ? { name: cleanName(p.get('car')) || 'Your friend', ms, friend: true } : null;
}
export const challengeLink = (ms, car) => 'https://moddiy.co.uk/race?t=' + Math.round(ms) + (cleanName(car) ? '&car=' + encodeURIComponent(cleanName(car)) : '');
