// Which of our exact 3D models (public/models/cars.json) a typed car name means, or null for a stand-in shape.
// A year or generation that rules the model out always wins, so a Golf Mk7 is never shown as a Mk6.
const year = (t) => Number((/\b(19[5-9]\d|20[0-4]\d)\b/.exec(t) || [])[1]) || null;
const within = (y, from, to) => !y || (y >= from && y <= to);

export function exactModel(name) {
  const t = String(name || '').toLowerCase(), y = year(t);
  const gen = (/\b(?:mk|mark)\s?\.?(\d|viii|vii|vi|iv|v|i{1,3})(?:\.5)?\b/.exec(t) || [])[1];
  if (/\bgolf\b/.test(t) && !/\b(estate|variant|cabrio\w*|plus|sv|sportsvan)\b/.test(t))
    return (!gen || gen === '6' || gen === 'vi') && within(y, 2008, 2013) ? 'vw-golf-mk6' : null;
  if (/\bfiesta\b/.test(t) && !/\bvan\b/.test(t))
    return (!gen || gen === '7' || gen === 'vii') && within(y, 2008, 2017) ? 'ford-fiesta-mk7' : null;
  if (/\ba3\b/.test(t) && /\b(saloon|sedan)\b/.test(t))
    return /\b8y\b/.test(t) || (y && y >= 2020) ? 'audi-a3-8y' : null;
  if (/\bcivic\b/.test(t))
    return /\bek9\b/.test(t) || (/\btype[ -]?r\b/.test(t) && y && within(y, 1997, 2000)) ? 'honda-civic-ek9' : null;
  return null;
}
