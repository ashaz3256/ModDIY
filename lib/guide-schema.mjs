// Validation for the two places fitting guidance is stored. Each function returns a list of plain-English problems;
// an empty list means the data is sound. No dependencies, so it also runs in the test suite and in a pre-deploy check.
//
//  validateGuidesFile   public/guides.json   words for the studio's guide panel (steps need a named source)
//  validateCatalogueGuide  data/catalogue.json kits[].guide   the saved kit's step-by-step guide (every step needs
//                          its manufacturer source text, page and, if it has one, an existing diagram)

import { existsSync } from 'node:fs';
import { join } from 'node:path';

const isText = (v, min = 1) => typeof v === 'string' && v.trim().length >= min;
const isPage = (v) => Number.isInteger(v) && v >= 1 && v <= 9999;
const isObject = (v) => v && typeof v === 'object' && !Array.isArray(v);

export function httpsUrl(value) {
  if (!isText(value)) return false;
  try {
    const u = new URL(value);
    const host = u.hostname.toLowerCase();
    return (
      u.protocol === 'https:' &&
      host.includes('.') &&
      !/^(?:localhost|127\.|10\.|192\.168\.|169\.254\.)/.test(host) &&
      !/\.(?:local|internal|test|invalid)$/.test(host) &&
      !u.username &&
      !u.password
    );
  } catch {
    return false;
  }
}

function checkSource(source, where, problems) {
  if (!isObject(source)) return problems.push(where + ': a source with a name and link is required');
  if (!isText(source.name, 3)) problems.push(where + ': the source needs a name');
  if (!httpsUrl(source.url)) problems.push(where + ': the source link must be a public https address');
}

function checkEntry(entry, where, problems, { isMod }) {
  if (!isObject(entry)) return problems.push(where + ': must be an object');
  if ('what' in entry && !isText(entry.what, 8)) problems.push(where + ': "what" must be a sentence');
  if ('kit' in entry) {
    const kit = entry.kit;
    if (!isObject(kit)) problems.push(where + ': "kit" must be an object');
    else {
      if (!isText(kit.name, 3)) problems.push(where + ': the kit needs a name');
      if (!httpsUrl(kit.url)) problems.push(where + ': the kit link must be a public https address');
      if (kit.price != null && !/^£\d{1,5}(?:\.\d{2})?$/.test(String(kit.price)))
        problems.push(where + ': the kit price must look like £12.50 (a real, quoted price)');
    }
  }
  // The rule written into guides.json itself: steps are shown only with a source, and every step comes from it.
  const hasSteps = 'steps' in entry,
    hasSource = 'source' in entry;
  if (hasSteps) {
    if (!Array.isArray(entry.steps) || !entry.steps.length)
      problems.push(where + ': "steps" must be a non-empty list');
    else
      entry.steps.forEach((s, i) => {
        if (!isText(s, 10)) problems.push(where + ': step ' + (i + 1) + ' must be a sentence');
      });
    if (!hasSource) problems.push(where + ': steps are listed but no source is given, so none could be shown');
  }
  if (hasSource) {
    checkSource(entry.source, where + ' source', problems);
    if (!hasSteps && isMod) problems.push(where + ': a source is given but there are no steps from it');
  }
}

export function validateGuidesFile(data) {
  const problems = [];
  if (!isObject(data)) return ['guides.json must be a JSON object'];
  if (!isObject(data.cats)) problems.push('"cats" must be an object');
  if (!isObject(data.mods)) problems.push('"mods" must be an object');
  for (const [id, entry] of Object.entries(data.cats || {}))
    checkEntry(entry, 'cats.' + id, problems, { isMod: false });
  for (const [code, entry] of Object.entries(data.mods || {}))
    checkEntry(entry, 'mods.' + code, problems, { isMod: true });
  return problems;
}

export function validateCatalogueGuide(guide, { publicDir } = {}) {
  const problems = [];
  if (!isObject(guide)) return ['the kit has no guide object'];
  const matched = guide.status === 'matched';
  if (!matched) {
    if (!isText(guide.check ?? '', 0)) problems.push('an unmatched guide must explain what to check');
    return problems;
  }
  if (!isText(guide.title, 5)) problems.push('the guide needs a title');
  if (!isText(guide.publisher, 2)) problems.push('the guide needs a publisher');
  if (!httpsUrl(guide.url)) problems.push('the guide source link must be a public https address');
  if (!isPage(guide.referencePage)) problems.push('referencePage must be a page number');
  if (!isPage(guide.suitabilityPage)) problems.push('suitabilityPage must be a page number');
  if (!isText(guide.suitability, 10)) problems.push('the guide needs its suitability wording');
  if (!isText(guide.finalCheck, 10)) problems.push('the guide needs its final check');
  const notes = Array.isArray(guide.sourceNotes) ? guide.sourceNotes : [];
  if (!notes.length) problems.push('sourceNotes (the manufacturer text each step is built from) is missing');
  notes.forEach((n, i) => {
    if (!isPage(n?.page)) problems.push('sourceNotes[' + i + '] needs a page number');
    if (!isText(n?.text, 8)) problems.push('sourceNotes[' + i + '] needs the source text');
  });
  const diagrams = isObject(guide.diagrams) ? guide.diagrams : {};
  for (const [key, d] of Object.entries(diagrams)) {
    if (!isText(d?.image) || !d.image.startsWith('/')) problems.push('diagram ' + key + ': needs an image path starting with /');
    else if (publicDir && !existsSync(join(publicDir, '.' + d.image)))
      problems.push('diagram ' + key + ': image file ' + d.image + ' does not exist');
    if (!isText(d?.alt, 20)) problems.push('diagram ' + key + ': needs descriptive alt text');
    if (!isText(d?.title)) problems.push('diagram ' + key + ': needs a title');
    if (!isPage(d?.page)) problems.push('diagram ' + key + ': needs the booklet page');
  }
  const steps = Array.isArray(guide.steps) ? guide.steps : [];
  if (!steps.length) problems.push('the guide has no steps');
  const ids = new Set();
  let lastPage = 0;
  steps.forEach((s, i) => {
    const where = 'step ' + (i + 1) + (s?.id ? ' (' + s.id + ')' : '');
    if (!isText(s?.id) || !/^[a-z0-9-]+$/.test(s.id)) problems.push(where + ': needs a simple id');
    else if (ids.has(s.id)) problems.push(where + ': duplicate id');
    else ids.add(s.id);
    if (!isText(s?.title)) problems.push(where + ': needs a title');
    if (!isText(s?.body, 10)) problems.push(where + ': needs the action text');
    if (!isText(s?.reference, 3)) problems.push(where + ': needs a reference such as "Page 12"');
    if (!isPage(s?.page)) problems.push(where + ': needs the booklet page it comes from (the source)');
    else {
      if (s.page < lastPage) problems.push(where + ': is out of order (page ' + s.page + ' after page ' + lastPage + ')');
      lastPage = Math.max(lastPage, s.page);
      if (!notes.some((n) => n.page === s.page))
        problems.push(where + ': page ' + s.page + ' has no source note, so the step cannot be traced to the booklet');
    }
    if (s?.diagram != null && !diagrams[s.diagram]) problems.push(where + ': points at an unknown diagram "' + s.diagram + '"');
  });
  (Array.isArray(guide.helpTopics) ? guide.helpTopics : []).forEach((t, i) => {
    if (!Array.isArray(t?.mentions) || !t.mentions.length || !t.mentions.every((m) => isText(m) && m === m.toLowerCase()))
      problems.push('helpTopics[' + i + ']: mentions must be a list of lowercase words');
    if (!isText(t?.answer, 10)) problems.push('helpTopics[' + i + ']: needs an answer');
    if (!isPage(t?.page)) problems.push('helpTopics[' + i + ']: needs the booklet page');
  });
  return problems;
}

export function validateCatalogue(catalogue, options) {
  const problems = [];
  for (const kit of catalogue?.kits || [])
    for (const p of validateCatalogueGuide(kit.guide, options)) problems.push((kit.id || 'kit') + ': ' + p);
  return problems;
}
