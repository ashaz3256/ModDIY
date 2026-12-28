// Small decisions for the car library, kept apart from the pages so they can be tested without a browser.

// Which version of a car this device should load. The small one for phones and small tablets, for anyone saving data or on a
// slow connection, and for devices with little memory
export function versionFor({ width = 1280, height = 800, coarse = false, saveData = false, connection = '', memory = 8 } = {}) {
  if (saveData || /(^|-)2g$|^3g$/.test(connection) || memory <= 4) return 'mobile';
  return coarse && Math.min(width, height) <= 820 ? 'mobile' : 'high';
}
export const deviceNow = (w = window) => ({ width: w.innerWidth, height: w.innerHeight, coarse: w.matchMedia('(pointer: coarse)').matches, saveData: !!w.navigator.connection?.saveData, connection: w.navigator.connection?.effectiveType || '', memory: w.navigator.deviceMemory || 8 });

const plain = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/\bvw\b/g, 'volkswagen').replace(/\bmerc\b/g, 'mercedes').replace(/[^a-z0-9]+/g, ' ').trim();
// every word typed has to be in the car's name: "a3 21" finds "Audi A3 2021"
export function matches(car, { text = '', make = '', type = '' } = {}) {
  if ((make && car.make !== make) || (type && car.type !== type)) return false;
  const name = plain(car.name), tight = name.replace(/ /g, ''); return plain(text).split(' ').every((w) => name.includes(w) || tight.includes(w));   // tight: "rx7" finds "RX-7"
}
// "Ford Fiesta ST" -> { make: 'Ford', model: 'Fiesta ST' }, to start the request form off. known: makes with two words
const TWO = /^(land rover|alfa romeo|aston martin|rolls royce)\b/i;
export function splitName(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 100), two = TWO.exec(t), make = two ? two[0] : t.split(' ')[0] || '';
  return { make, model: t.slice(make.length).trim() };
}
export const requestLink = (text) => { const { make, model } = splitName(text), q = new URLSearchParams(); if (make) q.set('make', make); if (model) q.set('model', model); return '/request-car' + (q.size ? '?' + q : ''); };
// The owner's credit line, "Title" (address) by Maker, licensed under CC BY 4.0 (address), as pieces of text and links
export function creditParts(line, sources = []) {
  const m = /^"(.+)" \((https:\/\/\S+)\) by (.+), licensed under (.+?) \((https:\/\/[^\s)]+)\)\.?$/.exec(line), more = sources.map((s) => ` ${s.why} ${s.name}.`).join('');
  if (!m) return [{ text: line + more }];
  return [{ text: '“' }, { text: m[1], href: m[2] }, { text: '” by ' + m[3] + ', licensed under ' }, { text: m[4], href: m[5] }, { text: '.' + more }];
}
export const rideText = (mm) => (mm ? `${Math.abs(mm)} mm ${mm < 0 ? 'lower' : 'higher'}` : 'Standard');
