import assert from 'node:assert/strict';
import test from 'node:test';
import { createGuides, publicGuide, readDocument } from '../lib/guides.mjs';
import { createStore } from '../lib/store.mjs';
import { WorkshopError } from '../lib/providers.mjs';
import { fingerprint } from '../lib/sources.mjs';

const product = (extra = {}) => ({
  id: fingerprint('p'),
  car: '2019 Ford Fiesta ST Mk8',
  name: 'Spoiler cap V.1 FO-FI-8-ST-CAP1G',
  manufacturer: 'Maxton Design',
  partNumber: 'FO-FI-8-ST-CAP1G',
  variant: 'Gloss Black',
  method: 'Adhesive tape',
  retailer: 'Maxton',
  url: 'https://www.maxtondesign.co.uk/p',
  contents: ['Spoiler cap'],
  costs: [],
  links: [],
  evidence: '',
  listingCautions: [],
  saved: false,
  fit: { status: 'listed', evidence: 'Fits Fiesta ST Mk8' },
  ...extra,
});
const doc = (lines, extra = {}) => ({
  url: 'https://www.maxtondesign.co.uk/pdf/manual.pdf',
  version: fingerprint(lines.join('|')),
  kind: 'html',
  pages: [{ number: 1, label: 'Fitting', lines }],
  links: [],
  identity: '',
  ...extra,
});
const lines = [
  'Maxton Design FO-FI-8-ST-CAP1G fitting instructions',
  'Wear eye protection.',
  'Use masking tape to mark the position.',
  'Clean the surface with isopropyl alcohol.',
  'Peel the backing and press the cap on for 30 seconds.',
];
const goodModel = {
  match: true,
  complete: true,
  title: 'Spoiler cap fitting',
  identityQuote: 'FO-FI-8-ST-CAP1G',
  cautions: [{ page: 1, from: 2, to: 2 }],
  requirements: [{ label: 'eye protection', group: 'tools', page: 1, from: 2, to: 2 }],
  steps: [
    { title: 'Mark position', page: 1, from: 3, to: 3 },
    { title: 'Clean surface', page: 1, from: 4, to: 4 },
    { title: 'Press cap on', page: 1, from: 5, to: 5 },
  ],
};
function setup(model = goodModel, document = doc(lines)) {
  const calls = { chat: 0, load: [], search: 0 };
  const providers = {
    async chat() {
      calls.chat++;
      return typeof model === 'function' ? model() : structuredClone(model);
    },
    async search() {
      calls.search++;
      return [];
    },
  };
  const store = createStore();
  const guides = createGuides(providers, store, {
    loadDocument: async (url, _p, upload) => {
      calls.load.push(url || 'upload');
      if (document instanceof Error) throw document;
      return document;
    },
  });
  return { guides, calls, store };
}
const withLink = () => product({ links: [{ url: 'https://www.maxtondesign.co.uk/pdf/manual.pdf', label: 'Manual' }] });

test('a linked manual that names the kit becomes an ordered, sourced guide', async () => {
  const { guides } = setup();
  const g = await guides.open(withLink());
  assert.equal(g.available, true);
  assert.deepEqual(g.steps.map((s) => s.title), ['Mark position', 'Clean surface', 'Press cap on']);
  assert.equal(g.steps[0].body, lines[2], 'step text is the original line, not model prose');
  assert.match(g.cautions[0], /Wear eye protection\./);
  assert.ok(g.steps.every((s) => s.sourceUrl && s.reference));
  assert.equal(g.requirements[0].label, 'eye protection');
  assert.equal('sections' in publicGuide(g), false, 'public guide hides internal sections');
});

test('a second open reuses the cached guide without another model call', async () => {
  const { guides, calls } = setup();
  const p = withLink();
  const first = await guides.open(p);
  const chats = calls.chat;
  const second = await guides.open(p);
  assert.equal(second.id, first.id);
  assert.equal(calls.chat, chats);
});

test('a manual that does not name the kit is refused with the exact next step', async () => {
  const other = doc(['Other brand installation', 'Press the cap on.']);
  const { guides, calls } = setup(goodModel, other);
  const g = await guides.open(product(), { url: 'https://www.maxtondesign.co.uk/pdf/manual.pdf' });
  assert.equal(g.available, false);
  assert.match(g.check, /does not identify FO-FI-8-ST-CAP1G/);
  assert.equal(calls.chat, 0, 'no model call is spent on an unrelated manual');
});

test('a model answer that is incomplete, unquoted or out of order never becomes a guide', async () => {
  const cases = {
    notMatch: { match: false, reason: 'Different variant' },
    incomplete: { ...goodModel, complete: false },
    badIdentity: { ...goodModel, identityQuote: 'made up text' },
    noSteps: { ...goodModel, steps: [] },
    outOfOrder: { ...goodModel, steps: [goodModel.steps[1], goodModel.steps[0]] },
    badRange: { ...goodModel, steps: [{ title: 'x', page: 1, from: 3, to: 99 }] },
    badPage: { ...goodModel, steps: [{ title: 'x', page: 7, from: 1, to: 1 }] },
    badCaution: { ...goodModel, cautions: [{ page: 1, from: 9, to: 9 }] },
    shortStep: { ...goodModel, steps: [{ title: 'x', page: 1, from: 1, to: 1 }].map((s) => ({ ...s })) },
  };
  for (const [name, model] of Object.entries(cases)) {
    const d = name === 'shortStep' ? doc(['FO-FI-8-ST-CAP1G', 'ok']) : doc(lines);
    const m = name === 'shortStep' ? { ...model, steps: [{ title: 'x', page: 1, from: 2, to: 2 }] } : model;
    const { guides } = setup(m, d);
    const g = await guides.open(withLink());
    assert.equal(g.available, false, name);
    assert.ok(g.check.length > 10, name);
  }
});

test('unreadable steps are refused rather than shown', async () => {
  const d = doc(['FO-FI-8-ST-CAP1G', 'Press [unreadable] firmly']);
  const { guides } = setup({ ...goodModel, cautions: [], requirements: [], steps: [{ title: 'Press', page: 1, from: 2, to: 2 }] }, d);
  assert.equal((await guides.open(withLink())).available, false);
});

test('a manual that cannot be fetched gives a message, not an exception', async () => {
  const { guides } = setup(goodModel, new WorkshopError(422, 'The source could not be read. Try the retailer’s link or upload the booklet.'));
  const g = await guides.open(withLink());
  assert.equal(g.available, false);
  assert.match(g.check, /could not be read/);
});

test('a provider outage while reading a guide surfaces as the provider error', async () => {
  const err = new WorkshopError(503, 'Groq has reached its rate or usage limit.', 'quota', 'Groq');
  const { guides } = setup(() => {
    throw err;
  });
  await assert.rejects(() => guides.open(withLink()), (e) => e === err);
});

test('a non-public manual link is rejected', async () => {
  const { guides } = setup();
  await assert.rejects(
    () => guides.open(product(), { url: 'http://127.0.0.1/x' }),
    (e) => e.status === 400,
  );
});

test('an unknown guide id belongs to nobody', async () => {
  const { guides } = setup();
  await assert.rejects(() => guides.get('f'.repeat(32), product()), (e) => e.status === 404);
  await assert.rejects(() => guides.open(product(), { guideId: 'f'.repeat(32) }), (e) => e.status === 404);
});

test('requirements adds only tools that a step positively tells the user to use', async () => {
  const body = [
    'FO-FI-8-ST-CAP1G installation',
    'Use masking tape to mark the position.',
    'Do not use a heat gun on the cap.',
    'Clean with isopropyl alcohol is optional.',
  ];
  const model = {
    ...goodModel,
    cautions: [],
    requirements: [],
    steps: [{ title: 'Prepare', page: 1, from: 2, to: 4 }],
  };
  const { guides } = setup(model, doc(body));
  const p = withLink();
  const g = await guides.open(p);
  assert.equal(g.available, true);
  const rows = await guides.requirements(p, g.id);
  const labels = rows.map((r) => r.label);
  assert.ok(labels.includes('Masking tape'));
  assert.equal(rows.find((r) => r.label === 'Masking tape').group, 'extras');
  assert.ok(!labels.includes('Heat gun'), 'a prohibition or an "or" sentence never adds a tool');
  assert.ok(rows.every((r) => r.unitPence === null && r.url));
  assert.deepEqual(await guides.requirements(product({ saved: true })), []);
  assert.deepEqual(await guides.requirements(p, 'e'.repeat(32)), []);
});

test('readDocument refuses an upload that is not a PDF', async () => {
  const html = '<html><body><main><h1>Install</h1></main></body></html>';
  // remoteFile refuses private addresses, so exercise the upload branches directly.
  await assert.rejects(
    () => readDocument('', {}, Buffer.from(html)),
    (e) => e.status === 422 && /PDF booklet or a public HTML/.test(e.message),
  );
});
