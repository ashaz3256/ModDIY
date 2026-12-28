// "Ask about this step" on the DIY install guides (/guides/<key>, docs/INSTALL_GUIDES.md).
// POST /api/guide-help { guide, step, question, car } -> { answer, mode }
// The model answers only from the guide (steps, warnings, MOT and legal lines, sources) and the notes we hold for the
// driver's car. It never turns a fitter job into a DIY job, never helps with an illegal mod and never invents torque
// figures, part numbers or prices. When no model is reachable, the page gets the step and the guide's own warning.
import { GUIDES, guideByKey, legalFor, advise, stepOf, GUIDE_SOURCES } from '../public/install-guides.js';
import { CARS } from './ideas.mjs';
import { CAR_NOTES } from './ideas-car-notes.mjs';

const MAX_QUESTION = 600;

export const HELP_RULES = [
  'You are the ModDIY helper on a UK DIY car mod install guide. Answer the driver\'s question in plain UK English, in at most 120 words, as plain text without Markdown.',
  'Use only the supplied guide, its MOT and legal lines, and the supplied notes for the driver\'s car. If they do not answer the question, say what to check instead: the instructions that came with the part, the car\'s handbook, or a fitter.',
  'Never give torque figures, part numbers, fuse numbers or prices. Tell the driver where to find them (handbook, the part\'s instructions) instead.',
  'If guide.level is "fitter", or the guide is safety-critical and the driver has never done car work, do not explain how to do the job yourself. Explain why it is a fitter job and suggest the "Get this fitted near me" button.',
  'Never help with anything illegal on UK roads: front window or windscreen tint beyond the legal limit, LED or HID headlight bulbs that are not approved LEDr bulbs, louder exhausts, show plates on the road, or covering lights or plates.',
  'Safety first: never suggest working under a car held up only by a jack, and say to stop and ask a fitter when something does not look like the guide.',
  'Questions that are not about this guide or the driver\'s car: say briefly that you can only help with this guide.',
].join(' ');

// The car the driver typed, matched to one of the cars we hold notes for (lib/ideas.mjs CARS), or null.
export function matchCar(text) {
  const t = String(text || '').toLowerCase().replace(/\s+/g, ' ');
  if (!t) return null;
  return CARS.find((c) => [c.name, c.short, c.finder].some((n) => t.includes(n.toLowerCase()))) || null;
}

// What the model sees. Exported for the tests.
export function helpPayload(guide, { step = null, question, car = '', experience = 'none' }) {
  const s = Number.isInteger(step) && guide.steps[step] ? step : null;
  const legal = legalFor(guide);
  const known = matchCar(car);
  const notes = known ? CAR_NOTES[known.slug] : null;
  return {
    guide: {
      name: guide.name, level: guide.level, safetyCritical: !!guide.safety, time: guide.time, what: guide.what,
      advice: advise(guide, experience),
      warning: guide.warn || null,
      tools: guide.tools,
      steps: guide.steps.map((x, i) => (i + 1) + '. ' + stepOf(x).t),
      tips: guide.tips || [],
      mot: legal.mot, law: legal.law, insurance: legal.insurerNote,
      basedOn: (guide.based || []).map((id) => GUIDE_SOURCES[id].name),
    },
    car: { typed: String(car || '').slice(0, 80), known: known ? known.name : null,
      wheels: notes ? notes.wheels.pcd + ', ' + notes.wheels.bore + ' centre bore, ' + notes.wheels.thread : null,
      bodies: known ? known.bodies : null,
      notes: notes ? notes.notes.map((n) => n.title + ': ' + n.text) : [] },
    askingAboutStep: s === null ? null : (s + 1) + '. ' + stepOf(guide.steps[s]).t,
    question,
  };
}

// The answer when no model is reachable: the step and the guide's warning, in the guide's own words.
export function fallbackAnswer(guide, step) {
  const s = Number.isInteger(step) && guide.steps[step] ? stepOf(guide.steps[step]).t : '';
  const parts = [];
  if (guide.level === 'fitter') parts.push('This is a fitter job. ' + (guide.warn || ''));
  else if (s) parts.push('This step says: ' + s);
  parts.push('Check the instructions that came with your part and your car\'s handbook. If it does not look like the guide, stop and ask a fitter.');
  return parts.join(' ').trim();
}

// The route. limit(req, action, n, windowSec) is the site's rate limiter (lib/site/routes.mjs).
export function createGuideHelpApi({ providers, limit }) {
  return async function handle(req, res, u, { json, readBody }) {
    if (u.pathname !== '/api/guide-help') return false;
    if (req.method !== 'POST') return json(res, 405, { error: 'Method unavailable.' }), true;
    const b = await readBody(req, 4000);
    const guide = guideByKey(String(b.guide || ''));
    const question = String(b.question || '').replace(/\s+/g, ' ').trim();
    if (!guide) return json(res, 404, { error: 'Unknown guide.' }), true;
    if (question.length < 3 || question.length > MAX_QUESTION) return json(res, 400, { error: 'Ask a question of up to ' + MAX_QUESTION + ' characters.' }), true;
    await limit(req, 'guide-help', 20, 3600);
    await limit(req, 'guide-help-site', 500, 86400, 'all');
    const step = Number.isInteger(b.step) ? b.step : null;
    const payload = helpPayload(guide, { step, question, car: b.car, experience: b.experience });
    try {
      const answer = String(await providers.chat(HELP_RULES, payload, { tokens: 400 })).trim();
      if (!answer) throw Object.assign(new Error('empty'), { provider: 'model' });
      return json(res, 200, { answer: answer.slice(0, 1500), mode: 'ai' }), true;
    } catch (e) {
      if (!e.provider) throw e;
      return json(res, 200, { answer: fallbackAnswer(guide, step), mode: 'guide' }), true;
    }
  };
}

export { GUIDES };
