// Reads data/moddiy-cars.csv: the list of cars, and which may be shown to the public. The file is the owner's; nothing here
// writes to it, and `release` is only ever read.
import { readFile } from 'node:fs/promises';

export const COLUMNS = ['uid', 'make', 'model', 'start_with', 'release', 'type', 'faces', 'creator', 'sketchfab_url', 'glb_mb', 'credit_line'];
export const CSV_PATH = new URL('../../data/moddiy-cars.csv', import.meta.url);

// quoted fields, doubled quotes and line breaks inside quotes
export function parseCsv(text) {
  const rows = [[]]; let cell = '', quoted = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) { if (c !== '"') cell += c; else if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false; continue; }
    if (c === '"') quoted = true;
    else if (c === ',') { rows.at(-1).push(cell); cell = ''; }
    else if (c === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]); }
    else if (c !== '\r') cell += c;
  }
  if (cell || rows.at(-1).length) rows.at(-1).push(cell); else rows.pop();
  return rows;
}
export const slugify = (s) => String(s).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

// Every row, checked. A mistake in the file stops the run with the line number: guessing what a row meant could put a
// prototype car on the public site.
export function readCars(text) {
  const [head, ...rows] = parseCsv(text), bad = (line, why) => { throw new Error('moddiy-cars.csv line ' + line + ': ' + why); };
  for (const c of COLUMNS) if (!head.includes(c)) bad(1, 'there is no "' + c + '" column');
  const seen = new Set();
  const cars = rows.map((r, i) => {
    const line = i + 2; if (r.length !== head.length) bad(line, 'has ' + r.length + ' columns, not ' + head.length);
    const car = Object.fromEntries(head.map((h, k) => [h, r[k].trim()]));
    if (!/^[0-9a-f]{32}$/.test(car.uid)) bad(line, '"' + car.uid + '" is not a Sketchfab id');
    if (seen.has(car.uid)) bad(line, car.uid + ' is listed twice'); seen.add(car.uid);
    if (!['public', 'prototype'].includes(car.release)) bad(line, 'release must be "public" or "prototype", not "' + car.release + '"');
    if (!car.make || !car.model) bad(line, 'make or model is empty');
    if (!car.sketchfab_url.startsWith('https://sketchfab.com/') || !car.sketchfab_url.includes(car.uid)) bad(line, 'the Sketchfab address does not match the id');
    if (!/CC BY 4\.0|CC Attribution/i.test(car.credit_line)) bad(line, 'the credit line does not name the CC BY licence');
    return { ...car, faces: Number(car.faces) || 0, glb_mb: Number(car.glb_mb) || 0, line };
  });
  // addresses: make and model, with a piece of the id added where two cars would share one
  const names = cars.map((c) => slugify(c.make + ' ' + c.model));
  cars.forEach((c, i) => { c.slug = names.filter((n) => n === names[i]).length > 1 ? names[i] + '-' + c.uid.slice(0, 4) : names[i]; c.name = c.make + ' ' + c.model; });
  return cars;
}
export const loadCars = async (path = CSV_PATH) => readCars(await readFile(path, 'utf8'));

// The order the owner asked for: start_with cars (the Audi A3 is the first in the list), then the other public cars, then the prototypes.
export function inOrder(cars) {
  const rank = (c) => (c.start_with ? 0 : c.release === 'public' ? 1 : 2);
  return [...cars].sort((a, b) => rank(a) - rank(b) || a.line - b.line);
}
