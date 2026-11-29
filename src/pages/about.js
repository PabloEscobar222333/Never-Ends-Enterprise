import { loadShop, loadSettings } from '../state.js';
import { icon } from '../lib/icons.js';
import { escapeHtml } from '../lib/escape.js';
import { imgUrl, imgSrcset } from '../lib/format.js';
import { setMeta } from '../lib/seo.js';
import { mountShopMap } from '../components/map.js';
import { renderVisit } from './home.js';

export async function render(main) {
  setMeta({ title: 'About us', description: 'About Never Ends Enterprise, a car engine radiator shop in Abossey Okai, Accra.' });
  const [shop, settings] = await Promise.all([loadShop(), loadSettings().catch(() => ({}))]);
  if (!main.isConnected) return undefined;
  const why = settings.why_us || [];

  main.innerHTML = `
    <div class="container page-head">
      <nav class="breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a>${icon('chev-right')}<span aria-current="page">About</span></nav>
    </div>
    <div class="container">
      <section class="about-hero on-dark">
        ${shop.cover_url ? `<img class="about-cover" src="${escapeHtml(imgUrl(shop.cover_url, 800))}" srcset="${escapeHtml(imgSrcset(shop.cover_url))}" sizes="100vw" alt="" loading="lazy" decoding="async" />` : ''}
        <span class="badge badge-tint" style="width:fit-content">${icon('pin')} Abossey Okai, Accra</span>
        <h1>${escapeHtml(shop.tagline || 'Radiators that keep your engine cool')}</h1>
        <p>${escapeHtml(shop.about || '')}</p>
        <div class="hero-cta" style="margin-top:6px">
          <a class="btn btn-white btn-lg btn-dot" href="/shop">Browse radiators <span class="dot">${icon('arrow-right')}</span></a>
          <a class="btn btn-green btn-lg" href="/contact">${icon('route')} Find the shop</a>
        </div>
      </section>
    </div>
    ${why.length ? `
    <section class="container section" aria-labelledby="why-title">
      <div class="section-head"><div><h2 id="why-title">Why buy from Never Ends</h2></div></div>
      <div class="why-grid">${why.map((w, i) => `
        <article class="why-card ${i === 0 ? 'is-dark' : ''}"><span class="why-num" data-num="0${i + 1}" aria-hidden="true"></span>
          <span class="why-ic">${icon(w.icon || 'check')}</span><h3>${escapeHtml(w.title)}</h3><p>${escapeHtml(w.text)}</p></article>`).join('')}
      </div>
    </section>` : ''}
    <section class="container section" aria-labelledby="visit-title">
      <div class="visit"><div class="map-box" data-map></div><div class="visit-card" data-visit></div></div>
    </section>`;
  renderVisit(main, shop);
  return mountShopMap(main.querySelector('[data-map]'), shop);
}
