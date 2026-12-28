// Draws "Your build plan" (/plan, docs/BUILD_PLAN.md) from lib/build-plan.mjs. The whole plan is in the address (car, mods and
// experience), so a link to it is all that is shared and nothing is stored here. It never holds a photo.
import { CHECKED } from './ideas.mjs';
import { MOST, buildPlan, planQuery, readPlan } from './build-plan.mjs';
import { quoteForm } from './guides-render.mjs';
import { esc, ld, lightPage } from './site/page.mjs';
import { buildUrl } from '../public/build-selection.js';
import { EXPERIENCE } from '../public/install-guides.js';
import { LEVEL_WORDS } from '../public/mod-guides.js';
import { answers } from '../public/mod-check.js';
import { CHECKED as LAW_CHECKED } from '../public/road-legal.js';

const CALL = { diy: ['diy', 'Do it yourself'], maybe: ['care', 'You could, with care'], fitter: ['shop', 'Use a fitter'] };
const and = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1));
const plural = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many);
const out = (s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a>`;

const STYLE = `<style>
main.page { max-width:860px; }
.acts { display:flex; flex-wrap:wrap; gap:10px; margin:0 0 6px; } .acts .btn { width:auto; flex:0 1 auto; } .say, .lede { overflow-wrap:anywhere; } .say { min-height:24px; margin:6px 0 0; color:var(--muted); font-size:16px; }
.setup { display:grid; gap:12px; background:#fff; border:1px solid var(--line); border-radius:12px; padding:16px; margin:18px 0 0; } .setup input, .setup select { width:100%; min-height:50px; padding:10px 14px; margin-top:6px; } .setup .btn { width:auto; }
.steps { list-style:none; margin:14px 0 0; padding:0; display:grid; gap:12px; }
.step { background:#fff; border:1px solid var(--line); border-radius:12px; padding:16px; } .step h3 { display:flex; gap:10px; align-items:baseline; } .step h3 i { flex:none; min-width:30px; height:30px; padding:0 6px; border-radius:8px; background:var(--ink); color:#fff; font-style:normal; font-size:17px; line-height:30px; text-align:center; }
.step p { margin:8px 0 0; } .step .facts { margin:10px 0 0; } .pill.shop { background:#e4e0f3; color:#33256b; } .step .why { color:var(--muted); font-size:16px; } .step .src { font-size:15px; color:var(--muted); }
.does { display:flex; flex-wrap:wrap; gap:0 18px; margin-top:8px; } .light main .does a { display:inline-flex; align-items:center; min-height:44px; font-weight:600; } .light main .does a.off { color:var(--muted); font-weight:500; margin-left:auto; }
.step details { border-top:1px solid var(--line); margin-top:8px; } .step details p { font-size:16px; } .step details[open] { padding-bottom:4px; }
.ticks { list-style:none; margin:10px 0 0; padding:0; background:#fff; border:1px solid var(--line); border-radius:12px; } .ticks li + li { border-top:1px solid var(--line); } .ticks label { display:flex; gap:12px; align-items:center; min-height:48px; padding:8px 14px; font-weight:400; cursor:pointer; } .ticks input { flex:none; width:22px; height:22px; min-height:0; accent-color:var(--ink); } .ticks small { display:block; color:var(--muted); font-size:15px; }
.box { background:#fff; border:1px solid var(--line); border-radius:12px; padding:16px; margin-top:10px; } .box p { margin:0; } .box p + p { margin-top:10px; } .box ul { margin:0; padding-left:20px; } .box li + li { margin-top:6px; }
.saved { list-style:none; margin:10px 0 0; padding:0; background:#fff; border:1px solid var(--line); border-radius:12px; } .saved li { display:flex; gap:10px; align-items:center; padding:6px 14px; } .saved li + li { border-top:1px solid var(--line); } .light main .saved a { flex:1; min-width:0; min-height:44px; display:flex; flex-direction:column; justify-content:center; text-decoration:none; } .saved a b { text-decoration:underline; text-underline-offset:3px; } .saved a span { color:var(--muted); font-size:15px; } .saved button { flex:none; }
.field { margin-top:12px; } .field input, .field select, .field textarea { width:100%; min-height:50px; padding:10px 14px; margin-top:6px; } .two { display:grid; gap:0 14px; } .hint:empty { display:none; } .hint { color:var(--stop); margin:4px 0 0; } label.check { display:flex; gap:10px; align-items:flex-start; margin-top:14px; } label.check input { flex:none; width:22px; height:22px; min-height:0; margin:2px 0 0; } .hp { position:absolute; left:-9999px; } .jobs { border:0; margin:14px 0 0; padding:0; } .box .btn { width:auto; margin-top:14px; }
.paper { display:none; }
@media (min-width:640px) { .setup { grid-template-columns:1fr 1fr auto; align-items:end; } .two { grid-template-columns:1fr 1fr; } }
@media print {
  @page { margin:14mm; } body.light { background:#fff; font-size:11pt; }
  .site-header, .site-footer, .skip-link, .acts, #fitBtn, .say, .setup, .does, .quote, .screen, .site-banner, .step summary { display:none !important; } .paper { display:block; }
  main.page { max-width:none; padding:0; } .step, .box, .ticks { border-color:#999; } .step, .box, .ticks li { break-inside:avoid; } .step { padding:10px 12px; } .light h1 { font-size:24pt; } .light main h2 { margin-top:18px; break-after:avoid; } .step details { border:0; margin-top:4px; } .step details::details-content { content-visibility:visible; display:block; height:auto; } .ticks label { min-height:0; padding:4px 10px; } .pill { border:1px solid #777; }
}
</style>`;

function step(m, plan, base) {
  const a = m.rule && answers(m.rule), [tone, words] = CALL[m.call], left = plan.mods.filter((x) => x !== m), price = m.prices.map((p) => `${esc(p.label)} <b>${esc(p.text.replace(/^From/, 'from'))}</b> (<a href="${esc(p.source.url)}" target="_blank" rel="noopener" aria-label="Where this price comes from: ${esc(p.source.name)}">${esc(p.source.name.split(':')[0])}</a>)`).join('. ');
  return `<li class="step" id="mod-${esc(m.cat)}">
  <h3><i aria-hidden="true">${m.n}</i> ${esc(m.name)}</h3>
  <div class="facts"><span class="pill ${tone}">${words}</span>${m.time ? `<span class="pill">${esc(m.time)}</span>` : ''}</div>
  <p>${esc(m.why)}</p>${m.order ? `\n  <p class="why">${esc(m.order)}</p>` : ''}
  <p>${price ? price + '.' : 'We don’t have a price we trust for this one.'}</p>
  ${a ? `<p><b>${esc(a.road)}.</b> ${esc(a.mot)}. ${a.insurer === 'Check your policy' ? 'Check your insurance policy' : esc(a.insurer)}.</p>
  <details><summary>The rules and prices in full</summary><p><b>MOT:</b> ${esc(m.rule.mot)}</p><p><b>Law:</b> ${esc(m.rule.law)}</p>${m.rule.insurerNote ? `<p><b>Insurance:</b> ${esc(m.rule.insurerNote)}</p>` : ''}${m.prices.map((p) => `<p><b>${esc(p.label)} ${esc(p.text.replace(/^From/, 'from'))}:</b> ${esc(p.note)}</p>`).join('')}<p class="src">${[...m.rule.sources, ...m.prices.map((p) => p.source)].map(out).join(' · ')}</p></details>` : ''}
  <div class="does">${m.guide ? `<a href="${esc(m.guide.path + (base.car ? '?' + new URLSearchParams({ car: base.car }) : ''))}">${m.call === 'fitter' ? 'What the job involves' : `How to fit it (${esc(LEVEL_WORDS[m.guide.level].toLowerCase())})`}</a>` : ''}<a href="${esc(buildUrl(base.car, [{ mod: m.phrase, fitterOnly: m.call === 'fitter' }]))}" data-parts>Find parts</a>${m.trade ? `<a href="#quote" data-fit="${esc(m.leadKey)}">Get it fitted</a>` : ''}<a class="off" href="/plan?${esc(planQuery({ ...base, picks: left }))}#order" aria-label="Take ${esc(m.name)} out of the plan">Remove</a></div>
</li>`;
}

const FORM = (plan) => quoteForm({ title: 'Get it fitted near me', intro: 'Tick the jobs and we’ll look for up to 3 shops near you that do them. They get in touch with you directly.', before: `<fieldset class="jobs"><legend class="mono">Which jobs?</legend><ul class="ticks">${plan.mods.filter((m) => m.trade).map((m) => `<li><label for="j_${esc(m.cat)}"><input type="checkbox" id="j_${esc(m.cat)}" data-job="${esc(m.leadKey)}" data-name="${esc(m.name)}"${m.call === 'fitter' ? ' checked' : ''}><span>${esc(m.name)}</span></label></li>`).join('')}</ul><p class="hint" data-for="mods"></p></fieldset>` });

const setup = (base, any) => `<form class="setup" id="setup" action="/plan" method="get">
  <div><label for="car">Your car</label><input id="car" name="car" maxlength="60" autocomplete="off" placeholder="e.g. Ford Fiesta" value="${esc(base.car)}"></div>
  <div><label for="xp">Have you worked on a car before?</label><select id="xp" name="xp">${Object.entries(EXPERIENCE).map(([k, v]) => `<option value="${k}"${k === base.xp ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></div>
  ${any ? `<input type="hidden" name="mods" value="${esc(base.picks.map((p) => p.key).join(','))}">` : ''}<button class="btn ghost" type="submit">Update</button>
</form>${base.carLeftOut ? `<p class="say" role="status">We left the car name out because it had ${esc(base.carLeftOut)} in it, and this page can be shared.</p>` : ''}`;

const savedPlans = `<section id="savedBox" class="screen" aria-labelledby="savedHead" hidden><h2 id="savedHead">Your saved plans</h2><p class="help">Kept on this phone or computer only.</p><ul class="saved" id="savedList"></ul></section>`;

export function renderPlan(params) {
  const base = readPlan(params);
  if (!base.picks.length) {
    return lightPage({ title: 'Your build plan | ModDIY', path: '/plan', menu: '/garage', style: STYLE, type: 'website', description: 'Pick your mods and get one plan: what to fit first, what to leave to a fitter, the tools, the MOT and insurance rules, and what it costs.',
      body: `<h1>Your build plan</h1>
<p class="lede">Pick your mods and get one plan: what to fit first, what to leave to a fitter, the tools you need, and the MOT and insurance rules.</p>
${base.unknown.length ? '<p class="notice" role="status">We don’t recognise the mods in that link. Pick them again below.</p>' : ''}
<div class="acts"><a class="btn" href="/garage">Pick your mods</a></div>
${savedPlans}`, end: '<script type="module" src="/plan-page.js"></script>\n' });
  }
  const plan = buildPlan(base), { counts: c } = plan, forCar = base.car ? ' for your ' + base.car : '', url = '/plan?' + planQuery(base), names = (l) => l.map((m) => m.name), said = (l) => and(names(l).map((s) => s.replace(/^[A-Z](?=[a-z])/, (x) => x.toLowerCase())));
  const split = [c.diy && `${c.diy} to do yourself`, c.maybe && `${c.maybe} you could do with care`, c.fitter && `${c.fitter} for a fitter`].filter(Boolean);
  const unpriced = plan.mods.filter((m) => !m.price), tools = plan.tools.length ? `<h2 id="tools">Tools you need</h2>
<p class="help">For the ${c.diy + c.maybe === 1 ? 'job' : 'jobs'} you might do yourself. Tick off what you already have.</p>
<ul class="ticks">${plan.tools.map((t, i) => `<li><label for="t${i}"><input type="checkbox" id="t${i}" data-tool="${esc(t.name)}"><span>${esc(t.name)}${c.diy + c.maybe > 1 ? `<small>${esc(and(t.for))}</small>` : ''}</span></label></li>`).join('')}</ul>
<p class="help">Materials like film, paint and clips are in each guide.</p>` : '';
  const body = `<h1>Your build plan</h1>
<p class="lede">${plural(c.all, 'mod')}${esc(forCar)}: ${and(split)}.</p>
<div class="acts"><button class="btn" type="button" id="save">Save this plan</button><button class="btn ghost" type="button" id="share">Share link</button><button class="btn ghost" type="button" id="print">Print</button><a class="btn ghost" id="change" href="/garage?${esc(planQuery({ car: base.car, picks: base.picks }))}">Change the mods</a></div>
<p class="say" id="say" role="status"></p>
${setup(base, true)}
${base.unknown.length ? `<p class="notice" role="status">We left out ${plural(base.unknown.length, 'mod')} from that link that we don’t recognise.</p>` : ''}
<h2 id="order">${c.all === 1 ? 'The job' : 'Do them in this order'}</h2>
<ol class="steps">
${plan.mods.map((m) => step(m, plan, base)).join('\n')}
</ol>
${tools}
${plan.shops.length ? `<h2 id="shops">Shops you need</h2>
<div class="box"><ul>${plan.shops.map((s) => `<li><b>${esc(s.trade)}:</b> ${esc(said(s.mods))}</li>`).join('')}</ul>${plan.shops.some((s) => s.mods.some((m) => m.trade)) ? '<button class="btn" type="button" id="fitBtn">Ask local fitters for a price</button>' : ''}</div>` : ''}
${plan.mods.some((m) => m.trade) ? FORM(plan) : ''}
<h2 id="cost">What it costs</h2>
<div class="box">${plan.total ? `<p><b>${esc(plan.total.text)} or more</b> for ${esc(said(plan.total.mods))}.</p>${unpriced.length ? `<p>That leaves out ${esc(said(unpriced))}, because we don’t have a price we trust for doing ${unpriced.length === 1 ? 'it' : 'them'} the way we suggest.</p>` : ''}<p class="help">A guide, not a quote. It adds up the lowest price of each job. Checked ${esc(CHECKED)}, and each source is linked above.</p>` : '<p>We don’t have prices we trust for these jobs. Ask two or three shops, or check the parts links above.</p>'}</div>
<h2 id="tell">Before you drive it</h2>
<div class="box">${plan.declare.length ? `<p><b>Tell your insurer</b> about ${esc(said(plan.declare))} before you fit ${plan.declare.length === 1 ? 'it' : 'them'}. If you don’t, they could refuse a claim.</p>` : ''}${plan.ask.length ? `<p><b>Check your policy</b> for ${esc(said(plan.ask))}.</p>` : ''}${plan.dvla.length ? `<p><b>Update your V5C log book</b> with DVLA, because ${esc(said(plan.dvla))} changes the car’s colour.</p>` : ''}<p class="help">Guidance from the UK rules linked under each mod, checked ${esc(LAW_CHECKED)}. It isn’t legal advice. Your MOT tester, insurer and DVLA have the final say.</p></div>
<p class="paper">Made with ModDIY: moddiy.co.uk/plan. Your photo is not part of this plan.</p>
<p class="help screen" style="margin-top:22px">Your photo isn’t part of this plan or its link. The link holds only the car name, the mods and your experience.</p>
${savedPlans}
<script type="application/json" id="pdata">${ld({ url, car: base.car, mods: names(plan.mods), most: MOST })}</script>`;
  return lightPage({ title: `Build plan: ${base.car ? base.car + ', ' : ''}${plural(c.all, 'mod')} | ModDIY`, path: esc(url), menu: '/garage', type: 'website', style: '<meta name="robots" content="noindex">\n' + STYLE, description: `${and(names(plan.mods))}. What to fit first, who should fit it, the tools, and the MOT and insurance rules.`, body, end: '<script type="module" src="/plan-page.js"></script>\n' });
}
