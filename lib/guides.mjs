import { spawn } from 'node:child_process';
import { guideInfo } from './builds.mjs';
import { clean, fold, fingerprint, canonical, hasQuote, loadPage, PAGE_LIMITS, parsePage } from './sources.mjs';
import { publicUrl, remoteFile, WorkshopError } from './providers.mjs';

const day = 24 * 60 * 60 * 1000;
const missing = (product, reason) => ({
  available: false,
  productId: product.id,
  check:
    reason ||
    'Ask the retailer for the fitting booklet for ' +
      (product.partNumber || product.name) +
      (product.variant ? ' in ' + product.variant : '') +
      '. You can add its link or upload the PDF here.',
});

function poppler(program, args, input, limit = 5000000) {
  return new Promise((resolve, reject) => {
    const proc = spawn(program, args, { stdio: ['pipe', 'pipe', 'ignore'] });
    const timer = setTimeout(() => proc.kill(), 18000),
      chunks = [];
    let bytes = 0;
    proc.on('error', () => {
      clearTimeout(timer);
      reject(
        new WorkshopError(
          422,
          'The PDF reader is unavailable. Supply an HTML manual or install Poppler on the server.',
        ),
      );
    });
    proc.stdout.on('data', (c) => {
      bytes += c.length;
      if (bytes > limit) proc.kill();
      else chunks.push(c);
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0 && bytes <= limit) resolve(Buffer.concat(chunks));
      else
        reject(
          new WorkshopError(
            422,
            'The PDF could not be read. Check for a password or upload the relevant booklet.',
          ),
        );
    });
    proc.stdin.on('error', () => {});
    proc.stdin.end(input);
  });
}
function linesOf(text) {
  return text
    .split(/\r?\n/)
    .map(clean)
    .filter(Boolean)
    .flatMap((line) => line.match(/.{1,420}(?:\s|$)|.{1,420}/g)?.map(clean) || []);
}
const recentTranscripts = new Map();
async function readPdf(buffer, providers) {
  const raw = (await poppler('pdftotext', ['-raw', '-enc', 'UTF-8', '-', '-'], buffer))
    .toString('utf8')
    .split('\f');
  if (!raw.at(-1)?.trim()) raw.pop();
  let pages = raw.map((text, i) => ({ number: i + 1, lines: linesOf(text) }));
  const textSize = pages.reduce((n, p) => n + p.lines.join(' ').length, 0);
  const scannedBook = textSize < 70;
  // Broken PDF font maps can silently drop whole ligatures from fitting instructions.
  const damaged = pages.filter((p) =>
    /\b(?:tment|tting|nding|dif cult|of cial|to nd| rst)\b|\uFFFD/i.test(p.lines.join(' ')),
  );
  if (scannedBook || damaged.length) {
    if (!pages.length || (scannedBook ? pages : damaged).length > 8)
      throw new WorkshopError(
        422,
        'This is a scanned booklet. Upload the kit identification, cautions and full fitting sequence in a PDF of up to eight scanned pages.',
      );
    const scanned = new Map(),
      edition = fingerprint(buffer);
    for (const p of scannedBook ? pages : damaged) {
      const key = edition + ':' + p.number;
      if (recentTranscripts.has(key)) {
        scanned.set(p.number, recentTranscripts.get(key));
        continue;
      }
      const img = await poppler(
        'pdftoppm',
        [
          '-f',
          String(p.number),
          '-l',
          String(p.number),
          '-singlefile',
          '-scale-to',
          '1500',
          '-jpeg',
          '-',
        ],
        buffer,
      );
      const transcript = await providers.chat(
        'Transcribe the printed identification, headings, complete numbered instructions and cautions on this single booklet page in their printed order. Keep continuations with the correct numbered step. Use the supplied extracted text to corroborate obscured or wrapped words when supported by the image. Include all continuation lines. Use one line per numbered action and separate lines for free-standing cautions. Return JSON {"text":"..."} with line breaks. Preserve numbers and units. Leave unreadable text marked [unreadable]. Do not interpret or invent actions from drawings.',
        { page: p.number, extractedText: p.lines.join(' ').slice(0, 4000) },
        { json: true, photo: 'data:image/jpeg;base64,' + img.toString('base64'), tokens: 1100 },
      );
      if (!clean(transcript.text))
        throw new WorkshopError(
          422,
          'The printed fitting instructions are unreadable. Upload a clearer copy of the kit-specific booklet.',
        );
      const page = { number: p.number, lines: linesOf(transcript.text) };
      if (recentTranscripts.size >= 42) recentTranscripts.delete(recentTranscripts.keys().next().value);
      recentTranscripts.set(key, page);
      scanned.set(p.number, page);
    }
    pages = pages.map((p) => scanned.get(p.number) || p);
  }
  return pages;
}

export function htmlSections(html) {
  const $ = loadPage(html);
  $(
    'script,style,nav,header,footer,iframe,svg,noscript,.related,.upsells,[class*="recommend"]',
  ).remove();
  const root = $('article,main').first().length ? $('article,main').first() : $('body');
  let label = 'Fitting instructions',
    lines = [];
  const pages = [];
  function finish() {
    if (lines.length) pages.push({ number: pages.length + 1, label, lines });
    lines = [];
  }
  for (const el of root.find('h1,h2,h3,h4,p,li,tr,blockquote').toArray()) {
    // text inside another part of the page is read once, with that part
    const heading = /^h[1-4]$/.test(el.tagName);
    if ($(el).parents(heading ? 'h1,h2,h3,h4' : 'li,blockquote,tr').length) continue;
    const t = clean($(el).text());
    if (!t) continue;
    if (heading) {
      finish();
      label = t.slice(0, 120);
    } else lines.push(...linesOf(t));
  }
  finish();
  if (!pages.length) pages.push({ number: 1, label, lines: linesOf(root.text()) });
  return pages;
}

export async function readDocument(url, providers, upload) {
  const file = upload
    ? { url: '', type: 'application/pdf', buffer: upload }
    : await remoteFile(url, { maxBytes: 12 * 1024 * 1024, timeout: 18000 });
  const version = fingerprint(file.buffer);
  if (file.buffer.subarray(0, 5).toString() === '%PDF-')
    return { url: file.url, version, kind: 'pdf', pages: await readPdf(file.buffer, providers) };
  if (!upload && /html/i.test(file.type)) {
    if (file.buffer.length > PAGE_LIMITS.bytes) throw new WorkshopError(422, 'This page is too long to read. Upload the booklet instead.');
    const html = file.buffer.toString('utf8');
    const page = parsePage(html, file.url);
    return {
      url: file.url,
      version,
      kind: 'html',
      pages: htmlSections(html),
      links: page.links,
      title: page.title,
      identity: page.evidence.slice(0, 3000),
    };
  }
  throw new WorkshopError(422, 'Use a complete PDF booklet or a public HTML fitting guide.');
}

function kitToken(value) {
  return fold(value).replace(/[^a-z0-9]/g, '');
}
function namesKit(text, product) {
  const sku = kitToken(product.partNumber);
  if (sku.length >= 4) {
    const re = new RegExp('(?:^|[^a-z0-9])' + sku.split('').join('[\\s-]*') + '(?:$|[^a-z0-9])', 'i');
    return re.test(text);
  }
  return product.name.length > 12 && hasQuote(text, product.name);
}
function brandSite(url, brand) {
  const host = kitToken(new URL(url).hostname);
  const name = kitToken(brand);
  return name.length >= 4 && host.includes(name);
}
function guidePacket(doc) {
  const nonempty = doc.pages.filter((p) => p.lines.length);
  let pages = nonempty;
  const size = (arr) => arr.reduce((n, p) => n + p.lines.join(' ').length, 0);
  if (size(pages) > 35000) {
    pages = nonempty.filter((p) =>
      /\b(installation|instructions|the|fitting|warning|install|press|remove|required)\b/i.test(
        p.lines.join(' '),
      ),
    );
  }
  if (!pages.length || size(pages) > 35000)
    throw new WorkshopError(
      422,
      'Supply the kit identification and complete fitting section as a shorter, readable booklet.',
    );
  return pages.map((p) => ({
    number: p.number,
    heading: p.label,
    lines: p.lines.map((s, i) => [i + 1, s]),
  }));
}
function excerpt(doc, ref) {
  const p = doc.pages.find((page) => page.number === ref?.page);
  if (
    !p ||
    !Number.isInteger(ref.from) ||
    !Number.isInteger(ref.to) ||
    ref.from < 1 ||
    ref.to < ref.from ||
    ref.to > p.lines.length
  )
    return null;
  return {
    page: p.number,
    text: p.lines.slice(ref.from - 1, ref.to).join(' '),
    reference: doc.kind === 'pdf' ? 'Page ' + p.number : p.label || 'Fitting instructions',
  };
}

const guidePrompt = `Assess an installation document for exactly the provided car, product, manufacturer, SKU, variant and attachment method. A supplier or manufacturer instruction link on that exact product is evidence. A shared guide is usable only if the maker explicitly associates this kit with it. A different SKU suffix, variant or procedure is not interchangeable. A search hit, a product listing or a photo alone is insufficient. If identity or a complete readable fitting procedure cannot be established, return JSON {"match":false,"reason":"specific check needed"}. Never invent a step.
Otherwise return JSON {"match":true,"title":"...","identityQuote":"short exact document text naming the kit or scope","complete":true,"cautions":[{"page":1,"from":1,"to":2}],"requirements":[{"label":"exact printed item name","group":"tools or extras","page":1,"from":1,"to":1}],"steps":[{"title":"action label of two to seven words","page":1,"from":3,"to":4}]}.
Write concise step titles, keeping any prohibitions intact. Each numbered input line is [lineNumber,text], starting at 1 on each page. Cite inclusive line ranges containing the actual action. The app displays that original text directly. Keep ALL material actions, manufacturer's tool requirements, warnings including times, distances and temperatures, specialist requirements and verification in their original order. Keep separate variants separate. List only separately needed tools or supplies explicitly named in the actions. Skip anything supplied in the box. Use the complete English procedure when multiple languages repeat. Avoid promotional descriptions, headings standing alone or diagram numbers alone. If a diagram is necessary, reference its page. If mechanical details are illegible, the fitting sequence crosses an unreadable page, or its end cannot be established, return match false.`;

function originalUrl(guide, page) {
  if (!guide.url) return '';
  return guide.kind === 'pdf' ? guide.url.split('#')[0] + '#page=' + page : guide.url;
}
export function publicGuide(record) {
  const { sections, ...guide } = record;
  return guide;
}
function savedGuide(p) {
  const src = p.guideData,
    version = fingerprint(JSON.stringify(src));
  const id = fingerprint(p.id + src.url + version);
  const steps = src.steps.map((s) => ({ ...s, sourceUrl: src.url + '#page=' + s.page }));
  const sections = Object.fromEntries(
    steps.map((s) => [
      s.id,
      src.sourceNotes
        .filter((n) => n.page === s.page && (!n.figure || s.reference.includes('Figure ' + n.figure)))
        .map((n) => n.text)
        .join(' ')
        .slice(0, 1700),
    ]),
  );
  return {
    id,
    productId: p.id,
    available: true,
    version,
    kind: 'pdf',
    url: src.url,
    title: src.title,
    publisher: src.publisher,
    applicability: src.applicability,
    cautions: [src.suitability, p.fit.evidence],
    steps,
    sections,
    diagrams: src.diagrams,
    finalCheck: src.finalCheck,
  };
}

export function createGuides(providers, store, { loadDocument = readDocument } = {}) {
  const pending = new Map();
  async function get(id, p) {
    const r = await store.get('guide', id);
    if (!r || r.productId !== p.id)
      throw new WorkshopError(
        404,
        'This guide belongs to another install or has expired. Open the guide for this product again.',
      );
    return r;
  }
  async function prepare(p, doc, binding, upload) {
    const sourceKey = doc.url || 'upload:' + doc.version;
    const id = fingerprint(JSON.stringify([p.id, sourceKey, doc.version, 'source-lines-v4']));
    const cached = await store.get('guide', id);
    if (cached) return cached;
    const full = doc.pages.map((pg) => [pg.label, ...pg.lines].filter(Boolean).join(' ')).join('\n');
    const explicit = namesKit(full, p);
    const linked = binding?.exact === true && (binding.maker || namesKit(decodeURI(doc.url || ''), p));
    if (!explicit && !linked)
      return missing(
        p,
        'This manual does not identify ' +
          (p.partNumber || p.name) +
          '. Supply the booklet that lists this kit, or the manufacturer’s product page linking it.',
      );
    const pages = guidePacket(doc);
    const result = await providers.chat(
      guidePrompt,
      {
        car: p.car,
        product: p.name,
        manufacturer: p.manufacturer,
        partNumber: p.partNumber,
        variant: p.variant,
        method: p.method,
        inBox: p.contents,
        source: doc.url || 'Uploaded booklet',
        productPage: binding || null,
        documentNamesKit: explicit,
        pageCount: doc.pages.length,
        unreadPages: doc.pages.filter((pg) => !pg.lines.length).map((pg) => pg.number),
        pages,
      },
      {
        json: true,
        tokens: Math.min(2500, Math.max(1000, Math.ceil(JSON.stringify(pages).length / 3))),
      },
    );
    if (
      !result.match ||
      result.complete !== true ||
      !Array.isArray(result.steps) ||
      !result.steps.length ||
      !hasQuote(full, result.identityQuote)
    ) {
      return missing(
        p,
        clean(result.reason).slice(0, 350) ||
          'The exact kit and a complete sequence could not be confirmed in this manual. Supply the correctly labelled booklet.',
      );
    }
    const record = {
      id,
      productId: p.id,
      available: true,
      version: doc.version,
      kind: doc.kind,
      url: doc.url || '/api/booklets/' + p.id + '/' + id,
      title: clean(result.title).slice(0, 140) || p.name + ' fitting guide',
      publisher: p.manufacturer || p.retailer,
      applicability: linked
        ? 'Linked from the kit listing. ' + binding.label
        : 'The document identifies this kit. ' + clean(result.identityQuote),
      steps: [],
      cautions: [],
      requirements: [],
      listingCautions: p.listingCautions || [],
      sections: {},
      diagrams: {},
    };
    const known = new Set(p.costs.map((row) => fold(row.label)));
    for (const item of Array.isArray(result.requirements) ? result.requirements : []) {
      const passage = excerpt(doc, item),
        label = clean(item.label).slice(0, 100);
      if (
        !passage ||
        !hasQuote(passage.text, label) ||
        !['tools', 'extras'].includes(item.group) ||
        known.has(fold(label)) ||
        p.contents.some((c) => hasQuote(c, label))
      )
        continue;
      known.add(fold(label));
      record.requirements.push({
        id: 'item-' + fingerprint(fold(label)).slice(0, 8),
        group: item.group,
        label,
        quantity: 1,
        unit: 'item',
        unitPence: null,
        url: originalUrl(record, passage.page),
        supplier: passage.reference,
      });
    }
    for (const caution of result.cautions || []) {
      const passage = excerpt(doc, caution);
      if (!passage)
        return missing(
          p,
          'A manufacturer caution could not be traced to its source. Check the original booklet.',
        );
      record.cautions.push(passage.text + ' (' + passage.reference + ')');
    }
    let lastPage = 0,
      lastLine = 0;
    for (const action of result.steps) {
      const passage = excerpt(doc, action);
      if (
        !passage ||
        passage.text.length < 8 ||
        !clean(action.title) ||
        /\[unreadable\]/i.test(passage.text) ||
        passage.page < lastPage ||
        (passage.page === lastPage && action.from <= lastLine)
      )
        return missing(
          p,
          'The fitting sequence could not be verified in order. Check the kit-specific booklet.',
        );
      lastPage = passage.page;
      lastLine = action.to;
      const stepId = 'step-' + (record.steps.length + 1);
      record.steps.push({
        id: stepId,
        title: clean(action.title).slice(0, 95),
        body: passage.text,
        reference: passage.reference,
        page: passage.page,
        sourceUrl: originalUrl(record, passage.page),
      });
      record.sections[stepId] = passage.text;
    }
    for (const [i, caution] of (result.cautions || []).entries()) {
      const adjacent = result.steps.findLastIndex(
        (a) => a.page === caution.page && a.from <= caution.from,
      );
      const index = adjacent < 0 ? result.steps.findIndex((a) => a.page === caution.page) : adjacent;
      if (index >= 0) (record.steps[index].cautions ??= []).push(record.cautions[i]);
    }
    if (upload) await store.put('booklet', id, upload);
    await store.put('guide', id, record);
    return record;
  }
  async function resolve(p, options) {
    if (options.guideId) return get(options.guideId, p);
    if (p.saved && !options.url && !options.upload) {
      const info = guideInfo(p.guideData);
      if (!info.available) return missing(p, info.check);
      const r = savedGuide(p);
      await store.put('guide', r.id, r);
      return r;
    }
    const custom = Boolean(options.url || options.upload);
    if (!custom) {
      const prior = await store.get('guide-index-v4', p.id);
      if (prior && Date.now() - prior.time < day) return get(prior.guideId, p);
    }
    if (options.upload)
      return prepare(p, await loadDocument('', providers, options.upload), null, options.upload);
    const seen = new Set();
    let lastReason = '',
      issue = null;
    async function attempt(url, binding, follow = true) {
      if (!publicUrl(url) || seen.has(canonical(url))) return null;
      seen.add(canonical(url));
      let doc;
      try {
        doc = await loadDocument(url, providers);
      } catch (e) {
        if (e.provider) throw e;
        lastReason = e instanceof WorkshopError ? e.message : 'The manual link could not be read.';
        return null;
      }
      if (doc.kind === 'html' && follow && doc.links?.length && namesKit(doc.identity || '', p)) {
        const own = brandSite(doc.url, p.manufacturer),
          exact = own || canonical(doc.url) === canonical(p.url);
        for (const link of doc.links.slice(0, 3)) {
          const child = await attempt(
            link.url,
            { exact, maker: own, url: doc.url, label: link.label, kit: p.partNumber || p.name },
            false,
          );
          if (child?.available) return child;
        }
      }
      const r = await prepare(p, doc, binding);
      if (!r.available) {
        lastReason = r.check;
        return null;
      }
      return r;
    }
    let guide;
    if (custom) {
      if (!publicUrl(options.url))
        throw new WorkshopError(
          400,
          'Enter a public https link to the manual or manufacturer’s product page.',
        );
      const link = p.links.find((l) => canonical(l.url) === canonical(options.url));
      const binding = link
        ? {
            exact: true,
            maker: brandSite(p.url, p.manufacturer),
            url: p.url,
            label: link.label,
            kit: p.partNumber || p.name,
          }
        : null;
      guide = await attempt(options.url, binding);
    } else {
      const maker = brandSite(p.url, p.manufacturer);
      for (const link of p.links.slice(0, 3)) {
        guide = await attempt(link.url, {
          exact: true,
          maker,
          url: p.url,
          label: link.label,
          kit: p.partNumber || p.name,
        });
        if (guide) break;
      }
      if (
        !guide &&
        /(?:installation instructions|fitting instructions|installation steps)/i.test(p.evidence)
      )
        guide = await attempt(p.url, null);
      if (!guide) {
        const term = [
          p.manufacturer,
          p.partNumber || p.name,
          'manufacturer fitting installation instructions manual PDF',
        ]
          .filter(Boolean)
          .join(' ');
        try {
          const hits = await providers.search(term, 5);
          for (const candidate of hits
            .filter(
              (x) =>
                publicUrl(x.url) &&
                !/tavily\.com|youtube\.com|facebook\.com/.test(new URL(x.url).hostname),
            )
            .slice(0, 4)) {
            guide = await attempt(candidate.url, null);
            if (guide) break;
          }
        } catch (e) {
          if (e.provider) issue = e;
          else throw e;
        }
      }
    }
    if (guide && !custom)
      await store.put('guide-index-v4', p.id, { guideId: guide.id, time: Date.now() });
    if (issue && !guide) throw issue;
    return guide || missing(p, lastReason);
  }
  async function requirements(p, id) {
    if (p.saved) return [];
    if (!id) id = (await store.get('guide-index-v4', p.id))?.guideId;
    if (!id) return [];
    const record = await store.get('guide', id);
    if (record?.productId !== p.id) return [];
    const rows = [...(record.requirements || [])];
    const known = new Set([...rows, ...p.costs].map((row) => fold(row.label)));
    // Only explicit positive instructions may add an item to a shopping estimate.
    const tool =
      /\b(?:use|using|place|apply|wear|put on)\s+(?:(?:a|an|the)\s+)?(masking tape|measuring tape|tape measure|heat gun|safety goggles|protective gloves|isopropyl alcohol)\b/gi;
    for (const step of record.steps) {
      for (const sentence of step.body.split(/[.!?]\s+/)) {
        if (/\b(?:never|not|avoid|without|optional|or|supplied|included|provided)\b/i.test(sentence))
          continue;
        for (const match of sentence.matchAll(tool)) {
          const name = fold(match[1]);
          if (known.has(name) || p.contents.some((text) => hasQuote(text, name))) continue;
          known.add(name);
          rows.push({
            id: 'item-' + fingerprint(name).slice(0, 8),
            group: ['masking tape', 'isopropyl alcohol'].includes(name) ? 'extras' : 'tools',
            label: name.charAt(0).toUpperCase() + name.slice(1),
            quantity: 1,
            unit: 'item',
            unitPence: null,
            url: step.sourceUrl,
            supplier: step.reference,
          });
        }
      }
    }
    return rows;
  }
  return {
    get,
    requirements,
    async open(p, options = {}) {
      const key =
        p.id +
        ':' +
        (options.guideId || options.url || (options.upload ? fingerprint(options.upload) : 'auto'));
      if (!pending.has(key))
        pending.set(
          key,
          resolve(p, options).finally(() => pending.delete(key)),
        );
      return pending.get(key);
    },
  };
}
