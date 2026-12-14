// The mods catalogue: one JSON file (data/mods-catalogue.json) that the studio, the preview prompts and the finder
// can all read. See docs/MODS_CATALOGUE.md. This module loads it, checks it, and returns the shapes each reader
// already uses, so each can switch over without changing its own logic.

import { readFile } from 'node:fs/promises';

let cached;
export function readModsCatalogue() {
  cached ||= readFile(new URL('../data/mods-catalogue.json', import.meta.url), 'utf8').then(JSON.parse);
  return cached;
}

const text = (v, min = 1) => typeof v === 'string' && v.trim().length >= min;

export function validateModsCatalogue(data) {
  const problems = [];
  if (!data || typeof data !== 'object' || !Array.isArray(data.categories)) return ['categories must be a list'];
  if (data.version !== 1) problems.push('version must be 1');
  const keys = new Set(),
    ids = new Set();
  for (const c of data.categories) {
    const where = 'category ' + (c?.id ?? '?');
    if (!/^[a-z][a-z0-9]*$/.test(c?.id || '')) problems.push(where + ': id must be lowercase letters and digits');
    else if (ids.has(c.id)) problems.push(where + ': duplicate id');
    else ids.add(c.id);
    if (!text(c?.label)) problems.push(where + ': needs a label');
    if (!/^z-[a-z]+$/.test(c?.zone?.class || '') || !text(c?.zone?.label))
      problems.push(where + ': zone needs a class like z-amb and a label');
    if ('legal' in (c || {}) && !text(c.legal, 20)) problems.push(where + ': legal note must be a sentence');
    if (!Array.isArray(c?.options) || !c.options.length) {
      problems.push(where + ': needs at least one option');
      continue;
    }
    for (const o of c.options) {
      const at = where + ' option ' + (o?.key ?? '?');
      if (!/^[a-z][a-z0-9_]*$/.test(o?.key || '')) problems.push(at + ': key must be lowercase with underscores');
      else if (keys.has(o.key)) problems.push(at + ': duplicate key');
      else keys.add(o.key);
      if (!text(o?.label)) problems.push(at + ': needs a label');
      if (!text(o?.note)) problems.push(at + ': needs a short note');
      if (!/^#[0-9a-f]{3,8}$/i.test(o?.swatch || '')) problems.push(at + ': swatch must be a hex colour');
      if (!text(o?.finderPhrase, 6) || o.finderPhrase.trim().split(/\s+/).length < 2)
        problems.push(at + ': needs a finderPhrase of at least two words (what the parts finder searches)');
      if (o?.preview) {
        if (!['ext', 'int'].includes(o.preview.side)) problems.push(at + ': preview side must be ext or int');
        if (!text(o.preview.text, 20)) problems.push(at + ': preview text must be a sentence');
        if (/\b(?:nike|bmw|audi|volkswagen|vw|ford|brembo|bbs|oz racing)\b/i.test(o.preview.text))
          problems.push(at + ': preview prompts describe the type of mod, never a brand');
      }
    }
  }
  return problems;
}

export function allOptions(data) {
  return data.categories.flatMap((c) => c.options.map((o) => ({ ...o, category: c.id })));
}
export function optionByKey(data, key) {
  return allOptions(data).find((o) => o.key === key) || null;
}
// { key: { side, text } } for every option that has a render prompt: the shape of MODS in lib/studio/preview.js.
export function previewPrompts(data) {
  return Object.fromEntries(allOptions(data).filter((o) => o.preview).map((o) => [o.key, { ...o.preview }]));
}
// The shape of CATS in public/studio.html (categories shown in the studio).
export function studioCategories(data) {
  return data.categories
    .filter((c) => c.studio !== false)
    .map((c) => ({
      id: c.id,
      label: c.label,
      ...(c.live ? { live: true } : {}),
      ...(c.any ? { any: true } : {}),
      zone: [c.zone.class, c.zone.label],
      ...(c.legal ? { law: c.legal } : {}),
      opts: c.options.map((o) => [o.key, o.label, o.note, o.swatch]),
    }));
}
// Build-sheet entries for the finder: [{ mod: 'gloss black alloy wheels' }], in the order given. Unknown keys are
// reported, never guessed.
export function finderMods(data, keys) {
  const found = [],
    unknown = [];
  for (const key of [...new Set(keys || [])]) {
    const o = optionByKey(data, key);
    if (o) found.push({ mod: o.finderPhrase, key });
    else unknown.push(key);
  }
  return { mods: found, unknown };
}
// The legal or safety note for each distinct category of the chosen keys.
export function legalNotes(data, keys) {
  const notes = [];
  for (const c of data.categories)
    if (c.legal && c.options.some((o) => (keys || []).includes(o.key))) notes.push({ category: c.id, note: c.legal });
  return notes;
}
