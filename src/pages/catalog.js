// /shop — catalogue with filters kept in the URL (pushState on change, replaceState while typing a price,
// popstate restores filters), so filtered pages can be bookmarked and shared.
import { apiRequest } from '../api.js';
import { loadSettings, state } from '../state.js';
import { icon } from '../lib/icons.js';
import { escapeHtml } from '../lib/escape.js';
import { debounce, formatCedis } from '../lib/format.js';
import { productCard, skeletonCards } from '../components/product-card.js';
import { stars } from '../components/stars.js';
import { makeOptions, modelOptions, yearOptions } from '../components/vehicle-search.js';
import { navigate, replaceQuery } from '../router.js';
import { setMeta } from '../lib/seo.js';

const LIMIT = 12;
const SORTS = [['popular', 'Most popular'], ['newest', 'Newest'], ['price_low', 'Price: low to high'], ['price_high', 'Price: high to low'], ['top_rated', 'Top rated']];
const PRESETS = [[0, 1000, 'Under ₵1,000'], [1000, 2000, '₵1,000 – ₵2,000'], [2000, 3000, '₵2,000 – ₵3,000'], [3000, 0, '₵3,000+']];
const LIST_KEYS = ['makes', 'brand', 'condition'];
const CAR_BRANDS_SHOWN = 8;

let root;
let settings;
let request = 0;
let lastType = null;
let makeCounts = {};
let showAllCarBrands = false;

const q = () => new URLSearchParams(location.search);
const list = (params, key) => (params.get(key) || '').split(',').filter(Boolean);

function pushParams(params, { keepPage = false } = {}) {
  if (!keepPage) params.delete('page');
  for (const [k, v] of [...params.entries()]) if (v === '') params.delete(k);
  const s = params.toString();
  navigate(`/shop${s ? `?${s}` : ''}`);
}

export async function render(main) {
  root = main;
  main.innerHTML = `
    <div class="container page-head">
      <nav class="breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a>${icon('chev-right')}<span aria-current="page" data-crumb>Shop</span></nav>
      <div class="count-head"><span class="count-num" data-count aria-hidden="true">·</span><h1 class="count-label" data-title>All<br>products</h1></div>
      <div class="chip-row" data-cat-chips aria-label="Categories"></div>
    </div>
    <div class="container catalog">
      <div class="filters-drawer" data-drawer>
        <aside class="filters-panel" aria-label="Filters" id="filters-panel">
          <div class="modal-grabber" aria-hidden="true"></div>
          <div class="drawer-head"><h2>Filters</h2><button type="button" class="icon-btn" data-close-drawer aria-label="Close filters">${icon('close')}</button></div>
          <form class="filters" data-filters novalidate></form>
          <div class="drawer-foot">
            <button type="button" class="btn btn-outline" data-reset>Reset</button>
            <button type="button" class="btn btn-green" data-close-drawer data-show-results>Show results</button>
          </div>
        </aside>
      </div>
      <div>
        <div class="results-bar">
          <p class="result-count" data-result-count aria-live="polite">Loading radiators…</p>
          <div class="results-tools">
            <button type="button" class="btn btn-outline btn-sm" data-open-drawer aria-controls="filters-panel" style="display:none">${icon('sliders')} Filters <span data-filter-count></span></button>
            <label class="sr-only" for="sort">Sort by</label>
            <select id="sort" class="select" data-sort>${SORTS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>
          </div>
        </div>
        <div class="active-filters" data-active></div>
        <div class="product-grid" data-grid>${skeletonCards(8)}</div>
        <nav class="pagination" data-pages aria-label="Pages"></nav>
      </div>
    </div>`;

  const mq = window.matchMedia('(max-width: 1023.98px)');
  const toggleBtn = () => { main.querySelector('[data-open-drawer]').style.display = mq.matches ? '' : 'none'; };
  toggleBtn();
  mq.addEventListener('change', toggleBtn);

  bindStatic(main);
  settings = await loadSettings().catch(() => ({}));
  if (!main.isConnected) return undefined;
  lastType = null;
  lastPage = null;
  update();
  return () => mq.removeEventListener('change', toggleBtn);
}

export function update() {
  if (!root?.isConnected) return;
  const params = q();
  const type = params.get('type') || '';
  if (type !== lastType) {
    lastType = type;
    makeCounts = {};
    renderFilters(params);
  }
  syncControls(params);
  renderHead(params);
  load(params);
  const page = params.get('page') || '1';
  if (lastPage !== null && page !== lastPage) {
    root.querySelector('.catalog').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  lastPage = page;
}
let lastPage = null;

// ---------- Rendering ----------
function renderHead(params) {
  const type = params.get('type');
  const search = params.get('search');
  const category = params.get('category');
  const title = search ? `Results for<br>“${escapeHtml(search)}”`
    : category ? escapeHtml(category).replace(' ', '<br>')
      : params.get('make') ? `${escapeHtml(params.get('make'))}<br>radiators`
        : 'All<br>radiators';
  root.querySelector('[data-title]').innerHTML = title;
  const plain = root.querySelector('[data-title]').innerHTML.replace(/<br>/g, ' ').replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  root.querySelector('[data-crumb]').textContent = plain;
  setMeta({
    title: search ? `Search: ${search}` : category ? `${category} radiators` : params.get('make') ? `${params.get('make')} radiators` : 'Car radiators',
    description: `${plain} at Never Ends Enterprise, Abossey Okai, Accra. Find the radiator for your car by brand, model and year, then chat with us on WhatsApp.`,
    path: `/shop${location.search}`,
  });

  const cats = settings.part_categories || [];
  const chipUrl = (c) => {
    const p = q();
    if (c) p.set('category', c); else p.delete('category');
    p.delete('page');
    return `/shop?${p}`;
  };
  root.querySelector('[data-cat-chips]').innerHTML = [
    `<a class="chip ${!category ? 'is-active' : ''}" href="${escapeHtml(chipUrl(''))}" ${!category ? 'aria-current="true"' : ''}>All vehicle types</a>`,
    ...cats.map((c) => `<a class="chip ${c === category ? 'is-active' : ''}" href="${escapeHtml(chipUrl(c))}" ${c === category ? 'aria-current="true"' : ''}>${escapeHtml(c)}</a>`),
  ].join('');
  root.querySelector('[data-cat-chips] .is-active')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}

function renderFilters(params) {
  const form = root.querySelector('[data-filters]');
  const tax = settings.vehicle_taxonomy || {};
  const type = params.get('type') || '';
  form.innerHTML = `
    <div class="filter-card">
      <h3>Your car <button type="button" class="link-btn" data-clear="make,model,year">Clear</button></h3>
      <div class="field"><label class="sr-only" for="f-make">Brand</label><select id="f-make" name="make" class="select">${makeOptions(tax)}</select></div>
      <div class="field"><label class="sr-only" for="f-model">Model</label><select id="f-model" name="model" class="select"></select></div>
      <div class="field"><label class="sr-only" for="f-year">Year</label><select id="f-year" name="year" class="select"></select></div>
    </div>
    <div class="filter-card">
      <h3>Price range (₵) <button type="button" class="link-btn" data-clear="min,max">Reset</button></h3>
      <div class="price-inputs">
        <label class="sr-only" for="f-min">Minimum price</label><input id="f-min" name="min" class="input" type="number" inputmode="numeric" min="0" placeholder="Min" />
        <span aria-hidden="true">–</span>
        <label class="sr-only" for="f-max">Maximum price</label><input id="f-max" name="max" class="input" type="number" inputmode="numeric" min="0" placeholder="Max" />
      </div>
      <div class="price-presets">${PRESETS.map(([a, b, l]) => `<button type="button" class="chip" data-preset="${a}-${b}">${l}</button>`).join('')}</div>
    </div>
    <div class="filter-card">
      <h3>Customer rating</h3>
      <div class="rating-options" role="radiogroup" aria-label="Minimum rating">
        ${[[4, '& up'], [3, '& up'], [0, 'Any rating']].map(([n, l]) => `
          <label><input type="radio" name="min_rating" value="${n || ''}" /> ${n ? stars(n, { label: false }) : ''} <span>${n ? `${n} stars ${l}` : l}</span></label>`).join('')}
      </div>
    </div>
    <div class="filter-card">
      <h3>Condition</h3>
      ${['New', 'Used', 'Refurbished'].map((c) => `<label class="check"><input type="checkbox" name="condition" value="${c}" /> ${c}</label>`).join('')}
    </div>
    <div class="filter-card" data-brand-card>
      <h3>Car brand <button type="button" class="link-btn" data-clear="makes">Reset</button></h3>
      <div class="brand-list" data-brands></div>
      <button type="button" class="link-btn brand-more" data-brands-more hidden></button>
    </div>
    <div class="filter-card">
      <label class="switch" style="justify-content:space-between"><span>In stock only</span><input type="checkbox" name="in_stock" value="1" /></label>
    </div>`;
}

function renderBrands(params) {
  const host = root.querySelector('[data-brands]');
  if (!host) return;
  const selected = list(params, 'makes');
  const all = [...new Set([...Object.keys(settings?.vehicle_taxonomy || {}), ...selected])]
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  if (!all.length) { host.innerHTML = '<p class="muted" style="font-size:var(--fs-sm)">No car brands yet.</p>'; return; }
  // Collapsed: the first few A–Z plus any ticked brand, so a selection is never hidden.
  const shown = showAllCarBrands ? all : all.filter((m, i) => i < CAR_BRANDS_SHOWN || selected.includes(m));
  host.innerHTML = shown.map((m) => {
    const n = makeCounts[m];
    return `<label class="check"><input type="checkbox" name="makes" value="${escapeHtml(m)}" ${selected.includes(m) ? 'checked' : ''} /> ${escapeHtml(m)}${n ? `<span class="check-count">${n}</span>` : ''}</label>`;
  }).join('');
  const more = root.querySelector('[data-brands-more]');
  more.hidden = all.length <= CAR_BRANDS_SHOWN;
  more.textContent = showAllCarBrands ? 'Show fewer' : `Show all ${all.length} car brands`;
  more.setAttribute('aria-expanded', String(showAllCarBrands));
}

function syncControls(params) {
  const form = root.querySelector('[data-filters]');
  const tax = settings.vehicle_taxonomy || {};
  const type = params.get('type') || '';
  form.querySelectorAll('[data-type]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.type === type)));
  form.make.value = params.get('make') || '';
  form.model.innerHTML = modelOptions(tax, form.make.value, params.get('model') || '');
  form.model.disabled = !form.make.value;
  form.year.innerHTML = yearOptions(tax, form.make.value, params.get('year') || '');
  form.year.disabled = !form.make.value;
  if (document.activeElement !== form.min) form.min.value = params.get('min') || '';
  if (document.activeElement !== form.max) form.max.value = params.get('max') || '';
  const mr = params.get('min_rating') || '';
  form.querySelectorAll('[name="min_rating"]').forEach((r) => { r.checked = r.value === mr; });
  const conds = list(params, 'condition');
  form.querySelectorAll('[name="condition"]').forEach((c) => { c.checked = conds.includes(c.value); });
  form.in_stock.checked = params.get('in_stock') === '1';
  const min = params.get('min') || '0';
  const max = params.get('max') || '0';
  form.querySelectorAll('[data-preset]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.preset === `${min}-${max}`)));
  renderBrands(params);
  root.querySelector('[data-sort]').value = params.get('sort') || 'popular';
  renderActive(params);
}

function renderActive(params) {
  const chips = [];
  const add = (label, key, value) => chips.push(`<button type="button" class="chip" data-remove="${key}" data-value="${escapeHtml(value || '')}">${escapeHtml(label)} ${icon('close')}<span class="sr-only">Remove filter</span></button>`);
  if (params.get('search')) add(`“${params.get('search')}”`, 'search');
  if (params.get('featured')) add('Featured', 'featured');
  if (params.get('make')) add([params.get('make'), params.get('model'), params.get('year')].filter(Boolean).join(' '), 'make,model,year');
  if (params.get('min') || params.get('max')) {
    const min = params.get('min');
    const max = params.get('max');
    add(min && max ? `${formatCedis(min)} – ${formatCedis(max)}` : min ? `From ${formatCedis(min)}` : `Up to ${formatCedis(max)}`, 'min,max');
  }
  if (params.get('min_rating')) add(`${params.get('min_rating')}★ & up`, 'min_rating');
  list(params, 'makes').forEach((m) => add(m, 'makes', m));
  list(params, 'brand').forEach((b) => add(b, 'brand', b));
  list(params, 'condition').forEach((c) => add(c, 'condition', c));
  if (params.get('in_stock')) add('In stock', 'in_stock');
  root.querySelector('[data-active]').innerHTML = chips.length > 1 || chips.length === 1
    ? chips.join('') + (chips.length > 1 ? `<button type="button" class="link-btn" data-reset style="font-size:var(--fs-sm)">Clear all</button>` : '')
    : '';
  const n = chips.length;
  root.querySelector('[data-filter-count]').textContent = n ? `(${n})` : '';
}

async function load(params) {
  const id = ++request;
  const grid = root.querySelector('[data-grid]');
  grid.setAttribute('aria-busy', 'true');
  grid.innerHTML = skeletonCards(8);
  const apiParams = new URLSearchParams(params);
  apiParams.set('limit', LIMIT);
  apiParams.set('facets', '1');
  apiParams.delete('utm_source');
  try {
    const data = await apiRequest(`/products?${apiParams}`);
    if (id !== request || !root.isConnected) return;
    makeCounts = data.facets?.makes || {};
    renderBrands(q());
    grid.removeAttribute('aria-busy');
    root.querySelector('[data-count]').textContent = data.total;
    const from = data.total ? (data.page - 1) * data.limit + 1 : 0;
    const to = Math.min(data.total, data.page * data.limit);
    root.querySelector('[data-result-count]').innerHTML = data.total
      ? `Showing <strong>${from}–${to}</strong> of <strong>${data.total}</strong> radiator${data.total === 1 ? '' : 's'}`
      : 'No radiators found';
    root.querySelector('[data-show-results]').textContent = `Show ${data.total} result${data.total === 1 ? '' : 's'}`;
    if (!data.products.length && params.get('sort') === 'top_rated') {
      grid.innerHTML = `
        <div class="empty-state" style="grid-column:1/-1">
          <div class="empty-icon">${icon('star')}</div>
          <h2>No rated radiators yet</h2>
          <p>Radiators show up here once customers have rated them${[...params.keys()].some((k) => k !== 'sort') ? ' and they match your filters' : ''}.</p>
          <a class="btn btn-black" href="/shop">See all radiators</a>
        </div>`;
    } else if (!data.products.length) {
      grid.innerHTML = `
        <div class="empty-state" style="grid-column:1/-1">
          <div class="empty-icon">${icon('search')}</div>
          <h2>No matching radiators</h2>
          <p>Try removing a filter, or ask us on WhatsApp — we may have it in the shop even if it is not listed yet.</p>
          <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center">
            <button type="button" class="btn btn-outline" data-reset>Clear filters</button>
            <a class="btn btn-whatsapp" data-wa-general href="/contact" target="_blank" rel="noopener">${icon('whatsapp')} Ask on WhatsApp</a>
          </div>
        </div>`;
      const { waLink, generalMessage } = await import('../lib/whatsapp.js');
      const { url } = waLink(state.shop?.whatsapp_phone || state.shop?.phone, generalMessage(state.shop?.name));
      if (url) grid.querySelector('[data-wa-general]').href = url;
    } else {
      grid.innerHTML = data.products.map((p, i) => productCard(p, { eager: i < 4 })).join('');
    }
    renderPages(data.page, data.pages);
  } catch (err) {
    if (id !== request) return;
    grid.removeAttribute('aria-busy');
    grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1"><div class="empty-icon">${icon('warn')}</div><h2>Radiators could not load</h2><p>${escapeHtml(err.message)}</p><button type="button" class="btn btn-black" data-retry>Try again</button></div>`;
    grid.querySelector('[data-retry]').addEventListener('click', () => load(q()));
    root.querySelector('[data-result-count]').textContent = '';
    root.querySelector('[data-pages]').innerHTML = '';
  }
}

function renderPages(page, pages) {
  const nav = root.querySelector('[data-pages]');
  if (pages <= 1) { nav.innerHTML = ''; return; }
  const url = (n) => {
    const p = q();
    if (n > 1) p.set('page', n); else p.delete('page');
    return `/shop?${p}`;
  };
  const nums = [];
  for (let n = 1; n <= pages; n++) {
    if (n === 1 || n === pages || Math.abs(n - page) <= 1) nums.push(n);
    else if (nums[nums.length - 1] !== '…') nums.push('…');
  }
  nav.innerHTML = `
    ${page > 1 ? `<a href="${escapeHtml(url(page - 1))}" aria-label="Previous page">${icon('chev-left')}</a>` : `<span class="is-disabled" aria-hidden="true">${icon('chev-left')}</span>`}
    ${nums.map((n) => (n === '…' ? '<span aria-hidden="true">…</span>' : `<a href="${escapeHtml(url(n))}" ${n === page ? 'aria-current="page"' : ''} aria-label="Page ${n}">${n}</a>`)).join('')}
    ${page < pages ? `<a href="${escapeHtml(url(page + 1))}" aria-label="Next page">${icon('chev-right')}</a>` : `<span class="is-disabled" aria-hidden="true">${icon('chev-right')}</span>`}`;
}

// ---------- Events ----------
function bindStatic(main) {
  const form = main.querySelector('[data-filters]');
  const drawer = main.querySelector('[data-drawer]');

  const openDrawer = () => {
    drawer.classList.add('is-open');
    document.documentElement.style.overflow = 'hidden';
    setTimeout(() => drawer.querySelector('[data-close-drawer]').focus(), 50);
  };
  const closeDrawer = () => {
    if (!drawer.classList.contains('is-open')) return;
    drawer.classList.remove('is-open');
    document.documentElement.style.overflow = '';
    main.querySelector('[data-open-drawer]').focus();
  };
  main.querySelector('[data-open-drawer]').addEventListener('click', openDrawer);
  drawer.addEventListener('click', (e) => { if (e.target === drawer || e.target.closest('[data-close-drawer]')) closeDrawer(); });
  drawer.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(); });

  main.querySelector('[data-sort]').addEventListener('change', (e) => {
    const p = q();
    if (e.target.value === 'popular') p.delete('sort'); else p.set('sort', e.target.value);
    pushParams(p);
  });

  form.addEventListener('change', (e) => {
    const t = e.target;
    const p = q();
    if (t.name === 'min' || t.name === 'max') return; // handled on input
    if (t.name === 'make') { p.set('make', t.value); p.delete('model'); p.delete('year'); }
    else if (t.name === 'model' || t.name === 'year' || t.name === 'min_rating') p.set(t.name, t.value);
    else if (LIST_KEYS.includes(t.name)) {
      const values = [...form.querySelectorAll(`[name="${t.name}"]:checked`)].map((x) => x.value);
      p.set(t.name, values.join(','));
    } else if (t.name === 'in_stock') p.set('in_stock', t.checked ? '1' : '');
    pushParams(p);
  });

  // Price: replaceState while typing, then fetch. Swap if min > max.
  const priceChanged = debounce(() => {
    const p = q();
    let min = form.min.value.trim();
    let max = form.max.value.trim();
    if (min && max && Number(min) > Number(max)) {
      [min, max] = [max, min];
      form.min.value = min;
      form.max.value = max;
    }
    if (min) p.set('min', min); else p.delete('min');
    if (max) p.set('max', max); else p.delete('max');
    p.delete('page');
    replaceQuery(p);
    renderActive(p);
    form.querySelectorAll('[data-preset]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.preset === `${min || 0}-${max || 0}`)));
    load(p);
  }, 450);
  form.addEventListener('input', (e) => { if (e.target.name === 'min' || e.target.name === 'max') priceChanged(); });

  main.addEventListener('click', (e) => {
    const typeBtn = e.target.closest('[data-type]');
    if (typeBtn) {
      const p = q();
      p.set('type', typeBtn.dataset.type);
      p.delete('category');
      return pushParams(p);
    }
    const preset = e.target.closest('[data-preset]');
    if (preset) {
      const [a, b] = preset.dataset.preset.split('-');
      const p = q();
      p.set('min', a === '0' ? '' : a);
      p.set('max', b === '0' ? '' : b);
      return pushParams(p);
    }
    if (e.target.closest('[data-brands-more]')) {
      showAllCarBrands = !showAllCarBrands;
      return renderBrands(q());
    }
    const clear = e.target.closest('[data-clear]');
    if (clear) {
      const p = q();
      clear.dataset.clear.split(',').forEach((k) => p.delete(k));
      return pushParams(p);
    }
    const remove = e.target.closest('[data-remove]');
    if (remove) {
      const p = q();
      const value = remove.dataset.value;
      remove.dataset.remove.split(',').forEach((k) => {
        if (value && LIST_KEYS.includes(k)) p.set(k, list(p, k).filter((v) => v !== value).join(','));
        else p.delete(k);
      });
      return pushParams(p);
    }
    if (e.target.closest('[data-reset]')) {
      const p = new URLSearchParams();
      const cur = q();
      if (cur.get('type')) p.set('type', cur.get('type'));
      return pushParams(p);
    }
  });
}
