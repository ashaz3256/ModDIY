// Resale guidance (public/resale.json): every studio category has an honest, sourced note.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readModsCatalogue } from '../lib/mods.mjs';
import { checkResale, readResale } from '../lib/resale.mjs';
import { resaleNote, resaleHtml } from '../public/resale.js';

test('every category has a resale note, with reasons and only listed sources', async () => {
  assert.deepEqual(checkResale(readResale(), await readModsCatalogue()), []);
});

test('the checks catch a missing category, an unknown effect and an unsourced figure', async () => {
  const bad = { sources: {}, cats: { front: { effect: 'great', why: 'Adds £500 to any car you put it on, guaranteed for sure.' } }, mods: { nope: { effect: 'adds', why: 'x' } } };
  const problems = checkResale(bad, await readModsCatalogue()).join('\n');
  assert.match(problems, /no resale note for category wheels/);
  assert.match(problems, /cats\.front: effect must be/);
  assert.match(problems, /cats\.front: a figure needs a source/);
  assert.match(problems, /mods\.nope is not a catalogue option/);
});

test('an option note overrides its category, and the page shows the source', () => {
  const r = readResale();
  assert.equal(resaleNote(r, 'wrap', 'wrap_red').effect, 'depends');
  assert.equal(resaleNote(r, 'wrap', 'wrap_white').effect, 'neutral');
  const lowered = resaleNote(r, 'stance', 'lowered');
  assert.equal(lowered.effect, 'reduces');
  const html = resaleHtml(lowered);
  assert.match(html, /Can reduce value/);
  assert.match(html, /carwow\.co\.uk/);
  assert.equal(resaleNote(null, 'stance', 'lowered'), null);
});
