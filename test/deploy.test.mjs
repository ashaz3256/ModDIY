// The settings Vercel checks before it builds. A mistake here stops every deployment while all other tests still pass
// (it happened on 2026-12-27: includeFiles grew past 256 characters).
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const config = JSON.parse(readFileSync(new URL('vercel.json', root), 'utf8'));
// 'a/{b,c{d,e}}' -> ['a/b', 'a/cd', 'a/ce']
function expand(glob) {
  const start = glob.indexOf('{'); if (start < 0) return [glob];
  let depth = 0, from = start + 1; const parts = [];
  for (let i = start; i < glob.length; i++) {
    if (glob[i] === '{') depth++;
    else if (glob[i] === ',' && depth === 1) { parts.push(glob.slice(from, i)); from = i + 1; }
    else if (glob[i] === '}' && --depth === 0) { parts.push(glob.slice(from, i)); return parts.flatMap((p) => expand(glob.slice(0, start) + p + glob.slice(i + 1))); }
  }
  throw new Error('unclosed { in ' + glob);
}

test('vercel.json is within the limits Vercel enforces', () => {
  for (const [file, options] of Object.entries(config.functions)) {
    assert.ok(existsSync(new URL(file, root)), file + ' exists');
    for (const key of ['includeFiles', 'excludeFiles']) if (options[key]) assert.ok(options[key].length <= 256, `${key} is ${options[key].length} characters; Vercel allows 256`);
    assert.ok(options.maxDuration <= 300);
  }
});

test('the files the server reads are sent to Vercel with it', () => {
  const sent = expand(config.functions['server.mjs'].includeFiles);
  for (const path of sent) {
    assert.ok(!/[{},]/.test(path), 'one path each: ' + path);
    const folder = path.endsWith('/**') && path.slice(0, -3);
    assert.ok(folder ? readdirSync(new URL(folder + '/', root)).length : existsSync(new URL(path, root)), path + ' exists');
  }
  for (const path of ['data/**', 'public/index.html', 'public/mot-stats.json', 'public/404.html', 'public/error.html', 'public/models/cars.json']) assert.ok(sent.includes(path), path + ' is sent');
});

// Vercel compiles server.mjs and everything it imports, and renames some of it (public/costs.js becomes costs.mjs). includeFiles is
// copied over the top, so listing any of that code puts the raw file back and its imports point at names that are gone. The build
// still succeeds and then every page fails (it happened on 2026-12-28 with lib/**).
test('includeFiles never lists code that Vercel compiles', () => {
  const code = new Set();
  const walk = (url) => {
    if (code.has(url.href) || !existsSync(url)) return;
    code.add(url.href);
    if (!/\.m?js$/.test(url.pathname)) return;
    for (const [, path] of readFileSync(url, 'utf8').matchAll(/(?:from\s+|import\s*\(?\s*)['"](\.{1,2}\/[^'"]+)['"]/g)) walk(new URL(path, url));
  };
  walk(new URL('server.mjs', root));
  const names = [...code].map((href) => href.slice(root.href.length));
  assert.ok(names.includes('lib/guide-help.mjs') && names.includes('public/install-guides.js') && names.length > 40, 'the imports were followed');
  for (const path of expand(config.functions['server.mjs'].includeFiles)) {
    const hit = names.filter((name) => (path.endsWith('/**') ? name.startsWith(path.slice(0, -2)) : name === path));
    assert.deepEqual(hit, [], path + ' would overwrite compiled code');
  }
});
