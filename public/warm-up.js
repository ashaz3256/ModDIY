// Warm-up timer (/warm-up, docs/WARM_UP.md): how long to sit with the engine running before you set off, and how long to
// drive gently after that. Pure functions, no page and no network, so they run in Node tests too.

export const ENGINES = { petrol: 'Petrol', diesel: 'Diesel', hybrid: 'Hybrid', electric: 'Electric', carb: 'Old petrol with a carburettor' };
export const WEATHER = { freezing: 'Freezing, below 0°C', cold: 'Cold, 0 to 10°C', mild: 'Over 10°C' };
export const TURBO = { yes: 'Yes', no: 'No', unsure: 'Not sure' };
export const PARKED = { cold: 'A few hours or more', warm: 'I drove it in the last hour' };

// Nearly every new petrol car sold here has had fuel injection since catalytic converters became law in 1992.
const LAST_CARB_YEAR = 1992;

// The DVLA's words for the fuel, and the year, as one of ENGINES. null when it says something else.
export function engineFrom(fuel, year) {
  const f = String(fuel || '').toUpperCase();
  if (/HYBRID/.test(f)) return 'hybrid';
  if (/^ELECTRIC/.test(f)) return 'electric';
  if (/DIESEL|HEAVY OIL/.test(f)) return 'diesel';
  if (/PETROL|GAS/.test(f)) return year && year <= LAST_CARB_YEAR ? 'carb' : 'petrol';
  return null;
}

// What a typed name gives away: { engine, turbo }, each only when the name says so. People can change both.
export function readName(name) {
  const s = ' ' + String(name || '').toLowerCase().replace(/[^a-z0-9.\- ]/g, ' ') + ' ', has = (words) => new RegExp('[ ](' + words + ')[ ]').test(s), out = {};
  const year = Number(/ (19[3-9]\d) /.exec(s)?.[1]) || 0;
  if (has('hybrid|phev|hev|prius|gte')) out.engine = 'hybrid';
  else if (has('electric|ev|leaf|zoe|tesla|model [3sxy]|ioniq 5|ioniq 6|ev[3469]|id\\.? ?[3457]|e-tron|taycan|i3|mg4|mg5|polestar|born|e-208|e-2008')) out.engine = 'electric';
  else if (has('diesel|tdi|sdi|hdi|bluehdi|dci|cdti|tdci|cdi|crdi|jtd|multijet|ecoblue|d-4d|d4d|[1-7]\\d\\dd')) out.engine = 'diesel';
  else if (year && year <= LAST_CARB_YEAR) out.engine = 'carb';
  if (has('turbo|tsi|tfsi|ecoboost|t-gdi|thp|tce')) out.turbo = 'yes';
  return out;
}

export const weatherFor = (date) => ([10, 11, 0, 1, 2].includes(date.getMonth()) ? 'cold' : 'mild');

// The temperature outside as one of WEATHER
export const weatherAt = (celsius) => (celsius <= 0 ? 'freezing' : celsius <= 10 ? 'cold' : 'mild');

// The answer. sit: seconds with the engine running, parked. gentle: minutes of easy driving after that. revs: a rule of thumb.
// Where the numbers come from, and which are our own estimate: docs/WARM_UP.md.
const SIT = { mild: 30, cold: 30, freezing: 60 }, SIT_CARB = { mild: 120, cold: 150, freezing: 180 };
const GENTLE = { mild: 5, cold: 7, freezing: 10 }, GENTLE_SLOW = { mild: 8, cold: 10, freezing: 12 };
// book: what this car's handbook says (handbookFor in warm-up-cars.js). It decides the sitting time, except for old carburettor cars.
export function plan({ engine = 'petrol', turbo = 'unsure', weather = 'cold', parked = 'cold', book = null } = {}) {
  if (engine === 'electric') return { sit: 0, gentle: 0, revs: null };
  // a diesel warms slowly, and one with an unknown turbo gets the careful answer
  const slow = engine === 'diesel' || (engine !== 'carb' && turbo !== 'no'), warm = parked === 'warm';
  const sit = engine === 'hybrid' ? 0 : engine === 'carb' ? (warm ? 30 : SIT_CARB[weather]) : warm ? 10 : book ? (weather === 'freezing' ? book.freezing : book.sit) : SIT[weather];
  return { sit, gentle: warm ? 3 : (slow ? GENTLE_SLOW : GENTLE)[weather], revs: engine === 'diesel' ? 2000 : 3000 };
}

export const words = (seconds) => {
  if (seconds < 60) return seconds + ' seconds';
  const m = Math.floor(seconds / 60), s = seconds % 60;
  return m + (m === 1 ? ' minute' : ' minutes') + (s ? ' ' + s + ' seconds' : '');
};
export const clock = (seconds) => { const s = Math.max(0, Math.ceil(seconds)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

// Where a run has got to. run: { sit (seconds), gentle (minutes), started, setOff } with times in ms, setOff null until they
// say they are leaving. Worked out from the clock, not counted, so a locked phone or a reload does not lose time.
export function stageAt(run, now) {
  if (run.setOff == null) {
    const gone = Math.max(0, (now - run.started) / 1000), left = run.sit - gone;
    return left > 0 ? { stage: 'sit', left, done: gone / run.sit } : { stage: 'ready', over: -left, done: 1 };
  }
  const total = run.gentle * 60, left = total - Math.max(0, (now - run.setOff) / 1000);
  return left > 0 ? { stage: 'gentle', left, done: 1 - left / total } : { stage: 'warm', done: 1 };
}

// Things worth saying for this car, most useful first
export function tips({ engine = 'petrol', turbo = 'unsure', weather = 'cold', parked = 'cold' } = {}) {
  const t = [];
  if (engine === 'electric') {
    t.push('There is no engine oil to warm, so you can set off straight away.');
    if (weather !== 'mild') t.push('Heat the cabin while it is still plugged in. That uses the mains, not your range.', 'A cold battery can mean less power and weaker regenerative braking for the first few miles.');
  } else {
    if (engine === 'diesel') t.push('Wait for the orange coil light to go out before you start it.');
    if (engine === 'hybrid') t.push('The engine starts itself when it is needed, so there is nothing to sit and wait for. It may cut in cold, so go easy on the accelerator.');
    if (engine === 'carb') t.push('Push the choke in bit by bit as it warms, as soon as it will idle without it.');
    t.push('Don’t rev it while you are parked. Driving gently warms the oil faster than sitting still.');
    if (parked === 'cold') t.push('The temperature gauge shows the coolant, not the oil. The oil takes longer, so give it a few more minutes after the needle settles.');
    if (turbo === 'yes' || engine === 'diesel') t.push('A turbo relies on the engine’s oil, so stay off full throttle until the time is up.');
  }
  if (weather === 'freezing') t.push('Clear every window before you move, even if the engine was ready long ago. A scraper and de-icer are quicker than the heater.');
  return t;
}
