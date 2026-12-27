// Downloads the DVSA anonymised MOT data that scripts/build-mot-stats.mjs reads (docs/QUOTE_CHECK.md).
// Source: https://open.data.dvsa.gov.uk/mot-anonymised/ (Open Government Licence v3.0). No number plates in it.
// The yearly zips are about 9 GB, but the monthly CSVs inside are stored uncompressed, so this fetches only the months
// asked for with HTTP ranges. Files go in scratch/mot/ (git-ignored). Finished files are not fetched twice.
//   node scripts/mot-data-download.mjs [year] [months, e.g. 02,05,08,11]
import { createWriteStream, existsSync, mkdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const BASE = 'https://edh-dvsa-data-gov-uk-files-prod.s3.eu-west-1.amazonaws.com/';
const DIR = new URL('../scratch/mot/', import.meta.url);
const year = process.argv[2] || '2025', months = (process.argv[3] || '02,05,08,11').split(',');

async function range(url, from, to) {
  const r = await fetch(url, { headers: { Range: `bytes=${from}-${to}` } });
  if (r.status !== 206) throw new Error(`${url}: HTTP ${r.status}`);
  return r;
}
const bytes = async (url, from, to) => Buffer.from(await (await range(url, from, to)).arrayBuffer());

// zip central directory: { name, method, size, offset } for each file inside (zip64 aware)
async function zipIndex(url) {
  const total = Number((await fetch(url, { method: 'HEAD' })).headers.get('content-length'));
  const tail = await bytes(url, Math.max(0, total - 70000), total - 1);
  const end = tail.lastIndexOf(Buffer.from('PK\x05\x06')), end64 = tail.lastIndexOf(Buffer.from('PK\x06\x06'));
  const [size, start] = end64 >= 0
    ? [Number(tail.readBigUInt64LE(end64 + 40)), Number(tail.readBigUInt64LE(end64 + 48))]
    : [tail.readUInt32LE(end + 12), tail.readUInt32LE(end + 16)];
  const d = await bytes(url, start, start + size - 1), out = [];
  for (let p = 0; p < d.length && d.readUInt32LE(p) === 0x02014b50;) {
    const method = d.readUInt16LE(p + 10), n = d.readUInt16LE(p + 28), x = d.readUInt16LE(p + 30), c = d.readUInt16LE(p + 32);
    let packed = d.readUInt32LE(p + 20), full = d.readUInt32LE(p + 24), offset = d.readUInt32LE(p + 42);
    for (let q = p + 46 + n; q < p + 46 + n + x;) {
      const id = d.readUInt16LE(q), len = d.readUInt16LE(q + 2);
      if (id === 1) {
        let k = q + 4;
        const next = () => { const v = Number(d.readBigUInt64LE(k)); k += 8; return v; };
        if (full === 0xffffffff) full = next();
        if (packed === 0xffffffff) packed = next();
        if (offset === 0xffffffff) offset = next();
      }
      q += 4 + len;
    }
    out.push({ name: d.toString('utf8', p + 46, p + 46 + n), method, size: packed, offset });
    p += 46 + n + x + c;
  }
  return out;
}

mkdirSync(DIR, { recursive: true });
for (const f of ['dft_item_detail_extract.csv', 'dft_item_group_extract.csv']) {
  if (existsSync(new URL(f, DIR))) continue;
  const r = await fetch(BASE + f); if (!r.ok) throw new Error(f + ': HTTP ' + r.status);
  writeFileSync(new URL(f, DIR), Buffer.from(await r.arrayBuffer()));
}
await Promise.all(['result', 'item'].map(async (kind) => {
  const url = `${BASE}dft_test_${kind}_extracts_${year}.zip`, index = await zipIndex(url);
  for (const month of months) {
    const name = `dft_test_${kind}_extract_${year}${month}.csv`, file = new URL(name, DIR);
    const entry = index.find((e) => e.name.endsWith('/' + name) || e.name === name);
    if (!entry) throw new Error(name + ' is not in ' + url);
    if (entry.method !== 0) throw new Error(name + ' is compressed; this script expects stored files');
    if (existsSync(file) && statSync(file).size === entry.size) { console.log('have', name); continue; }
    const head = await bytes(url, entry.offset, entry.offset + 29);
    const start = entry.offset + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
    const part = new URL(name + '.part', DIR);
    await pipeline(Readable.fromWeb((await range(url, start, start + entry.size - 1)).body), createWriteStream(part));
    if (statSync(part).size !== entry.size) throw new Error(name + ' came down short');
    renameSync(part, file);
    console.log('got', name, Math.round(entry.size / 1e6) + ' MB');
  }
}));
