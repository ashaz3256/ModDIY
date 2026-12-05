// Shared viewer → finder contract. Keep each modification separate and ordered.
export function normaliseMods(items) {
  if (!Array.isArray(items) || items.length > 32) throw new Error('Choose up to 32 modifications.');
  const seen = new Set();
  return items
    .map((item) => {
      const mod = typeof item === 'string' ? item : item?.mod;
      if (typeof mod !== 'string' || !mod.trim() || mod.trim().length > 180)
        throw new Error('Each modification needs a description of up to 180 characters.');
      return { mod: mod.trim(), fitterOnly: item?.fitterOnly === true };
    })
    .filter((item) => {
      const key = item.mod.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
export function buildUrl(car, items) {
  return '/build?' + new URLSearchParams({ car, mods: JSON.stringify(normaliseMods(items)) });
}
export function readBuildMods(params) {
  if (params.has('mods')) {
    try {
      return normaliseMods(JSON.parse(params.get('mods')));
    } catch {
      throw new Error(
        'This build link has an invalid modification list. Reopen it from the Studio.',
      );
    }
  }
  return params.getAll('mod').length > 1 ? normaliseMods(params.getAll('mod')) : null;
}

// Commas, new lines and + separate parts; keep phrases such as "front and rear spoiler" intact.
export function parseModText(text, previous = []) {
  const part =
    /spoiler|mirror|wheel|splitter|skirt|diffuser|wrap|roof|seat|stitch|ambient|dash|headlight|suspension|tint|trim|exhaust|bumper/i;
  const names = String(text)
    .split(/\r?\n|;|(?<!\d),|,(?!\d)|\s+\+\s+/)
    .flatMap((value) => {
      const halves = value.split(/\s+and\s+/i);
      return halves.length > 1 && halves.every((s) => part.test(s)) ? halves : [value];
    })
    .map((s) => s.trim())
    .filter(Boolean);
  return normaliseMods(
    names.map((mod) => ({
      mod,
      fitterOnly:
        previous.find((m) => m.mod.toLowerCase() === mod.toLowerCase())?.fitterOnly === true,
    })),
  );
}
