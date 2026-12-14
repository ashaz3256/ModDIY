// Scoring for the scan eval (scripts/scan-eval.mjs): compare a scan's build with the right answers for that car.
import { deltaE2000, fromHex, srgbToLab } from './colour.mjs';
import { CONFIRM_BELOW } from '../../public/scan/confirm.js';

// A field counts as right within these tolerances.
export const TOLERANCE = { paintDeltaE: 5, wheelDeltaE: 10, rideMm: 15 };
// USD per million tokens (input, output). Claude prices from the Claude API docs (cached 2026-11). Groq models are
// priced per model on groq.com; unknown models are reported as unknown rather than guessed.
export const PRICES = {
  'claude-opus-5-5': [4, 20],
  'claude-sonnet-5-5': [2, 10],
  'claude-haiku-5-5': [0.1, 0.5],
  'claude-fable-5-2': [8, 40],
};
export const FIELD_ORDER = ['car', 'paint.hex', 'paint.finish', 'wheels.style', 'wheels.hex', 'rideOffsetMm', 'variants.frontBumper', 'tint.rear', 'mods'];
// which confidence key covers each scored field
const CONF = { car: 'car', 'paint.hex': 'paint', 'paint.finish': 'paint', 'wheels.style': 'wheels', 'wheels.hex': 'wheels', rideOffsetMm: 'rideOffsetMm', 'variants.frontBumper': 'variants', 'tint.rear': 'tint', mods: 'mods' };

const get = (o, path) => path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), o);
const dE = (a, b) => {
  const x = fromHex(a), y = fromHex(b);
  return x && y ? deltaE2000(srgbToLab(x), srgbToLab(y)) : null;
};

export function costOf(usage = []) {
  let usd = 0, known = true;
  for (const u of usage) {
    const p = PRICES[String(u.model || '').replace(/-\d{8}$/, '')];
    if (!p) { known = false; continue; }
    usd += ((u.input_tokens || 0) * p[0] + (u.output_tokens || 0) * p[1]) / 1e6;
  }
  return { usd: +usd.toFixed(4), known: known && usage.length > 0 };
}

// One set: { set, build, answer, ms, usage } -> per-field results.
export function scoreSet({ set, build, answer, ms, usage }) {
  const fields = {};
  for (const f of FIELD_ORDER) {
    const want = get(answer, f);
    if (want === undefined) continue; // not in the answers for this car
    const got = get(build, f);
    let ok, error = null;
    if (f === 'paint.hex' || f === 'wheels.hex') {
      error = dE(got, want);
      ok = error !== null && error <= (f === 'paint.hex' ? TOLERANCE.paintDeltaE : TOLERANCE.wheelDeltaE);
    } else if (f === 'rideOffsetMm') {
      error = Number.isFinite(got) ? Math.abs(got - want) : null;
      ok = error !== null && error <= TOLERANCE.rideMm;
    } else if (f === 'mods') {
      ok = Array.isArray(got) && got.length === want.length && want.every((m) => got.includes(m));
    } else ok = got === want;
    const confidence = build?.confidence?.[CONF[f]];
    fields[f] = { ok, got: got ?? null, want, error: error === null ? null : +error.toFixed(1), flagged: !(confidence >= CONFIRM_BELOW) };
  }
  return { set, fields, ms, cost: costOf(usage) };
}

export function summarise(results) {
  const rows = FIELD_ORDER.map((f) => {
    const scored = results.filter((r) => r.fields[f]);
    const right = scored.filter((r) => r.fields[f].ok).length;
    const wrong = scored.filter((r) => !r.fields[f].ok);
    const errors = scored.map((r) => r.fields[f].error).filter((e) => e !== null);
    return {
      field: f,
      n: scored.length,
      right,
      accuracy: scored.length ? right / scored.length : null,
      meanError: errors.length ? errors.reduce((a, b) => a + b, 0) / errors.length : null,
      wrongFlagged: wrong.length ? wrong.filter((r) => r.fields[f].flagged).length / wrong.length : null,
    };
  });
  const times = results.map((r) => r.ms).filter(Number.isFinite);
  const costs = results.map((r) => r.cost);
  return {
    rows,
    sets: results.length,
    meanMs: times.length ? times.reduce((a, b) => a + b, 0) / times.length : null,
    meanCostUsd: costs.length ? costs.reduce((a, c) => a + c.usd, 0) / costs.length : null,
    costKnown: costs.length > 0 && costs.every((c) => c.known),
  };
}

const pct = (v) => (v === null ? '–' : Math.round(v * 100) + '%');
const num = (v, d = 1) => (v === null || v === undefined ? '–' : v.toFixed(d));

export function renderMarkdown(summary, results, { date, mode, calls, maxCalls, note = '' }) {
  const lines = [
    '# Scan eval',
    '',
    `Run ${date}, mode: **${mode}**, model calls this run: ${calls} (cap ${maxCalls}). Photo sets scored: ${summary.sets}.`,
    'Made by `node scripts/scan-eval.mjs' + (mode === 'dry' ? ' --dry' : '') + '`. Photos stay in `../test-scans/` and are never committed.',
    '',
  ];
  if (note) lines.push(note, '');
  if (!summary.sets) return lines.join('\n') + '\n';
  lines.push(
    `Tolerances: paint within ΔE2000 ${TOLERANCE.paintDeltaE}, wheel colour within ΔE2000 ${TOLERANCE.wheelDeltaE}, ride height within ${TOLERANCE.rideMm} mm.`,
    '"Wrong but flagged" is the share of wrong answers the confirm screen would have asked the user to check (confidence under 0.6).',
    '',
    '| Field | Accuracy | Right / scored | Mean error | Wrong but flagged |',
    '| --- | --- | --- | --- | --- |',
    ...summary.rows.map((r) => `| ${r.field} | ${pct(r.accuracy)} | ${r.right} / ${r.n} | ${r.field === 'paint.hex' || r.field === 'wheels.hex' ? num(r.meanError) + ' ΔE' : r.field === 'rideOffsetMm' ? num(r.meanError, 0) + ' mm' : '–'} | ${pct(r.wrongFlagged)} |`),
    '',
    `Time per scan: ${summary.meanMs === null ? '–' : (summary.meanMs / 1000).toFixed(1) + ' s'} (model call plus pixel analysis; cached calls in dry mode are near zero).`,
    `Estimated cost per scan: ${summary.costKnown ? '$' + summary.meanCostUsd.toFixed(4) : 'unknown for this model (see PRICES in lib/scan/eval.mjs)'}.`,
    '',
    '| Set | Car | Paint ΔE | Ride error | Wrong fields | Time | Cost |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...results.map((r) => {
      const wrong = Object.entries(r.fields).filter(([, v]) => !v.ok).map(([k]) => k);
      return `| ${r.set} | ${r.fields.car ? (r.fields.car.ok ? 'right' : 'wrong') : '–'} | ${num(r.fields['paint.hex']?.error)} | ${r.fields.rideOffsetMm?.error ?? '–'} | ${wrong.join(', ') || 'none'} | ${(r.ms / 1000).toFixed(1)} s | ${r.cost.known ? '$' + r.cost.usd.toFixed(4) : '?'} |`;
    }),
    '',
  );
  return lines.join('\n') + '\n';
}
