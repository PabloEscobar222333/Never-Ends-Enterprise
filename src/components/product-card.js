import { html, raw } from '../lib/escape.js';
import { icon, categoryIcon } from '../lib/icons.js';
import { formatCedis, productPath, imgUrl, imgSrcset } from '../lib/format.js';
import { ratingInline } from './stars.js';
import { state, loadShop } from '../state.js';
import { chatAboutProduct } from '../lib/whatsapp.js';
import { shareProduct } from '../lib/share.js';

const productCache = new Map();

export function productCard(p, { eager = false } = {}) {
  productCache.set(String(p.id), p);
  const out = p.stock === 'Out of Stock';
  const badges = [];
  if (p.condition && p.condition !== 'New') badges.push(html`<span class="badge">${p.condition}</span>`);
  else badges.push(html`<span class="badge badge-tint">New</span>`);
  if (p.featured) badges.push(html`<span class="badge badge-star">Top pick</span>`);
  const fits = p.compatibility_text === 'Universal Fit' ? 'Universal fit' : p.fits ? `Fits ${p.fits}` : p.category || '';

  return html`
  <article class="p-card ${out ? 'is-out' : ''}" data-product-id="${p.id}">
    <div class="p-card-media">
      <div class="p-card-badges">${badges}</div>
      ${p.cover
        ? html`<img src="${imgUrl(p.cover, 400)}" srcset="${imgSrcset(p.cover)}" sizes="(min-width: 1100px) 270px, (min-width: 720px) 31vw, 48vw" alt="${p.name}" width="400" height="400" loading="${eager ? 'eager' : 'lazy'}" ${eager ? 'fetchpriority="high"' : ''} decoding="async" />`
        : html`<div class="p-card-noimg">${raw(categoryIcon(p.category))}</div>`}
      <button type="button" class="icon-btn p-card-share" data-share aria-label="Share ${p.name}">${raw(icon('share'))}</button>
    </div>
    <div class="p-card-body">
      <div class="p-card-price">${formatCedis(p.price)}</div>
      <h3 class="p-card-title"><a href="${productPath(p)}">${p.name}</a></h3>
      <div class="p-card-fits">${fits}</div>
      <div data-rating>${raw(ratingInline(p.avg_rating, p.review_count))}</div>
      <div class="p-card-foot">
        <span class="stock ${out ? 'is-out' : ''}">${out ? 'Out of stock' : 'In stock'}</span>
        <button type="button" class="icon-btn is-green is-sm p-card-wa" data-wa aria-label="Chat on WhatsApp about ${p.name}">${raw(icon('whatsapp'))}</button>
      </div>
    </div>
  </article>`;
}

export function skeletonCards(n = 8) {
  // Same structure and classes as a real card, so swapping in results does not shift the layout.
  // Inline bars plus a zero-width space give each row a real line box, matching text line heights.
  const bar = (w, h = '0.8em', extra = '') => `<span class="skeleton" style="display:inline-block;vertical-align:middle;width:${w};height:${h};${extra}"></span>&#8203;`;
  return Array.from({ length: n }, () => `
  <div class="p-card is-skeleton" aria-hidden="true">
    <div class="p-card-media skeleton"></div>
    <div class="p-card-body">
      <div class="p-card-price">${bar('48%')}</div>
      <div class="p-card-title">${bar('92%')}<br>${bar('60%')}</div>
      <div class="p-card-fits">${bar('70%')}</div>
      <div class="rating-inline">${bar('40%')}</div>
      <div class="p-card-foot"><span class="stock" style="visibility:hidden">In stock</span>${bar('36px', '36px', 'border-radius:50%')}</div>
    </div>
  </div>`).join('');
}

/** One delegated listener handles WhatsApp and Share buttons on every card. */
export function bindProductCards(root = document) {
  if (root.__cardsBound) return;
  root.__cardsBound = true;
  root.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-wa], [data-share]');
    if (!btn) return;
    const card = btn.closest('[data-product-id]');
    if (!card) return;
    const product = productCache.get(card.dataset.productId);
    if (!product) return;
    e.preventDefault();
    if (btn.hasAttribute('data-wa')) {
      const shop = state.shop || (await loadShop().catch(() => null));
      chatAboutProduct(product, shop);
    } else {
      shareProduct(product);
    }
  });
}

/** Update a card's rating in place (after a review is posted/edited/deleted). */
export function updateCardRating(id, avg, count) {
  const cached = productCache.get(String(id));
  if (cached) Object.assign(cached, { avg_rating: avg, review_count: count });
  document.querySelectorAll(`[data-product-id="${id}"] [data-rating]`).forEach((el) => {
    el.innerHTML = ratingInline(avg, count);
  });
}
