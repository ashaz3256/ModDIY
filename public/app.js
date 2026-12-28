import { normaliseMods, buildUrl, readBuildMods, parseModText } from './build-selection.js';
import { parsePence } from './costs.js';
import { buildTotal, saveBuildCost } from './build-cost.js';
import {
  esc,
  icon,
  searchShell,
  stateBox,
  loading,
  resultsView,
  buildResultsView,
  fitBlock,
  gallery,
  costsView,
  guideHeader,
  manualForm,
  stepView,
  completeView,
  imageDialog,
} from './views.js';

const main = document.querySelector('#content'),
  dialog = document.querySelector('#panel');
let epoch = 0,
  controller = new AbortController(),
  last = null,
  products = [],
  active = null,
  guide = null,
  step = 0,
  finished = false,
  thread = [],
  helpOpen = false,
  photo = null,
  imageTask = null,
  helpBusy = false;
let basePath = location.pathname + location.search;
let comparison = { source: 'all', sort: 'relevance', limit: 8 };
let buildViews = [];
const photoIndices = new Map(),
  costRequests = new Map(),
  fitRequests = new Map();
function readStorage(storage, key, fallback) {
  try {
    return JSON.parse(storage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function writeStorage(storage, key, value) {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {}
}
const prefs = (id) => ({
  owned: [],
  prices: {},
  ...readStorage(localStorage, 'pitlane:shopping:' + id, {}),
});
const savePrefs = (id, value) => writeStorage(localStorage, 'pitlane:shopping:' + id, value);
const progressKey = () => 'pitlane:install:' + active.id + ':' + guide.id;
function saveProgress() {
  writeStorage(localStorage, progressKey(), {
    stepId: guide.steps[step]?.id,
    finished,
    thread,
  });
}
function begin() {
  epoch++;
  controller.abort();
  controller = new AbortController();
  if (dialog.open) dialog.close();
  active = null;
  guide = null;
  photo = null;
  imageTask = null;
  helpOpen = false;
  helpBusy = false;
  thread = [];
  finished = false;
  step = 0;
  photoIndices.clear();
  costRequests.clear();
  fitRequests.clear();
  return epoch;
}
function go(url, replace = false) {
  if (location.pathname + location.search + location.hash !== url)
    history[replace ? 'replaceState' : 'pushState']({}, '', url);
}
async function api(path, data, signal = controller.signal) {
  const res = await fetch(
    '/api/' + path,
    data == null
      ? { signal }
      : {
          signal,
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        },
  );
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error)
    throw Object.assign(new Error(json.error || ([502, 504].includes(res.status) ? 'The connection timed out while searching suppliers. Retry this modification.' : 'Search request failed (HTTP ' + res.status + '). Please retry.')), {
      status: res.status,
      code: json.code,
    });
  return json;
}
function top() {
  window.scrollTo(0, 0);
}
function shell(car = '', mod = '', mods = null) {
  main.innerHTML = searchShell(car, mod, mods);
  document.title = 'Product finder · ModDIY';
}
function results() {
  return document.querySelector('#results');
}
function paint(data) {
  products = data.products.map((p) => ({
    ...p,
    fit: prefs(p.id).fit || p.fit,
  }));
  if (data.groups)
    data = {
      ...data,
      groups: data.groups.map((g) => ({
        ...g,
        products: (g.products || []).map((p) => ({ ...p, fit: prefs(p.id).fit || p.fit })),
      })),
    };
  last = { ...data, products, path: basePath, time: data.time || Date.now() };
  writeStorage(sessionStorage, 'pitlane:last-search', last);
  renderResults();
}
function renderResults() {
  if (last?.groups) {
    const total = buildTotal(last.groups);
    results().innerHTML = buildResultsView(last.groups, buildViews, total);
    // once every mod has been searched, keep the total so the studio and its share card can show it
    if (last.groups.every((g) => ['ready', 'error'].includes(g.status)) && total.totalPence != null) {
      saveBuildCost(localStorage, last.car, last.mods, total);
      const key = last.path + '|' + total.totalPence;
      if (readStorage(sessionStorage, 'moddiy:priced', '') !== key) { writeStorage(sessionStorage, 'moddiy:priced', key); window.modTrack?.('build_priced'); }
    }
    return;
  }
  results().innerHTML = resultsView(
    products,
    last.kind,
    last.checked,
    last.notice,
    last.sources,
    comparison,
  );
}
async function runSearch(car, mod, { navigate = true, useCache = false } = {}) {
  let selections;
  try {
    selections = parseModText(mod);
  } catch (e) {
    begin();
    shell(car, mod);
    results().innerHTML = stateBox('Check your modifications', e.message);
    return;
  }
  if (selections.length > 1) return runBuild(car, selections, { navigate, useCache });
  const version = begin();
  products = [];
  last = null;
  comparison = { source: 'all', sort: 'relevance', limit: 8 };
  if (navigate) {
    basePath = '/build?' + new URLSearchParams({ car, mod });
    go(basePath);
  }
  shell(car, mod);
  if (navigate) { results().tabIndex = -1; results().focus({ preventScroll: true }); }
  if (!car.trim() || !mod.trim()) {
    results().innerHTML = stateBox(
      car.trim() ? 'What do you want to fit?' : 'Which car is it for?',
      car.trim() ? 'Type the part above, then tap Find all parts.' : 'Type your car above, then tap Find all parts.',
      car.trim() ? 'focus-mod' : 'focus-car',
      car.trim() ? 'Add the part' : 'Add your car',
    );
    return;
  }
  if (useCache) {
    const cached = readStorage(sessionStorage, 'pitlane:last-search', null);
    if (cached?.path === basePath && cached.products?.length && Date.now() - cached.time < 480000) {
      paint(cached);
      return;
    }
  }
  results().innerHTML = loading(
    'Checking marketplaces & UK specialists…',
    'Comparing listings from eBay UK, AliExpress and specialist retailers. Checking their variants and fitment can take a few minutes.',
  );
  try {
    const data = await api('search', { car, mod });
    if (version === epoch) paint({ ...data, car, mod, kind: 'live' });
  } catch (e) {
    if (version === epoch)
      results().innerHTML = stateBox(
        'Search unavailable',
        e.message,
        'retry-search',
        'Retry search',
        'warning-circle',
      );
  }
}
async function runBuild(car, items, { navigate = true, useCache = false, retry = null } = {}) {
  let mods;
  try {
    mods = normaliseMods(items);
  } catch (e) {
    begin();
    shell(car);
    results().innerHTML = stateBox('Check your build', e.message);
    return;
  }
  const version = begin();
  const oldPath = basePath;
  if (navigate) {
    basePath = buildUrl(car, mods);
    go(basePath);
  }
  const cached = useCache ? readStorage(sessionStorage, 'pitlane:last-search', null) : null;
  const reusable = cached?.path === basePath && Date.now() - cached.time < 480000;
  if (oldPath !== basePath || !useCache) buildViews = [];
  products = [];
  last = null;
  shell(car, '', mods);
  if (!car.trim() || !mods.length) {
    results().innerHTML = stateBox(
      'Complete your build',
      'Enter your car and keep one modification per line.',
      'focus-car',
      'Enter your car',
    );
    return;
  }
  const groups = mods.map((item, i) => {
    const old = reusable && cached.groups?.[i];
    if (
      old &&
      old.mod === item.mod &&
      retry !== i &&
      (old.status === 'ready' || (retry != null && old.status === 'error'))
    )
      return old;
    return { ...item, status: 'waiting', products: [] };
  });
  const publish = () => {
    if (version !== epoch) return;
    paint({
      car,
      mod: '',
      mods,
      groups,
      products: groups.flatMap((g) => g.products || []),
      kind: 'live',
    });
  };
  publish();
  // Start the whole build with a bounded pool; one slow supplier cannot block every mod.
  let next = 0;
  async function worker() {
    while (next < groups.length && version === epoch) {
      const i = next++;
      if (groups[i].status !== 'waiting') continue;
      groups[i].status = 'loading';
      publish();
      try {
        const data = await api('search', { car, mod: mods[i].mod });
        if (version !== epoch) return;
        groups[i] = { ...mods[i], ...data, status: 'ready' };
      } catch (e) {
        if (version !== epoch) return;
        groups[i] = { ...mods[i], status: 'error', error: e.message, products: [] };
      }
      publish();
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, groups.length) }, worker));
}
async function example(query = '', legacyStep = '') {
  const version = begin();
  comparison = { source: 'all', sort: 'relevance', limit: 8 };
  products = [];
  last = null;
  shell();
  results().innerHTML = loading('Opening the saved example…');
  try {
    const p = await api('example' + query);
    if (version !== epoch) return;
    shell();                                                 // empty boxes: the example is not the visitor's car
    paint({ products: [p], kind: 'example', car: '', mod: '' });
    if (legacyStep) openInstall(p, { legacyStep });
  } catch (e) {
    if (version === epoch)
      results().innerHTML = stateBox(
        'Saved selection unavailable',
        e.message,
        'focus-car',
        'Search for a product',
      );
  }
}
function backResults() {
  go(basePath);
  const previous = last;
  if (previous?.path === basePath) {
    begin();
    if (previous.groups?.some((g) => ['loading', 'waiting'].includes(g.status)))
      return runBuild(previous.car, previous.mods, { navigate: false, useCache: true });
    shell(previous.car, previous.mod, previous.mods);
    paint(previous);
    top();
    return;
  }
  route(true);
}
async function route(useCache = false) {
  basePath = location.pathname + location.search;
  const params = new URLSearchParams(location.search),
    hash = location.hash.slice(1);
  const car = params.get('car') || '',
    mod = params.get('mod') || '';
  let mods;
  try {
    mods = readBuildMods(params);
  } catch (e) {
    begin();
    shell(car);
    results().innerHTML = stateBox('Check your build link', e.message);
    return;
  }
  const live = params.has('car') || params.has('mod') || params.has('mods');
  const match = hash.match(/^install\/([a-f0-9]{32})$/);
  if (match) {
    const v = begin();
    main.innerHTML = loading('Resuming your installation…');
    try {
      const p = await api('products/' + match[1]);
      if (v !== epoch) return;
      if (live && p.car.toLowerCase() !== car.trim().replace(/\s+/g, ' ').toLowerCase()) {
        go(basePath, true);
        return mods
          ? runBuild(car, mods, { navigate: false })
          : runSearch(car, mod, { navigate: false });
      }
      last = readStorage(sessionStorage, 'pitlane:last-search', null);
      return openInstall(p, { navigate: false });
    } catch (e) {
      if (v === epoch)
        main.innerHTML = stateBox(
          'Install unavailable',
          e.message,
          'back-results',
          'Back to products',
        );
    }
    return;
  }
  if (mods) return runBuild(car, mods, { navigate: false, useCache });
  if (live) return runSearch(car, mod, { navigate: false, useCache });
  if (
    location.pathname === '/build' &&
    !['vehicle_id', 'mod_id', 'finish'].some((k) => params.has(k))
  )
    return runSearch('', '', { navigate: false });
  return example(
    location.pathname === '/build' ? location.search : '',
    hash === 'install' || hash === 'complete' || hash.startsWith('install/') ? hash : '',
  );
}
async function openInstall(
  p,
  { navigate = true, manualUrl, booklet, legacyStep, lookup = false } = {},
) {
  const v = begin();
  active = p;
  if (navigate) go(basePath + '#install/' + p.id);
  main.innerHTML = guideHeader(p);
  document.title = 'Installation guide · ModDIY';
  top();
  const body = document.querySelector('#install-body');
  body.innerHTML = loading(
    manualUrl || booklet ? 'Checking the booklet…' : 'Opening the fitting guide…',
    p.saved ? '' : 'Matching the instructions to this product and variant.',
  );
  const oldId =
    !manualUrl && !booklet && !lookup
      ? readStorage(localStorage, 'pitlane:guide:' + p.id, null)
      : null;
  try {
    let g;
    try {
      g = await api('guide', {
        productId: p.id,
        guideId: oldId,
        manualUrl,
        booklet,
      });
    } catch (e) {
      if (e.status !== 404 || !oldId || v !== epoch) throw e;
      g = await api('guide', { productId: p.id });
    }
    if (v !== epoch) return;
    if (!g.available) {
      body.innerHTML = manualForm(g.check, p);
      return;
    }
    guide = g;
    writeStorage(localStorage, 'pitlane:guide:' + p.id, g.id);
    const progress = readStorage(localStorage, progressKey(), {});
    step = Math.max(
      0,
      g.steps.findIndex((s) => s.id === progress.stepId),
    );
    finished = Boolean(progress.finished);
    thread = Array.isArray(progress.thread)
      ? progress.thread.filter((t) => t.productId === p.id && t.guideId === g.id)
      : [];
    if (legacyStep) {
      finished = legacyStep === 'complete';
      step = Math.max(
        0,
        g.steps.findIndex((s) => s.id === legacyStep.split('/')[1]),
      );
    }
    saveProgress();
    paintStep();
    document.querySelector('#step-title')?.focus({ preventScroll: true });
  } catch (e) {
    if (v === epoch) body.innerHTML = manualForm(e.message, p);
  }
}
function paintStep() {
  document.querySelector('#install-body').innerHTML = finished
    ? completeView(guide)
    : stepView(active, guide, step, helpOpen, thread);
}
function moveStep(delta) {
  if (!guide) return;
  if (step === 0 && delta === -1) {
    backResults();
    return;
  }
  if (step + delta >= guide.steps.length) finished = true;
  else step += delta;
  photo = null;
  imageTask = null;
  helpOpen = false;
  helpBusy = false;
  saveProgress();
  paintStep();
  top();
  document.querySelector('#step-title')?.focus({ preventScroll: true });
}
function getCard(el) {
  return el.closest('[data-product]');
}
function productOf(card) {
  return products.find((p) => p.id === card?.dataset.product);
}
async function renderCosts(card, p, save) {
  const slot = card.querySelector('.cost-slot'),
    v = epoch,
    n = (costRequests.get(p.id) || 0) + 1;
  costRequests.set(p.id, n);
  const current = save || prefs(p.id);
  if (!slot.innerHTML) slot.innerHTML = loading('Calculating costs…');
  try {
    const data = await api('costs', {
      productId: p.id,
      guideId: readStorage(localStorage, 'pitlane:guide:' + p.id, null),
      owned: current.owned,
      prices: current.prices,
    });
    if (v !== epoch || n !== costRequests.get(p.id)) return;
    if (save)
      savePrefs(p.id, {
        ...prefs(p.id),
        owned: current.owned,
        prices: current.prices,
      });
    const ticked = document.activeElement?.dataset?.owned;
    slot.innerHTML = costsView(p, data, current);
    if (ticked) slot.querySelector('[data-owned="' + CSS.escape(ticked) + '"]')?.focus({ preventScroll: true });   // stay on the tool just ticked
  } catch (e) {
    if (v === epoch && n === costRequests.get(p.id))
      slot.innerHTML = stateBox(
        'Cost details unavailable',
        e.message,
        'retry-costs',
        'Retry costs',
      );
  }
}
async function resolveFit(form) {
  const card = getCard(form),
    p = productOf(card),
    answer = form.elements.answer.value,
    v = epoch,
    n = (fitRequests.get(p.id) || 0) + 1;
  fitRequests.set(p.id, n);
  form.querySelector('.form-status').textContent = 'Checking the listing…';
  try {
    const fit = await api('fitment', { productId: p.id, answer });
    if (v !== epoch || n !== fitRequests.get(p.id)) return;
    p.fit = fit;
    savePrefs(p.id, { ...prefs(p.id), fit });
    const slot = card.querySelector('.fit-slot');
    slot.innerHTML = fitBlock(p); slot.tabIndex = -1; slot.focus({ preventScroll: true });
  } catch (e) {
    if (v === epoch && n === fitRequests.get(p.id))
      form.querySelector('.form-status').textContent = e.message;
  }
}
function showImage(title, url, alt, source) {
  dialog.innerHTML = imageDialog(title, url, alt, source);
  dialog.showModal();
}
function readFileData(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = reject;
    fr.readAsDataURL(file);
  });
}
async function attachPhoto(file) {
  const promise = {};
  imageTask = promise;
  photo = null;
  const box = document.querySelector('#attachment'),
    v = epoch,
    stepId = guide.steps[step].id;
  box.replaceChildren();
  if (!file) {
    imageTask = null;
    return;
  }
  try {
    if (
      !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
      file.size > 16 * 1024 * 1024
    )
      throw new Error('Choose a JPEG, PNG or WebP under 16 MB.');
    const image = new Image();
    image.src = await readFileData(file);
    await image.decode();
    const scale = Math.min(1, 1280 / Math.max(image.width, image.height)),
      canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    if (v !== epoch || guide.steps[step].id !== stepId || imageTask !== promise) return;
    photo = canvas.toDataURL('image/jpeg', 0.82);
    box.innerHTML = `<div class="attached"><img alt="Attached photo" src="${photo}"><span>${esc(file.name)}</span><button class="icon-btn" type="button" aria-label="Remove photo" data-action="remove-photo">${icon('x')}</button></div>`;
  } catch (e) {
    if (v === epoch && imageTask === promise)
      box.textContent = e.message || 'This image could not be opened.';
  } finally {
    if (imageTask === promise) imageTask = null;
  }
}
async function ask(form) {
  if (!guide || helpBusy || imageTask) return;
  const s = guide.steps[step],
    q = form.querySelector('textarea').value.trim(),
    v = epoch,
    p = active,
    g = guide;
  if (!q) {
    form.querySelector('#help-status').textContent = 'Enter a question about this step.';
    return;
  }
  helpBusy = true;
  const btn = form.querySelector('#ask-button');
  btn.disabled = true;
  btn.textContent = 'Checking the guide…';
  try {
    const r = await api('help', {
      productId: p.id,
      guideId: g.id,
      stepId: s.id,
      question: q,
      photo,
      history: thread.slice(-5),
    });
    if (v !== epoch) return;
    thread = [
      ...thread,
      {
        productId: p.id,
        guideId: g.id,
        stepId: s.id,
        question: q,
        answer: r.answer,
        mode: r.mode,
        notice: r.notice,
      },
    ].slice(-50);
    saveProgress();
    if (s.id === guide.steps[step].id && helpOpen) {
      photo = null;
      paintStep();
      const said = [...document.querySelectorAll('.exchange')].at(-1);
      if (said) { said.tabIndex = -1; said.focus({ preventScroll: true }); said.scrollIntoView({ block: 'nearest' }); }
    }
  } catch (e) {
    if (v === epoch && form.isConnected) form.querySelector('#help-status').textContent = e.message;
  } finally {
    if (v === epoch && s.id === guide.steps[step].id) {
      helpBusy = false;
      if (btn.isConnected) {
        btn.disabled = false;
        btn.textContent = 'Ask about this step';
      }
    }
  }
}
document.addEventListener('keydown', (e) => {
  if (
    e.key === 'Enter' &&
    !e.shiftKey &&
    !e.isComposing &&
    e.target.matches('#search-form textarea')
  ) {
    e.preventDefault();
    e.target.form.requestSubmit();
  }
});
document.addEventListener('submit', (e) => {
  const f = e.target;
  e.preventDefault();
  if (f.id === 'search-form') {
    const car = f.elements.car.value.trim(),
      mod = f.elements.mod.value.trim();
    let items;
    try {
      items = parseModText(mod, JSON.parse(f.dataset.mods || '[]'));
    } catch (error) {
      results().innerHTML = stateBox('Check your modifications', error.message);
      return;
    }
    if (f.dataset.build === 'true' || items.length > 1) return runBuild(car, items);
    return runSearch(car, mod);
  }
  if (f.classList.contains('fit-form')) return resolveFit(f);
  if (f.id === 'help-form') return ask(f);
  if (f.id === 'manual-form')
    return openInstall(active, {
      manualUrl: f.querySelector('input').value.trim(),
    });
  if (f.classList.contains('prices-form')) {
    const c = getCard(f),
      p = productOf(c),
      current = prefs(p.id),
      prices = {};
    for (const input of f.querySelectorAll('input')) {
      try {
        const val = parsePence(input.value);
        if (val != null) prices[input.name] = val;
      } catch (err) {
        f.querySelector('.form-status').textContent = err.message;
        input.focus();
        return;
      }
    }
    return renderCosts(c, p, { ...current, prices }).then(() => c.querySelector('.prices-form button')?.closest('details')?.querySelector('summary')?.focus({ preventScroll: true }));
  }
});
document.addEventListener('change', async (e) => {
  const el = e.target;
  if (el.id.endsWith('result-source') || el.id.endsWith('result-sort')) {
    const index = el.closest('[data-mod-index]')?.dataset.modIndex;
    const view =
      index == null
        ? comparison
        : (buildViews[index] ||= { source: 'all', sort: 'relevance', limit: 3 });
    view[el.id.endsWith('result-source') ? 'source' : 'sort'] = el.value;
    view.limit = index == null ? 8 : 3;
    renderResults();
    document.getElementById(el.id)?.focus({ preventScroll: true });
    return;
  }
  if (el.matches('[data-owned]')) {
    const card = getCard(el),
      p = productOf(card),
      current = prefs(p.id);
    const owned = [...card.querySelectorAll('[data-owned]:checked')].map((x) => x.dataset.owned);
    return renderCosts(card, p, { ...current, owned });
  }
  if (el.id === 'help-photo') return attachPhoto(el.files[0]);
  if (el.id === 'booklet' && el.files[0]) {
    const f = el.files[0],
      v = epoch,
      p = active,
      status = document.querySelector('#manual-status');
    if (f.size > 12 * 1024 * 1024) {
      status.textContent = 'Choose a PDF under 12 MB.';
      return;
    }
    try {
      let data = await readFileData(f);
      if (v !== epoch) return;
      if (!data.startsWith('data:application/pdf;base64,') && /\.pdf$/i.test(f.name))
        data = 'data:application/pdf;base64,' + data.split(',')[1];
      return openInstall(p, { booklet: data });
    } catch {
      if (v === epoch) status.textContent = 'The booklet could not be opened.';
    }
  }
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-action]');
  if (!b) return;
  const card = getCard(b),
    p = productOf(card);
  switch (b.dataset.action) {
    case 'jump-mod':
      e.preventDefault();
      document.getElementById('build-mod-' + b.dataset.index)?.scrollIntoView({ block: 'start' });
      return;
    case 'retry-mod': {
      const index = Number(b.closest('[data-mod-index]').dataset.modIndex);
      return runBuild(last.car, last.mods, { navigate: false, useCache: true, retry: index });
    }
    case 'show-more': {
      const index = b.closest('[data-mod-index]')?.dataset.modIndex;
      const view =
        index == null
          ? comparison
          : (buildViews[index] ||= { source: 'all', sort: 'relevance', limit: 3 });
      const previous = view.limit;
      view.limit += 8;
      renderResults();
      const scope =
        index == null ? document : document.querySelector('[data-mod-index="' + index + '"]');
      const first = scope.querySelectorAll('.kit-group')[previous];
      if (first) { first.tabIndex = -1; first.focus({ preventScroll: true }); first.scrollIntoView({ block: 'start' }); }
      return;
    }
    case 'example':
      e.preventDefault();
      basePath = '/demo';
      go(basePath);
      top();
      return example();
    case 'focus-car':
      return document.querySelector('#car')?.focus();
    case 'focus-mod':
      return document.querySelector('#mod')?.focus();
    case 'retry-search':
      return document.querySelector('#search-form')?.requestSubmit();
    case 'back-results':
      return backResults();
    case 'install':
      return openInstall(p);
    case 'watch':
      return watchPrice(b, card, p);
    case 'retry-guide':
      return openInstall(active, { lookup: true });
    case 'prev':
      return moveStep(-1);
    case 'next':
      return moveStep(1);
    case 'restart-guide':
      finished = false;
      step = 0;
      saveProgress();
      paintStep();
      document.querySelector('#step-title')?.focus({ preventScroll: true });
      return;
    case 'help':
      helpOpen = !helpOpen;
      photo = null;
      imageTask = null;
      paintStep();
      if (helpOpen) document.querySelector('#question').focus({ preventScroll: true });
      return;
    case 'remove-photo':
      document.querySelector('#help-photo').value = '';
      return attachPhoto(null);
    case 'fit-toggle': {
      const f = card.querySelector('.fit-form');
      f.hidden = !f.hidden;
      b.setAttribute('aria-expanded', String(!f.hidden));
      if (!f.hidden) f.elements.answer.focus();
      return;
    }
    case 'costs': {
      const slot = card.querySelector('.cost-slot');
      slot.hidden = !slot.hidden;
      b.setAttribute('aria-expanded', String(!slot.hidden));
      b.lastElementChild.className = 'ph ph-' + (slot.hidden ? 'plus' : 'minus');
      if (!slot.hidden) renderCosts(card, p);
      return;
    }
    case 'retry-costs':
      return renderCosts(card, p);
    case 'gallery': {
      const i = Number(b.dataset.index);
      photoIndices.set(p.id, i);
      card.querySelector('.gallery').outerHTML = gallery(p, i);
      card.querySelector('.thumb[aria-pressed=true]')?.focus({ preventScroll: true });
      return;
    }
    case 'zoom': {
      const img = p.photos[photoIndices.get(p.id) || 0];
      return showImage(img.label, img.url, img.alt, img.source || p.url);
    }
    case 'diagram': {
      const s = guide.steps[step],
        d = guide.diagrams[s.diagram];
      return showImage(d.title, d.image, d.alt, s.sourceUrl);
    }
    case 'close':
      return dialog.close();
  }
});
// Price-drop alert for one listing (lib/price-watch.mjs): checked once a day, emailed when the cheapest price drops.
async function watchPrice(button, card, p) {
  const out = card.querySelector('.watch-status');
  button.disabled = true;
  out.textContent = 'Saving…';
  try {
    const auth = await import('/auth.js').catch(() => null);
    const r = await fetch('/api/price-watches', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(auth ? await auth.authHeaders() : {}) },
      body: JSON.stringify({ productId: p.id }),
    });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) {
      out.innerHTML = 'Log in to get price alerts. <a href="/login?next=' + encodeURIComponent(location.pathname + location.search) + '">Log in</a>';
      button.disabled = false;
      return;
    }
    if (!r.ok) throw new Error(j.error || 'The alert was not saved. Try again.');
    button.innerHTML = icon('check') + 'Watching this price';
    out.innerHTML = (j.emailOn ? 'We check once a day and email you if the cheapest listing for this part drops.' : 'We check once a day. Drops show on your profile.') + ' <a href="/profile">Your saved parts</a>';
  } catch (e) {
    out.textContent = e.message;
    button.disabled = false;
  }
}
document.addEventListener(
  'error',
  (e) => {
    if (!(e.target instanceof HTMLImageElement)) return;
    if (e.target.closest('.photo-main')) {
      const card = getCard(e.target);
      card?.querySelector('.gallery')?.remove();
      card?.querySelector('.product-main')?.classList.add('no-photo');
    } else e.target.hidden = true;
  },
  true,
);
document.querySelector('.skip-link').addEventListener('click', (e) => {
  e.preventDefault();
  main.focus();
});
window.addEventListener('popstate', () => route(true));
route();
