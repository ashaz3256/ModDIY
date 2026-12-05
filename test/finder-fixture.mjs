import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';
import { WorkshopError } from '../lib/providers.mjs';
import { parsePage, fingerprint } from '../lib/sources.mjs';
import { readDocument } from '../lib/guides.mjs';

export const car = '2018 MINI Cooper F56';
export const mod = 'gloss black mirror caps';
export const items = [
  {
    sku: 'MC-CVR-1',
    name: 'F56 Gloss Black Mirror Covers',
    method: 'Bonds over the original mirror cap.',
    price: '40.00',
    first: 'Clean the original cap with the supplied pad.',
    second: 'Align the cover at the marks on the drawing.',
  },
  {
    sku: 'MC-REP-2',
    name: 'F56 Gloss Black Replacement Caps',
    method: 'Replaces the original shell.',
    price: null,
    first: 'Compare the marked replacement shell with the diagram.',
    second: 'Check the locating clips shown in the drawing.',
  },
  {
    sku: 'MC-UNM-3',
    name: 'F56 Black Cap with Printed Booklet',
    method: 'Bonds over the original mirror cap.',
    price: '55.00',
    first: 'Check the booklet label matches the supplied cap.',
    second: 'Match the left cap to the illustration.',
  },
];
const maker = 'Fixture Works';
const shop = 'https://fixture-parts.co.uk';
const url = (i) => shop + '/products/' + i.sku;
export const manualURL = (i) => shop + '/manuals/' + i.sku + '.pdf';
function listing(i) {
  const offer = i.price ? { price: i.price, priceCurrency: 'GBP' } : {};
  const ld = {
    '@type': 'Product',
    name: i.name,
    sku: i.sku,
    brand: { name: maker },
    color: 'Gloss Black',
    offers: offer,
  };
  return parsePage(
    `<html><head><title>${i.name}</title><meta property="og:site_name" content="Fixture Parts"><script type="application/ld+json">${JSON.stringify(ld)}</script></head><body><main><h1>${i.name}</h1>
  <p>Fits MINI Cooper F56 2015-2020${i === items[0] ? ' with round mirror bases' : ''}.</p><p>${i.method}</p>
  <p>Includes one pair and a cleaning pad.</p><p>Requires a measuring tape.</p><p>Gloss Black</p>
  ${i === items[2] ? '' : `<a href="${manualURL(i)}">Fitting guide</a>`}</main></body></html>`,
    url(i),
  );
}
// A small valid PDF with kit identification on page one and further instructions on page two.
export function booklet(item) {
  const pages = [
    [maker + ' installation manual ' + item.sku, 'Wear eye protection.', item.first],
    [item.second],
  ];
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>',
  ];
  for (const [n, lines] of pages.entries()) {
    objects.push(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 7 0 R >> >> /Contents ' +
        (4 + n * 2) +
        ' 0 R >>',
    );
    const text =
      'BT /F1 12 Tf 50 740 Td 22 TL ' +
      lines.map((s, i) => (i ? 'T* ' : '') + '(' + s + ') Tj').join('\n') +
      ' ET';
    objects.push('<< /Length ' + Buffer.byteLength(text) + ' >>\nstream\n' + text + '\nendstream');
  }
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let str = '%PDF-1.4\n';
  const offsets = [0];
  for (const [n, o] of objects.entries()) {
    offsets.push(Buffer.byteLength(str));
    str += n + 1 + ' 0 obj\n' + o + '\nendobj\n';
  }
  const start = Buffer.byteLength(str);
  return Buffer.from(
    str +
      'xref\n0 ' +
      offsets.length +
      '\n0000000000 65535 f \n' +
      offsets
        .slice(1)
        .map((n) => String(n).padStart(10, '0') + ' 00000 n \n')
        .join('') +
      'trailer\n<< /Size ' +
      offsets.length +
      ' /Root 1 0 R >>\nstartxref\n' +
      start +
      '\n%%EOF',
  );
}

export function fixture() {
  const calls = {
    search: [],
    extract: [],
    products: [],
    guides: [],
    reads: [],
    help: [],
    fit: [],
  };
  const providers = {
    async search(query, n, options = {}) {
      calls.search.push(query);
      if (query.includes('quota'))
        throw new WorkshopError(
          503,
          'Tavily has reached its rate or usage limit.',
          'quota',
          'Tavily',
        );
      if (options.includeDomains) return [];
      if (/manufacturer fitting|no matches|no-match/i.test(query)) return [];
      if (query.includes('slow')) await new Promise((r) => setTimeout(r, 750));
      const choices = query.includes('booklet only') ? [items[2]] : items.slice(0, 2);
      return choices.map((i) => ({
        url: url(i),
        title: i.name,
        content: 'Snippet deliberately claims £1.00. It is never shopping evidence.',
      }));
    },
    async extract(urls) {
      calls.extract.push(urls);
      return [];
    },
    async chat(prompt, data, options) {
      if (data.pages && data.mod) {
        calls.products.push(data);
        return {
          products: data.pages.map(({ index, url: page }) => {
            const i = items.find((i) => page === url(i));
            const fitQuote =
              'Fits MINI Cooper F56 2015-2020' +
              (i === items[0] ? ' with round mirror bases' : '') +
              '.';
            return {
              index,
              manufacturer: maker,
              partNumber: i.sku,
              variant: 'Gloss Black',
              fitStatus: i === items[0] ? 'conditional' : 'listed',
              fitWhy: fitQuote,
              fitQuote,
              question: i === items[0] ? 'Is the mirror base round?' : '',
              method: i.method,
              methodQuote: i.method,
              priceQuote: i.price ? 'Product offer £' + i.price : null,
              contents: [
                { label: 'Pair of caps', quote: 'Includes one pair' },
                { label: 'Cleaning pad', quote: 'cleaning pad' },
              ],
              requirements: [
                {
                  label: 'Measuring tape',
                  group: 'tools',
                  quote: 'Requires a measuring tape.',
                },
                {
                  label: 'Cleaning pad',
                  included: true,
                  quote: 'cleaning pad',
                },
              ],
            };
          }),
        };
      }
      if (data.documentNamesKit !== undefined) {
        calls.guides.push(data);
        const i = items.find((i) => i.sku === data.partNumber);
        const byLine = (target) => {
          for (const page of data.pages) {
            const line = page.lines.find(([, s]) => s.includes(target));
            if (line) return { page: page.number, from: line[0], to: line[0] };
          }
        };
        return {
          match: true,
          complete: true,
          title: maker + ' fitting guide',
          identityQuote: i.sku,
          cautions: [byLine('Wear eye protection.')],
          requirements: [
            {
              label: 'eye protection',
              group: 'tools',
              ...byLine('Wear eye protection.'),
            },
          ],
          steps: [
            { title: i.first, ...byLine(i.first) },
            { title: i.second, ...byLine(i.second) },
          ],
        };
      }
      if (data.answer) {
        calls.fit.push(data);
        return {
          status: data.answer.toLowerCase() === 'round' ? 'listed' : 'conditional',
          why: 'The answer matches the listed round mirror base.',
          quote: 'with round mirror bases',
          question: 'Is the mirror base round?',
        };
      }
      calls.help.push({ data, options });
      return (
        'The source for ' +
        data.product.partNumber +
        ' says “' +
        data.manual.section +
        '” (' +
        data.manual.reference +
        ').'
      );
    },
  };
  async function loadPage(page) {
    return listing(items.find((i) => url(i) === page));
  }
  async function loadDocument(page, p, upload) {
    if (upload) return readDocument('', p, upload);
    calls.reads.push(page);
    const i = items.find((i) => manualURL(i) === page);
    if (!i) throw new WorkshopError(422, 'This manual could not be read.');
    return {
      kind: 'pdf',
      url: page,
      version: fingerprint('edition1' + i.sku),
      pages: [
        {
          number: 1,
          lines: [maker + ' fitting guide ' + i.sku, 'Wear eye protection.', i.first],
        },
        { number: 2, lines: [i.second] },
      ],
    };
  }
  return { calls, providers, loadPage, loadDocument };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const server = createApp(await readCatalogue(), fixture()).listen(0, '127.0.0.1', () =>
    console.log('http://127.0.0.1:' + server.address().port),
  );
}
