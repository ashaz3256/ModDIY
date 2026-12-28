// Renders the DIY install guides (public/install-guides.js) to static HTML: the hub (public/guides.html) and one page
// per guide (public/guides/<slug>.html). scripts/build-guides.mjs writes them; test/install-guides.test.mjs checks
// the files on disk match, so the data and the pages never drift apart. public/guides-page.js adds the live parts:
// your car, tick-off steps, the DIY-or-fitter call, the AI helper and "Get this fitted near me".
import { esc, ld, lightPage } from './site/page.mjs';
import { CARS, SITE } from './ideas.mjs';
import { CAR_NOTES, CAR_SOURCES } from './ideas-car-notes.mjs';
import { diagramHtml } from './guide-diagrams.mjs';
import {
  GUIDES, GROUPS, LEVELS, EXPERIENCE, GUIDE_SOURCES, GUIDES_CHECKED, LAW_CHECKED,
  guidePath, legalFor, leadKey, advise, stepOf, partUrl,
} from '../public/install-guides.js';

const LAW_LABEL = { ok: 'No MOT issue', care: 'Take care', law: 'Legal limit' };
const CALL = { diy: 'Do it yourself', maybe: 'You could, with care', fitter: 'Use a fitter' };
const link = (s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a>`;

const STYLE = `<style>
  .hero h1 { max-width:15em; } .setup { display:grid; grid-template-columns:minmax(0, 2fr) minmax(0, 1fr); gap:0 14px; max-width:720px; margin-top:18px; }
  @media (max-width:640px) { .setup { grid-template-columns:minmax(0, 1fr); } }
  .layout { display:grid; grid-template-columns:minmax(0, 1.35fr) minmax(0, 1fr); gap:20px 40px; margin-top:12px; }
  @media (max-width:860px) { .layout { grid-template-columns:minmax(0, 1fr); } }
  .verdict { padding:14px 16px; margin:12px 0; border:1px solid var(--line2); border-radius:10px; background:#fff; } .verdict strong { display:block; font-size:21px; line-height:1.25; }
  .verdict.diy { border-color:#afd3bd; background:#e9f5ed; } .verdict.diy strong { color:#14532e; } .verdict.maybe { border-color:#e6cd9c; background:#fdf4e1; } .verdict.maybe strong { color:#6d4200; }
  .verdict.fitter { border-color:#e3b4b0; background:#fbe9e7; } .verdict.fitter strong { color:#7d1610; }
  .warn { border-left:4px solid var(--stop); background:#fbe9e7; border-radius:0 8px 8px 0; padding:12px 16px; margin:14px 0; }
  .tip { border-left:4px solid var(--data); background:#fff; border-radius:0 8px 8px 0; padding:10px 14px; margin:12px 0; }
  .progress { display:flex; align-items:center; gap:12px; font-weight:600; margin:4px 0 10px; } .progress .bar { flex:1; height:8px; background:#dde4ea; border-radius:4px; overflow:hidden; } .progress .bar i { display:block; height:100%; width:0; background:var(--go); transition:width .2s; }
  .progress button { background:none; border:0; color:var(--muted); text-decoration:underline; cursor:pointer; font:inherit; min-height:44px; }
  ol.steps { list-style:none; padding:0; margin:0; counter-reset:s; }
  ol.steps > li { counter-increment:s; border:1px solid var(--line); border-radius:12px; padding:14px 16px; margin:0 0 10px; background:#fff; }
  ol.steps > li.done { border-color:#afd3bd; } ol.steps > li.done .st { color:var(--muted); text-decoration:line-through; }
  .light .tick { display:flex; gap:12px; align-items:flex-start; cursor:pointer; font-weight:400; } .light .tick input { width:26px; height:26px; min-height:0; flex:none; margin:0; accent-color:var(--go); }
  .tick .n::before { content:counter(s) "."; font-weight:700; } .stepx { display:flex; flex-wrap:wrap; gap:4px 20px; margin:6px 0 0 38px; }
  .light .stepx a, .light .stepx button { display:inline-flex; align-items:center; min-height:44px; padding:0; background:none; border:0; color:var(--ink); font:600 16px Barlow, system-ui, sans-serif; text-decoration:underline; text-underline-offset:3px; cursor:pointer; }
  .fig { margin:12px 0 0 38px; } .fig svg { width:100%; max-width:420px; height:auto; display:block; background:#0b0c0f; border-radius:10px; } .fig figcaption { font-size:15px; color:var(--muted); margin-top:6px; max-width:420px; }
  @media (max-width:560px) { .fig { margin-left:0; } }
  .side .card { padding:18px; margin-bottom:14px; } .parts { margin:6px 0; }
  .light .parts a { display:flex; justify-content:space-between; align-items:center; gap:12px; min-height:50px; padding:10px 0; border-bottom:1px solid var(--line); font-weight:600; text-decoration:none; } .light .parts a:hover { text-decoration:underline; } .parts a span { font-size:15px; font-weight:400; color:var(--muted); white-space:nowrap; }
  .law dt { font-weight:700; margin-top:12px; } .law dd { margin:2px 0 0; font-size:16px; } .src { font-size:15px; color:var(--muted); } .light .src a { color:var(--muted); }
  .carbox .spec { font-weight:600; } .carbox ul { padding-left:1.1em; margin:6px 0; } .carbox li { margin:6px 0; }
  .ask .answer { white-space:pre-wrap; border-left:4px solid var(--data); border-radius:0 8px 8px 0; padding:12px 14px; background:#f3f5f7; }
  .actions { display:flex; flex-wrap:wrap; gap:10px; margin-top:12px; } .two { display:grid; grid-template-columns:minmax(0, 1fr) minmax(0, 1fr); gap:12px; } @media (max-width:560px) { .two { grid-template-columns:minmax(0, 1fr); gap:0; } }
  .hp { position:absolute; left:-9999px; width:1px; height:1px; overflow:hidden; }
  .cards { display:grid; grid-template-columns:repeat(auto-fill, minmax(min(270px, 100%), 1fr)); gap:12px; list-style:none; padding:0; margin:8px 0 26px; }
  .light .cards a { display:flex; flex-direction:column; gap:8px; height:100%; border:1px solid var(--line); border-radius:12px; padding:16px; text-decoration:none; background:#fff; } .light .cards a:hover { border-color:var(--ink); } .cards strong { font-size:19px; line-height:1.25; } .cards span.w { color:var(--muted); font-size:16px; } .cards .facts { margin:0; }
  .filter { display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin:6px 0 4px; } .filter .mono { width:100%; } .fchip .c { opacity:.7; font-variant-numeric:tabular-nums; }
  .video .frame { position:relative; aspect-ratio:16/9; background:#15191e; border-radius:12px; overflow:hidden; } .video .frame iframe { position:absolute; inset:0; width:100%; height:100%; border:0; }
  .video .play { position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:10px; width:100%; padding:16px; background:none; color:#fff; border:0; cursor:pointer; font:600 17px/1.35 Barlow, system-ui, sans-serif; text-align:center; } .video .play .src { color:#c3ccd5; font-weight:400; }
  .video .play::before { content:""; border-left:26px solid var(--accent); border-top:16px solid transparent; border-bottom:16px solid transparent; } .video p { font-size:15px; color:var(--muted); margin:8px 0 0; }
  .jump { display:flex; flex-wrap:wrap; gap:0 20px; margin:4px 0 6px; } .light .jump a { display:inline-flex; align-items:center; min-height:44px; font-weight:600; }
</style>`;

const page = ({ title, description, path, jsonLd, body }) => lightPage({ title, description, path, jsonLd, style: STYLE, menu: '/guides',
  body: body + `
<p class="notice" style="margin-top:32px"><strong>Guidance, not a workshop manual.</strong> Follow the instructions that come with your part and your car's handbook. Never work under a car held up only by a jack, and use a specialist if you are unsure. The MOT and legal lines come from the UK rules linked on each guide and are not legal advice. See the <a href="/terms">terms</a>.</p>`,
  end: '<script type="module" src="/guides-page.js"></script>\n' });

const setup = (id = 'car') => `<div class="setup">
  <div class="field"><label class="mono" for="${id}">Your car</label><input id="${id}" maxlength="80" autocomplete="off" list="carList" placeholder="e.g. VW Golf Mk6 2011"><datalist id="carList">${CARS.map((c) => `<option value="${esc(c.name)}">`).join('')}</datalist></div>
  <div class="field"><label class="mono" for="xp">Your experience</label><select id="xp">${Object.entries(EXPERIENCE).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></div>
</div>`;

// What the page script needs about the cars we hold notes for, cut down to this guide.
function carData(g) {
  const show = g.car?.show || [];
  return CARS.map((c) => {
    const n = CAR_NOTES[c.slug];
    const notes = n.notes.map((x) => ({ title: x.title, text: x.text, hit: !!(g.car?.match && g.car.match.test(x.title + ' ' + x.text)),
      src: x.sources.map((k) => CAR_SOURCES[k]) }));
    return {
      name: c.name, short: c.short, finder: c.finder, years: c.years,
      body: show.includes('body') ? c.bodies : null,
      wheels: show.includes('wheels') ? { line: `${n.wheels.pcd} bolt pattern, ${n.wheels.bore} centre bore, ${n.wheels.thread}`, src: n.wheels.sources.map((k) => CAR_SOURCES[k]) } : null,
      notes,
    };
  });
}

function stepHtml(g, s, i) {
  const st = stepOf(s);
  const part = Number.isInteger(st.part) ? g.parts[st.part] : null;
  return `<li data-step="${i}">
  <label class="tick"><input type="checkbox" data-tick="${i}" aria-label="Step ${i + 1} done"><span class="n" aria-hidden="true"></span><span class="st">${esc(st.t)}</span></label>
  ${st.fig ? diagramHtml(st.fig) : ''}
  <div class="stepx">${part ? `<a href="${esc(partUrl(part))}" data-part="${st.part}" data-parts>You need: ${esc(part.label)}</a>` : ''}<button type="button" data-ask="${i}">Ask about this step</button></div>
</li>`;
}

// The guides open it from a button; the build plan (/plan) shows it straight away, with its list of jobs first. public/quote-form.js sends it
export function quoteForm({ title = 'Get this fitted near me', intro = "Tell us where you are and we'll look for up to 3 shops near you that fit it. They get in touch with you directly.", open = false, before = '' } = {}) {
  return `<section class="card quote" id="quote"${open ? '' : ' hidden'} aria-labelledby="qTitle" style="padding:16px;margin-top:14px">
  <div id="qForm">
    <h3 id="qTitle">${title}</h3>
    <p>${intro}</p>
    <p class="help">It's free for you and you don't have to book anything. We're new and still adding shops, starting in Greater Manchester. If none near you fits this job, a person at ModDIY looks for one by hand.</p>
    <form id="quoteForm" novalidate>${before && '\n      ' + before}
      <div class="field"><label class="mono" for="qCar">Your car</label><input id="qCar" name="car" maxlength="80" autocomplete="off" placeholder="e.g. VW Golf Mk6 2011"><p class="hint" data-for="car"></p></div>
      <div class="two">
        <div class="field"><label class="mono" for="qPostcode">Postcode</label><input id="qPostcode" name="postcode" maxlength="10" autocomplete="postal-code" placeholder="M1 1AE"><p class="hint" data-for="postcode"></p></div>
        <div class="field"><label class="mono" for="qTiming">When</label><select id="qTiming" name="timing"><option value="asap">As soon as possible</option><option value="month">Within a month</option><option value="later" selected>Just getting prices</option></select></div>
      </div>
      <div class="field"><label class="mono" for="qName">Your name</label><input id="qName" name="name" maxlength="120" autocomplete="name"><p class="hint" data-for="name"></p></div>
      <div class="two">
        <div class="field"><label class="mono" for="qEmail">Email</label><input id="qEmail" name="email" type="email" maxlength="200" autocomplete="email"><p class="hint" data-for="email"></p></div>
        <div class="field"><label class="mono" for="qPhone">Phone (optional)</label><input id="qPhone" name="phone" type="tel" maxlength="30" autocomplete="tel"><p class="hint" data-for="phone"></p></div>
      </div>
      <div class="field"><label class="mono" for="qNotes">Anything else? (optional)</label><textarea id="qNotes" name="notes" maxlength="1000" placeholder="e.g. I already have the parts"></textarea></div>
      <div class="hp" aria-hidden="true"><label for="qWebsite">Leave this empty</label><input id="qWebsite" name="website" tabindex="-1" autocomplete="off"></div>
      <label class="check"><input type="checkbox" id="qOk"> <span>ModDIY can email me about this request and pass my name, email, phone, car, the job and my postcode to up to 3 local fitters so they can contact me about it. See the <a href="/privacy" target="_blank">privacy notice</a>.</span></label><p class="hint" data-for="contact_ok"></p>
      <p class="status err" id="qErr" role="alert"></p>
      <div class="row"><button class="btn" id="qSend" type="submit">Send request</button>${open ? '' : '<button class="btn ghost" id="qClose" type="button">Close</button>'}</div>
    </form>
  </div>
  <div id="qDone" hidden role="status"><p id="qDoneText"></p></div>
</section>`;
}

// A how-to video from YouTube, loaded only when tapped (youtube-nocookie.com), with who made it and what car it shows.
function videoHtml(g) {
  const v = g.video;
  if (!v) return '';
  return `<h2 id="video">Watch it done</h2>
    <div class="video"><div class="frame"><button type="button" class="play" data-video="${esc(v.id)}" aria-label="Play video: ${esc(v.title)}">${esc(v.title)}<span class="src">Tap to load it from YouTube</span></button></div>
    <p>${esc(v.channel)} on <a href="https://www.youtube.com/watch?v=${esc(v.id)}" target="_blank" rel="noopener">YouTube</a>. ${esc(v.shows)} Not made by ModDIY: where it differs from the steps here or your part's instructions, follow those.</p></div>`;
}

export function guideTitle(g) {
  return g.level === 'fitter' ? `${g.name}: why to use a fitter, MOT and insurance (UK) | ModDIY` : `${g.name}: step-by-step DIY guide (UK) | ModDIY`;
}

export function renderGuide(g) {
  const path = guidePath(g);
  const law = legalFor(g);
  const v = advise(g, 'none');
  const fitterFirst = g.level === 'fitter' || g.safety;
  const description = `${g.what} ${g.level === 'fitter' ? 'Why it is a fitter job, what it involves' : 'Step by step, with the tools, time and difficulty'}, the MOT and insurance rules, and the parts you need. UK guide.`;
  const steps = g.steps.map((s, i) => stepHtml(g, s, i)).join('\n');
  const jsonLd = g.steps.length
    ? { '@context': 'https://schema.org', '@type': 'HowTo', name: g.name, description: g.what, tool: g.tools.map((t) => ({ '@type': 'HowToTool', name: t })),
        step: g.steps.map((s, i) => ({ '@type': 'HowToStep', position: i + 1, text: stepOf(s).t })) }
    : { '@context': 'https://schema.org', '@type': 'Article', headline: g.name, description: g.what };
  const same = GUIDES.filter((x) => x.group === g.group && x.key !== g.key);
  const based = (g.based || []).map((id) => GUIDE_SOURCES[id]);
  const fitterCard = `<div class="card" id="fitCard">
      <span class="mono">${fitterFirst ? 'Our advice: use a fitter' : 'Rather not DIY?'}</span>
      <p>Tell us where you are and we'll look for a shop near you. Up to 3 may contact you. It's free, and nothing is booked.</p>
      <div class="actions"><button class="btn${fitterFirst ? '' : ' ghost'}" id="fitBtn" type="button">Get this fitted near me</button>${g.cat ? `<a class="btn ghost" id="studioBtn" href="/studio">Try it in 3D first</a>` : ''}</div>
    </div>`;
  const data = { key: g.key, name: g.name, level: g.level, safety: !!g.safety, lead: leadKey(g), steps: g.steps.length, parts: g.parts, cars: carData(g) };
  return page({ title: guideTitle(g), description, path, jsonLd, body: `<p class="crumbs"><a href="/guides">DIY guides</a> › ${esc(g.group)}</p>
<section class="hero">
  <h1>${esc(g.name)}</h1>
  <div class="facts"><span class="pill ${g.level}">${esc(LEVELS[g.level].label)}</span><span class="pill">${esc(g.time)}</span>${g.safety ? '<span class="pill fitter">Can hurt someone</span>' : ''}<span class="pill ${law.level}">${esc(LAW_LABEL[law.level])}</span></div>
  <p class="lede">${esc(g.what)}</p>
</section>
${setup()}
<nav class="jump" aria-label="On this page">${g.steps.length ? '<a href="#steps">Steps</a>' : ''}${g.video ? '<a href="#video">Video</a>' : ''}<a href="#parts">Parts</a><a href="#rules">MOT and insurance</a><a href="#ask">Ask a question</a><a href="#fitCard">Get it fitted</a></nav>
<div class="layout">
  <div>
    <div class="verdict ${v.call}" id="verdict"><strong id="vCall">${esc(CALL[v.call])}</strong><span id="vWhy">${esc(v.why)}</span></div>
    ${g.warn ? `<p class="warn">${esc(g.warn)}</p>` : ''}
    <div class="card carbox" id="carBox" hidden style="padding:14px"></div>
    ${fitterFirst ? fitterCard.replace('id="fitCard"', 'id="fitCard" style="padding:16px;margin:12px 0"') : ''}
    ${g.steps.length ? `<h2 id="steps">Step by step</h2>
    <div class="progress" aria-live="polite"><span id="pText">0 of ${g.steps.length} done</span><span class="bar"><i id="pBar"></i></span><button type="button" id="pReset">Reset</button></div>
    <ol class="steps">
${steps}
    </ol>` : ''}
    ${videoHtml(g)}
    ${(g.tips || []).map((t) => `<p class="tip">${esc(t)}</p>`).join('')}
    <h2 id="tools">Tools</h2>
    <ul>${g.tools.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
    <h2 id="ask">Ask about this guide</h2>
    <form class="card ask" id="askForm" style="padding:14px">
      <div class="field"><label class="mono" for="askStep">About</label><select id="askStep"><option value="">The whole job</option>${g.steps.map((s, i) => `<option value="${i}">Step ${i + 1}</option>`).join('')}</select></div>
      <div class="field"><label class="mono" for="askQ">Your question</label><textarea id="askQ" maxlength="600" placeholder="e.g. My part does not line up. What should I check?"></textarea></div>
      <div class="row"><button class="btn" id="askBtn" type="submit">Ask</button></div>
      <p class="answer" id="askA" hidden aria-live="polite"></p>
      <p class="help">Answers come from this guide and the notes we hold for your car, written by AI. They can be wrong: follow your part's instructions, and ask a fitter if anything looks different.</p>
    </form>
  </div>
  <div class="side">
    <div class="card" id="parts">
      <span class="mono">Parts you need</span>
      <div class="parts" id="gParts">${g.parts.map((p, i) => `<a href="${esc(partUrl(p))}" data-part="${i}" data-parts>${esc(p.label)}<span>Live prices</span></a>`).join('')}</div>
      <p class="src">Type your car at the top first, then tap a part to see live prices from UK sellers. We may earn a small commission if you buy, at no cost to you.</p>
    </div>
    <div class="card law" id="rules">
      <span class="mono">MOT, law and insurance</span>
      <dl><dt>MOT</dt><dd>${esc(law.mot)}</dd><dt>On the road</dt><dd>${esc(law.law)}</dd>
      <dt>${law.insurer === 'yes' ? 'Tell your insurer' : 'Check your policy'}</dt><dd>${esc(law.insurerNote || '')}</dd>
      ${law.dvla ? '<dt>DVLA</dt><dd>Update your V5C log book.</dd>' : ''}</dl>
      <p class="src">Sources: ${law.sources.map(link).join(' · ')}. Checked ${esc(LAW_CHECKED)}.</p>
    </div>
    ${fitterFirst ? '' : fitterCard}
    <div class="card">
      <span class="mono">Based on</span>
      <p class="src" style="margin-top:6px">${based.map(link).join(' · ')}. Read ${esc(GUIDES_CHECKED)}, rewritten in our words, plus general safety advice. Diagrams are our own drawings.</p>
    </div>
  </div>
</div>
${quoteForm()}
<h2>More ${esc(g.group.toLowerCase())} guides</h2>
<div class="others">${same.map((x) => `<a href="${guidePath(x)}">${esc(x.name)}</a>`).join('')}<a href="/guides">All guides</a></div>
<script type="application/json" id="gdata">${ld(data)}</script>` });
}

export function renderHub() {
  const home = GUIDES.filter((g) => g.steps.length).length;
  const jsonLd = { '@context': 'https://schema.org', '@type': 'ItemList', name: 'DIY car mod install guides',
    itemListElement: GUIDES.map((g, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE + guidePath(g), name: g.name })) };
  const groups = GROUPS.map((grp) => `<section class="grp"><h2>${esc(grp)}</h2>
<ul class="cards">${GUIDES.filter((g) => g.group === grp).map((g) => `<li data-level="${g.level}"><a href="${guidePath(g)}" data-guide="${g.key}"><strong>${esc(g.name)}</strong><span class="facts"><span class="pill ${g.level}">${esc(LEVELS[g.level].label)}</span><span class="pill">${esc(g.time)}</span>${g.safety && g.level !== 'fitter' ? '<span class="pill fitter">Can hurt someone</span>' : ''}</span><span class="w">${esc(g.what)}</span></a></li>`).join('')}</ul></section>`).join('\n');
  return page({ title: 'DIY car mod install guides: tools, time and the law | ModDIY', path: '/guides', jsonLd,
    description: `UK guides for ${GUIDES.length} car mods: debadging, chrome delete, LED bulbs, front lips, spoilers, wind deflectors, dash cams and more. Tools, time, difficulty, MOT and insurance rules, and the parts you need.`, body: `<section class="hero">
  <h1>Fit it yourself</h1>
  <p class="lede">${home} jobs you can do at home, step by step, and ${GUIDES.length - home} to leave to a fitter. Each has the tools, the time, the MOT and insurance rules, and the parts.</p>
</section>
${setup()}
<p class="help">Open a guide and we use these to say if it is a job for you, and to find parts for your car.</p>
<div class="filter" role="group" aria-label="Filter by difficulty"><span class="mono">Difficulty</span>${[['all', 'All'], ...Object.entries(LEVELS).map(([k, v]) => [k, v.label])].map(([k, label]) => `<button type="button" class="fchip" data-level="${k}" aria-pressed="${k === 'all'}">${esc(label)} <span class="c">${k === 'all' ? GUIDES.length : GUIDES.filter((g) => g.level === k).length}</span></button>`).join('')}</div>
<p class="help" id="filterNote" aria-live="polite"></p>
${groups}
<script type="application/json" id="hubdata">${ld({ keys: Object.fromEntries(GUIDES.map((g) => [g.key, guidePath(g)])) })}</script>` });
}

// The block of sitemap entries for these pages, between markers so the build script can replace it in place.
export const SITEMAP_START = '  <!-- guide pages: written by scripts/build-guides.mjs -->';
export const SITEMAP_END = '  <!-- end guide pages -->';
export function sitemapBlock(lastmod) {
  return [SITEMAP_START, ...['/guides', ...GUIDES.map(guidePath)].map((u) => `  <url><loc>${SITE}${u}</loc><lastmod>${lastmod}</lastmod></url>`), SITEMAP_END].join('\n');
}
export function withSitemap(xml, lastmod) {
  const block = sitemapBlock(lastmod);
  const a = xml.indexOf(SITEMAP_START), b = xml.indexOf(SITEMAP_END);
  if (a >= 0 && b > a) return xml.slice(0, a) + block + xml.slice(b + SITEMAP_END.length);
  // the first version listed /guides on its own line: drop it, the block has it
  return xml.replace(/ *<url><loc>[^<]*\/guides<\/loc>[^\n]*\n/, '').replace('</urlset>', block + '\n</urlset>');
}

// Every file this renders, relative to public/: { 'guides.html': ..., 'guides/debadge.html': ... }
export function renderAll() {
  const files = { 'guides.html': renderHub() };
  for (const g of GUIDES) files[guidePath(g).slice(1) + '.html'] = renderGuide(g);
  return files;
}
