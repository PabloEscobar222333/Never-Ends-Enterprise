import { apiRequest } from '../api.js';
import { state, loadShop, loadSettings } from '../state.js';
import { icon, categoryIcon } from '../lib/icons.js';
import { escapeHtml } from '../lib/escape.js';
import { productCard, skeletonCards } from '../components/product-card.js';
import { stars } from '../components/stars.js';
import { bindVehicleSelects } from '../components/vehicle-search.js';
import { mountShopMap } from '../components/map.js';
import { openStatus, DAYS, DAY_NAMES, to12h, todayKey } from '../lib/hours.js';
import { initials, productPath, timeAgo } from '../lib/format.js';
import { chatGeneral, openDirections, telHref, logCall } from '../lib/whatsapp.js';
import { setMeta, setJsonLd, localBusinessJsonLd } from '../lib/seo.js';
import { navigate } from '../router.js';
import { openModal } from '../components/modal.js';

const WHY_ICONS = ['radiator', 'scale', 'headset', 'pin'];

export async function render(main) {
  setMeta({ description: 'Car engine radiators for Toyota, Honda, Nissan, Hyundai, Kia and more — new, home-used and refurbished. Find yours by brand, model and year, then chat with us on WhatsApp. Pick up in Abossey Okai, Accra, or get it delivered.' });

  const shop = state.shop;
  main.innerHTML = `
  <section class="container hero-wrap" aria-labelledby="hero-title">
    <div class="hero">
      <div class="hero-copy">
        <span class="hero-kicker"><span class="kicker-dot">${icon('pin')}</span><span><span data-shop-name>${escapeHtml(shop?.name || 'Never Ends Enterprise')}</span> · Abossey Okai</span></span>
        <h1 id="hero-title">Radiators that keep your <span class="accent">engine cool.</span></h1>
        <p class="hero-lead" data-tagline>${escapeHtml(shop?.tagline || 'Car engine radiators in Abossey Okai')}. Find the right radiator for your car, then chat with us on WhatsApp for a quick answer.</p>
        <div class="hero-cta">
          <a class="btn btn-black btn-lg btn-dot" href="/shop">Browse radiators <span class="dot">${icon('arrow-right')}</span></a>
          <button type="button" class="btn btn-whatsapp btn-lg" data-hero-wa>${icon('whatsapp')} Chat on WhatsApp</button>
        </div>
      </div>
      <div class="hero-visual" aria-hidden="true">
        <img class="hero-img" src="/assets/images/hero-radiator.webp" srcset="/assets/images/hero-radiator-800.webp 800w, /assets/images/hero-radiator.webp 1400w"
          sizes="(min-width: 960px) 560px, 70vw" width="560" height="560" alt="" fetchpriority="high" decoding="async" />
        <div class="float-card float-proof" data-proof hidden></div>
        <div class="float-card float-visit">
          <strong>Visit us in Abossey Okai, Accra</strong>
          <button type="button" class="btn btn-white btn-dot btn-sm" data-hero-directions tabindex="-1">Get directions <span class="dot">${icon('route')}</span></button>
        </div>
      </div>
      <div class="hero-search" id="find" tabindex="-1">
        <h2 class="hero-search-title">${icon('radiator')} Find the radiator for your car</h2>
        <form class="vehicle-form" data-find-form aria-labelledby="find-label">
          <span class="sr-only" id="find-label">Find a radiator by vehicle</span>
          <div class="field"><label for="hs-make">Brand</label><select id="hs-make" name="make" class="select select-soft"><option value="">Any brand</option></select></div>
          <div class="field"><label for="hs-model">Model</label><select id="hs-model" name="model" class="select select-soft" disabled><option value="">Any model</option></select></div>
          <div class="field"><label for="hs-year">Year</label><select id="hs-year" name="year" class="select select-soft" disabled><option value="">Any year</option></select></div>
          <div class="field"><label for="hs-cat">Vehicle type</label><select id="hs-cat" name="category" class="select select-soft"><option value="">All types</option></select></div>
          <button class="btn btn-green btn-lg" type="submit">${icon('search')} Find radiator</button>
        </form>
        <p class="field-hint" style="margin-top:10px">Not sure? Send us a photo of your old radiator on WhatsApp — we'll match it.</p>
      </div>
    </div>
  </section>

  <section class="container section" aria-labelledby="make-title">
    <div class="section-head">
      <div><h2 id="make-title">Shop by car brand</h2><p>Radiators for the cars Ghana drives most.</p></div>
      <button type="button" class="see-all" data-makes-all aria-haspopup="dialog" hidden><span>View all</span><span class="icon-btn" aria-hidden="true">${icon('arrow-right')}</span></button>
    </div>
    <div class="make-marquee" data-makes></div>
    <h3 class="sr-only" id="cat-title">Shop by vehicle type</h3>
    <div class="cat-row" style="margin-top:18px" data-cats aria-labelledby="cat-title">${Array.from({ length: 5 }, () => '<div class="cat-item" aria-hidden="true"><div class="cat-circle skeleton"></div><div class="skeleton sk-line" style="width:60px"></div></div>').join('')}</div>
  </section>

  ${productSection('featured', 'Featured radiators', 'The radiators our customers ask for most.', '/shop?featured=1')}
  ${productSection('newest', 'New arrivals', 'Fresh stock, just added to the shop.', '/shop?sort=newest')}

  <section class="container section" aria-labelledby="steps-title">
    <div class="section-head"><div><h2 id="steps-title">Get the right radiator first time</h2><p>Radiators differ by engine and gearbox, even on the same model.</p></div></div>
    <ol class="steps">
      <li><span class="step-ic">${icon('car')}</span><h3>Pick your car</h3><p>Choose your car brand, model and year above.</p></li>
      <li><span class="step-ic">${icon('gears')}</span><h3>Check engine & gearbox</h3><p>Automatic cars often need a radiator with transmission cooler pipes.</p></li>
      <li><span class="step-ic">${icon('camera')}</span><h3>Send a photo if unsure</h3><p>A photo of your old radiator or its part number on WhatsApp lets us match it.</p></li>
      <li><span class="step-ic">${icon('truck')}</span><h3>Pick up or delivery</h3><p>Collect from our shop in Abossey Okai, or ask us on WhatsApp and we'll arrange delivery to you.</p></li>
    </ol>
  </section>

  ${productSection('top', 'Top rated', 'Rated highly by customers who bought them.', '/shop?sort=top_rated')}

  <section class="container section" aria-labelledby="why-title">
    <div class="section-head"><div><h2 id="why-title">Why buy from Never Ends</h2></div></div>
    <div class="why-grid" data-why></div>
  </section>

  <section class="container section" aria-labelledby="reviews-title" data-reviews-section>
    <div class="section-head">
      <div><h2 id="reviews-title">What customers say</h2><p data-reviews-sub>Real reviews from people who bought from us.</p></div>
    </div>
    <div class="review-row" data-reviews>${'<div class="quote-card"><div class="skeleton sk-line" style="width:40%"></div><div class="skeleton sk-line"></div><div class="skeleton sk-line" style="width:80%"></div></div>'.repeat(3)}</div>
  </section>

  <section class="container section" aria-labelledby="visit-title">
    <div class="visit">
      <div class="map-box" data-map></div>
      <div class="visit-card" data-visit></div>
    </div>
  </section>

  <section class="container section" aria-labelledby="faq-title">
    <div class="section-head"><div><h2 id="faq-title">Questions & answers</h2></div></div>
    <div class="accordion" data-faq></div>
  </section>`;

  // Hero buttons
  main.querySelector('[data-hero-wa]').addEventListener('click', async () => chatGeneral(state.shop || await loadShop().catch(() => null)));
  main.querySelector('[data-hero-directions]').addEventListener('click', async () => openDirections(state.shop || await loadShop().catch(() => null)));

  // Products (parallel)
  const rows = [
    ['featured', '/products?featured=1&limit=8&sort=popular'],
    ['newest', '/products?sort=newest&limit=8'],
    ['top', '/products?sort=top_rated&limit=8'],
  ];
  rows.forEach(([key, path]) => {
    apiRequest(path).then(({ products }) => {
      const row = main.querySelector(`[data-row="${key}"]`);
      if (!row) return;
      if (!products.length) { row.closest('section').remove(); return; }
      row.innerHTML = products.map((p, i) => productCard(p, { eager: key === 'featured' && i < 2 })).join('');
    }).catch(() => {
      const row = main.querySelector(`[data-row="${key}"]`);
      if (row) row.innerHTML = `<p class="muted">Products could not load. <a href="/shop">Open the shop</a>.</p>`;
    });
  });

  apiRequest('/reviews/recent').then(({ reviews, summary }) => renderReviews(main, reviews, summary)).catch(() => main.querySelector('[data-reviews-section]')?.remove());

  // Settings-driven sections
  let mapCleanup = () => {};
  loadSettings().then((settings) => {
    if (!main.isConnected) return;
    renderSettingsParts(main, settings);
  }).catch(() => {});
  loadShop().then((s) => {
    if (!main.isConnected) return;
    main.querySelector('[data-shop-name]').textContent = s.name;
    main.querySelector('[data-tagline]').textContent = `${s.tagline || 'Car engine radiators in Abossey Okai'}. Find the right radiator for your car, then chat with us on WhatsApp for a quick answer.`;
    renderVisit(main, s);
    mapCleanup = mountShopMap(main.querySelector('[data-map]'), s);
    setJsonLd('shop-jsonld', localBusinessJsonLd(s));
  }).catch(() => {
    main.querySelector('[data-visit]').innerHTML = '<p class="muted">Shop details could not load.</p>';
  });

  return () => {
    mapCleanup();
    setJsonLd('shop-jsonld', null);
  };
}

function productSection(key, title, sub, href) {
  return `
  <section class="container section" aria-labelledby="${key}-title">
    <div class="section-head">
      <div><h2 id="${key}-title">${title}</h2><p>${sub}</p></div>
      <a class="see-all" href="${href}"><span class="only-desktop">See all</span><span class="icon-btn" aria-hidden="true">${icon('arrow-right')}</span><span class="sr-only">See all ${title.toLowerCase()}</span></a>
    </div>
    <div class="product-row" data-row="${key}">${skeletonCards(4)}</div>
  </section>`;
}

function renderSettingsParts(main, settings) {
  const tax = settings.vehicle_taxonomy || {};
  const cats = settings.part_categories || [];

  // Hero: find by vehicle
  const ff = main.querySelector('[data-find-form]');
  bindVehicleSelects({ make: ff.make, model: ff.model, year: ff.year }, tax);
  ff.category.innerHTML = '<option value="">All types</option>' + cats.map((c) => `<option>${escapeHtml(c)}</option>`).join('');
  ff.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = new URLSearchParams();
    for (const k of ['make', 'model', 'year', 'category']) if (ff[k].value) q.set(k, ff[k].value);
    navigate(`/shop${q.toString() ? `?${q}` : ''}`);
  });

  // Vehicle-type circles
  main.querySelector('[data-cats]').innerHTML = cats.map((c) => `
    <a class="cat-item" href="/shop?category=${encodeURIComponent(c)}">
      <span class="cat-circle">${categoryIcon(c)}</span>${escapeHtml(c)}
    </a>`).join('');

  // Make chips: an endless left-scrolling marquee, with "View all" to show every make
  const makes = Object.keys(tax);
  const makesEl = main.querySelector('[data-makes]');
  const chips = (hidden) => makes.map((m) => `
    <a class="chip" href="/shop?make=${encodeURIComponent(m)}"${hidden ? ' tabindex="-1"' : ''}><span class="chip-mono" aria-hidden="true">${escapeHtml(m[0])}</span>${escapeHtml(m)}</a>`).join('');
  makesEl.innerHTML = `
    <div class="marquee-track" style="--marquee-duration:${Math.max(20, makes.length * 3)}s">
      <div class="marquee-group">${chips(false)}</div>
      <div class="marquee-group" aria-hidden="true">${chips(true)}</div>
    </div>`;
  const viewAll = main.querySelector('[data-makes-all]');
  if (makes.length) {
    viewAll.hidden = false;
    viewAll.addEventListener('click', () => openAllMakes(makes));
  }

  // Why us
  const why = settings.why_us || [];
  main.querySelector('[data-why]').innerHTML = why.map((w, i) => `
    <article class="why-card ${i === 0 ? 'is-dark' : ''}">
      <span class="why-num" data-num="0${i + 1}" aria-hidden="true"></span>
      <span class="why-ic">${icon(w.icon || WHY_ICONS[i % 4])}</span>
      <h3>${escapeHtml(w.title)}</h3>
      <p>${escapeHtml(w.text)}</p>
    </article>`).join('');
  if (!why.length) main.querySelector('[data-why]').closest('section').remove();

  // FAQ
  const faq = settings.faq || [];
  const faqEl = main.querySelector('[data-faq]');
  if (!faq.length) faqEl.closest('section').remove();
  else faqEl.innerHTML = faq.map((f) => `
    <details><summary>${escapeHtml(f.q)}<span class="acc-icon" aria-hidden="true">${icon('plus')}</span></summary><div class="acc-body">${escapeHtml(f.a)}</div></details>`).join('');
}

// Pop-up listing every car brand A–Z, grouped by first letter
function openAllMakes(makes) {
  const sorted = [...makes].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  const groups = new Map();
  for (const m of sorted) {
    const letter = m[0].toUpperCase();
    if (!groups.has(letter)) groups.set(letter, []);
    groups.get(letter).push(m);
  }
  const content = `
    <p class="muted all-makes-count">${sorted.length} car brand${sorted.length === 1 ? '' : 's'} — pick yours to see matching radiators.</p>
    <div class="all-makes">
      ${[...groups].map(([letter, list]) => `
        <section class="all-makes-group" aria-label="${escapeHtml(letter)}">
          <h3 class="all-makes-letter" aria-hidden="true"><span>${escapeHtml(letter)}</span></h3>
          <ul>${list.map((m) => `<li><a class="all-makes-link" href="/shop?make=${encodeURIComponent(m)}"><span class="all-makes-check" aria-hidden="true">${icon('check')}</span>${escapeHtml(m)}</a></li>`).join('')}</ul>
        </section>`).join('')}
    </div>`;
  const modal = openModal({ title: 'All car brands', content, wide: true });
  modal.root.querySelector('.modal-panel').classList.add('is-makes');
  modal.body.addEventListener('click', (e) => { if (e.target.closest('a[href]')) modal.close(); });
}

function renderReviews(main, reviews, summary) {
  const host = main.querySelector('[data-reviews]');
  if (!host) return;
  if (!reviews.length) { host.closest('section').remove(); return; }
  host.innerHTML = reviews.map((r) => `
    <figure class="quote-card" style="margin:0">
      ${stars(r.rating)}
      ${r.title ? `<div class="quote-title">${escapeHtml(r.title)}</div>` : ''}
      ${r.body ? `<blockquote>“${escapeHtml(r.body)}”</blockquote>` : ''}
      <figcaption class="quote-who">
        <span class="avatar" aria-hidden="true">${escapeHtml(initials(r.display_name))}</span>
        <span><span class="who-name">${escapeHtml(r.display_name)}${r.verified_buyer ? ` <span class="badge badge-tint" style="height:22px">${icon('check')} Verified buyer</span>` : ''}</span>
        <span class="who-meta">on <a href="${productPath({ id: r.product_id, slug: r.product_slug })}">${escapeHtml(r.product_name)}</a> · ${timeAgo(r.created_at)}</span></span>
      </figcaption>
    </figure>`).join('');

  if (summary?.count) {
    main.querySelector('[data-reviews-sub]').textContent = `Rated ${summary.average.toFixed(1)} out of 5 from ${summary.count} review${summary.count === 1 ? '' : 's'}.`;
    const proof = main.querySelector('[data-proof]');
    proof.innerHTML = `
      <div class="avatars">${reviews.slice(0, 3).map((r) => `<span>${escapeHtml(initials(r.display_name))}</span>`).join('')}</div>
      <div class="proof-num">${summary.average.toFixed(1)} ${icon('star')}</div>
      <div class="proof-text">from ${summary.count} customer review${summary.count === 1 ? '' : 's'}</div>`;
    proof.hidden = false;
  }
}

export function renderVisit(main, shop) {
  const host = main.querySelector('[data-visit]');
  if (!host) return;
  const ld = shop.location_data || {};
  const status = openStatus(shop.opening_hours);
  const tel = telHref(shop);
  const today = todayKey();
  host.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
      <span class="open-pill ${status.open ? 'is-open' : 'is-closed'}">${escapeHtml(status.label)}</span>
    </div>
    <h2 id="visit-title">Visit our shop</h2>
    <div class="route-box">
      <div class="route-row"><span class="route-ic">${icon('locate')}</span><span><small>From</small><strong>Your current location</strong></span></div>
      <div class="route-row is-dest"><span class="route-ic">${icon('pin')}</span><span><small>To</small><strong>${escapeHtml(shop.name)}, ${escapeHtml(shop.address || 'Abossey Okai')}</strong></span></div>
    </div>
    <div class="visit-meta">
      ${ld.stall_number ? `<div>${icon('store')}<span><strong>Stall:</strong> ${escapeHtml(ld.stall_number)}</span></div>` : ''}
      ${ld.landmarks ? `<div>${icon('flag')}<span><strong>Landmarks:</strong> ${escapeHtml(ld.landmarks)}</span></div>` : ''}
      <div>${icon('truck')}<span><strong>Delivery:</strong> can be arranged. Ask us on WhatsApp.</span></div>
      <div>${icon('clock')}<span><strong>Today:</strong> ${shop.opening_hours?.[today] ? `${to12h(shop.opening_hours[today].open)} – ${to12h(shop.opening_hours[today].close)}` : 'Closed'}
        · <a href="/contact">All opening hours</a></span></div>
    </div>
    <div class="visit-actions">
      <button type="button" class="btn btn-directions btn-lg btn-dot" data-v-directions>Get directions <span class="dot">${icon('chevrons')}</span></button>
      <button type="button" class="btn btn-whatsapp" data-v-wa>${icon('whatsapp')} WhatsApp</button>
      ${tel ? `<a class="btn btn-outline" href="${tel}" data-v-call>${icon('phone')} Call</a>` : ''}
    </div>`;
  host.querySelector('[data-v-directions]').addEventListener('click', () => openDirections(shop));
  host.querySelector('[data-v-wa]').addEventListener('click', () => chatGeneral(shop));
  host.querySelector('[data-v-call]')?.addEventListener('click', () => logCall());
}

export { DAYS, DAY_NAMES };
