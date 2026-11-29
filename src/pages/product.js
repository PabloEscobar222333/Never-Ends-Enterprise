// /product/:id-:slug — gallery, details, WhatsApp/directions/share, fitment, reviews, map, related.
import { apiRequest, track } from '../api.js';
import { state, loadShop, subscribe, isOwner } from '../state.js';
import { icon, categoryIcon } from '../lib/icons.js';
import { escapeHtml } from '../lib/escape.js';
import { formatCedis, formatDate, initials, productPath, imgUrl, imgSrcset } from '../lib/format.js';
import { fetchProduct } from '../lib/prefetch.js';
import { productCard, skeletonCards, updateCardRating } from '../components/product-card.js';
import { stars } from '../components/stars.js';
import { mountShopMap } from '../components/map.js';
import { chatAboutProduct, openDirections, telHref, logCall } from '../lib/whatsapp.js';
import { shareProduct } from '../lib/share.js';
import { setMeta, setJsonLd } from '../lib/seo.js';
import { showToast } from '../components/toast.js';
import { navigate } from '../router.js';
import { openStatus } from '../lib/hours.js';

export async function render(main, { params, query }) {
  const id = Number(params.id);
  main.innerHTML = `
    <div class="container page-head"><div class="skeleton sk-line" style="width:200px"></div></div>
    <div class="container product-layout">
      <div class="skeleton" style="aspect-ratio:1;border-radius:var(--radius-2xl)"></div>
      <div style="display:grid;gap:14px">${['40%', '90%', '60%', '30%', '100%', '100%'].map((w) => `<div class="skeleton sk-line" style="width:${w};height:${w === '90%' ? 40 : 16}px"></div>`).join('')}</div>
    </div>`;

  let product;
  try {
    product = await fetchProduct(id);
  } catch (err) {
    if (err.status === 404) {
      const nf = await import('./not-found.js');
      return nf.render(main, { message: 'This product is no longer available. It may have sold out or been removed.' });
    }
    throw err;
  }
  if (!main.isConnected) return undefined;
  if (!isOwner()) track(`/products/${id}/view`, {});

  // Canonical slug in the URL (keeps ?utm_source etc.)
  const canonicalPath = productPath(product);
  if (location.pathname !== canonicalPath) history.replaceState(history.state, '', canonicalPath + location.search);

  const shop = state.shop || await loadShop().catch(() => null);
  const universal = product.compatibility_text === 'Universal Fit';
  const out = product.stock === 'Out of Stock';
  const images = product.images || [];

  setMeta({
    title: `${product.name} — ${formatCedis(product.price)}`,
    description: `${product.condition} car radiator${product.brand ? ` by ${product.brand}` : ''}${product.category ? ` (${product.category})` : ''}. ${universal ? 'Universal fit. ' : ''}${(product.description || '').slice(0, 120)}`.trim(),
    path: canonicalPath,
    image: images[0] ? `${location.origin}/api/products/${product.id}/og-image.jpg` : undefined,
    type: 'product',
  });

  main.innerHTML = `
    <div class="container page-head" style="padding-bottom:20px">
      <nav class="breadcrumb" aria-label="Breadcrumb">
        <a href="/">Home</a>${icon('chev-right')}
        <a href="/shop">Radiators</a>${icon('chev-right')}
        ${product.category ? `<a href="/shop?category=${encodeURIComponent(product.category)}">${escapeHtml(product.category)}</a>${icon('chev-right')}` : ''}
        <span aria-current="page" class="nowrap" style="max-width:40ch;overflow:hidden;text-overflow:ellipsis">${escapeHtml(product.name)}</span>
      </nav>
    </div>

    <div class="container product-layout">
      <div class="gallery-wrap">
        <div class="gallery" aria-roledescription="carousel" aria-label="Product photos">
          <div class="gallery-top">
            <button type="button" class="icon-btn" data-back aria-label="Go back">${icon('chev-left')}</button>
            <button type="button" class="icon-btn" data-share aria-label="Share this product">${icon('share')}</button>
          </div>
          <div class="gallery-track" data-track tabindex="0" aria-label="Swipe to see more photos">
            ${images.length ? images.map((src, i) => `
              <button type="button" class="gallery-slide" data-zoom="${i}" aria-label="Open photo ${i + 1} of ${images.length} full screen">
                <img src="${escapeHtml(imgUrl(src, 800))}" srcset="${escapeHtml(imgSrcset(src))}" sizes="(min-width: 960px) 560px, 100vw" alt="${escapeHtml(product.name)}${images.length > 1 ? ` — photo ${i + 1}` : ''}" width="800" height="800" ${i === 0 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" />
              </button>`).join('')
              : `<div class="gallery-slide" style="cursor:default;font-size:6rem;color:#A9B3AC">${categoryIcon(product.category)}<span class="sr-only">No photo yet</span></div>`}
          </div>
          ${images.length > 1 ? `
            <button type="button" class="icon-btn gallery-nav prev" data-nav="-1" aria-label="Previous photo">${icon('chev-left')}</button>
            <button type="button" class="icon-btn gallery-nav next" data-nav="1" aria-label="Next photo">${icon('chev-right')}</button>
            <div class="gallery-dots">${images.map((_, i) => `<button type="button" data-dot="${i}" aria-label="Photo ${i + 1}" ${i === 0 ? 'aria-current="true"' : ''}></button>`).join('')}</div>` : ''}
        </div>
        ${images.length > 1 ? `<div class="thumbs">${images.map((src, i) => `<button type="button" data-dot="${i}" aria-label="Show photo ${i + 1}" ${i === 0 ? 'aria-current="true"' : ''}><img src="${escapeHtml(imgUrl(src, 160))}" alt="" width="72" height="72" loading="lazy" decoding="async" /></button>`).join('')}</div>` : ''}
      </div>

      <div class="p-info">
        <div class="p-info-top">
          <div class="badges">
            <span class="badge ${product.condition === 'New' ? 'badge-tint' : ''}">${escapeHtml(product.condition || 'New')}</span>
            ${product.featured ? '<span class="badge badge-star">Top pick</span>' : ''}
            ${universal ? `<span class="badge">${icon('check')} Universal fit</span>` : ''}
          </div>
          <a href="#reviews" class="rating-inline" data-top-rating>${ratingSummaryInline(product.rating.average, product.rating.count)}</a>
        </div>
        <div>
          <h1>${escapeHtml(product.name)}</h1>
          <div class="p-sub" style="margin-top:10px">
            ${product.part_number ? `<span>Part no. <strong style="color:var(--brand-black)">${escapeHtml(product.part_number)}</strong></span>` : ''}
            ${product.brand ? `<span>Brand <strong style="color:var(--brand-black)">${escapeHtml(product.brand)}</strong></span>` : ''}
          </div>
        </div>

        <div class="price-block">
          <div><small>Price</small><div class="price">${formatCedis(product.price)}</div></div>
          <span class="stock ${out ? 'is-out' : ''}" style="font-size:var(--fs-sm)">${out ? 'Out of stock — ask us when it is back' : 'In stock'}</span>
        </div>

        <div class="p-actions" data-actions>
          <button type="button" class="btn btn-whatsapp btn-lg btn-dot" data-wa>${icon('whatsapp')} <span style="flex:1;text-align:left">Chat on WhatsApp</span><span class="dot">${icon('arrow-right')}</span></button>
          <button type="button" class="btn btn-directions" data-directions>${icon('route')} Directions</button>
          ${telHref(shop) ? `<a class="btn btn-outline" href="${telHref(shop)}" data-call>${icon('phone')} Call shop</a>` : ''}
          <button type="button" class="btn btn-share" data-share>${icon('share')} Share</button>
        </div>
        <p class="p-delivery">${icon('truck')}<span><strong>Pick up or delivery.</strong> Collect from our shop in Abossey Okai, or ask us on WhatsApp to arrange delivery.</span></p>

        <div class="spec-row">
          <div><small>Condition</small><strong>${escapeHtml(product.condition || 'New')}</strong></div>
          <span class="divider-v" aria-hidden="true"></span>
          <div><small>Vehicle type</small><strong title="${escapeHtml(product.category || '')}">${escapeHtml(product.category || '—')}</strong></div>
          <span class="divider-v" aria-hidden="true"></span>
          <div><small>Fits</small><strong>${universal ? 'Most cars' : product.compatibility.length ? `${product.compatibility.length} model${product.compatibility.length === 1 ? '' : 's'}` : 'Ask us'}</strong></div>
        </div>

        ${product.description ? `
          <div class="info-card">
            <h2>${icon('info')} Description</h2>
            <p class="p-desc ${product.description.length > 220 ? 'is-clamped' : ''}" data-desc>${escapeHtml(product.description)}</p>
            ${product.description.length > 220 ? '<button type="button" class="link-btn" style="justify-self:start" data-more aria-expanded="false">Read more</button>' : ''}
          </div>` : ''}

        <div class="info-card">
          <h2>${icon('car')} ${universal ? 'Fits most vehicles' : 'Fits these cars'}</h2>
          ${universal
            ? '<p class="muted">Universal fit — suitable for most cars. Not sure? Send us your car details on WhatsApp.</p>'
            : product.compatibility.length
              ? `<div class="fit-list">${product.compatibility.map((c) => `<span class="chip">${escapeHtml(`${c.make} ${c.model}`)}${c.years ? ` <span class="muted">${escapeHtml(c.years)}</span>` : ''}</span>`).join('')}</div>
                 <p class="field-hint">Always confirm with your chassis number. Ask us on WhatsApp if unsure.</p>`
              : '<p class="muted">Fitment not listed yet. Send us your car brand, model and year on WhatsApp and we will check.</p>'}
        </div>
      </div>
    </div>

    <section class="container section" id="reviews" aria-labelledby="reviews-title" tabindex="-1">
      <div class="section-head"><div><h2 id="reviews-title">Ratings & reviews</h2></div></div>
      <div class="reviews-layout">
        <div class="card card-pad rating-summary" data-summary></div>
        <div>
          <div class="results-bar" style="margin-bottom:12px">
            <p class="result-count" data-review-count></p>
            <div class="results-tools">
              <label class="sr-only" for="review-sort">Sort reviews</label>
              <select id="review-sort" class="select" data-review-sort>
                <option value="newest">Newest</option><option value="highest">Highest rated</option><option value="lowest">Lowest rated</option>
              </select>
            </div>
          </div>
          <div class="review-list" data-review-list><div class="review-item"><div class="skeleton sk-line" style="width:40%"></div><div class="skeleton sk-line"></div></div></div>
          <nav class="pagination" data-review-pages aria-label="Review pages"></nav>
        </div>
      </div>
    </section>

    <section class="container section" aria-labelledby="visit-title">
      <div class="visit">
        <div class="map-box" data-map></div>
        <div class="visit-card" data-visit></div>
      </div>
    </section>

    <section class="container section" aria-labelledby="related-title" data-related-section>
      <div class="section-head"><div><h2 id="related-title">You may also need</h2><p>From the same category or for the same vehicles.</p></div></div>
      <div class="product-row" data-related>${skeletonCards(4)}</div>
    </section>

    <div class="sticky-buy" data-sticky aria-hidden="true">
      <div><small>Price</small><strong>${formatCedis(product.price)}</strong></div>
      <button type="button" class="btn btn-whatsapp" data-wa tabindex="-1">${icon('whatsapp')} Chat on WhatsApp</button>
    </div>`;

  const cleanups = [];

  // Actions
  main.addEventListener('click', async (e) => {
    if (e.target.closest('.p-card, [data-visit]')) return undefined; // related cards and the visit card handle their own clicks
    if (e.target.closest('[data-wa]')) return chatAboutProduct(product, state.shop || shop);
    if (e.target.closest('[data-directions]')) return openDirections(state.shop || shop, product.id);
    if (e.target.closest('[data-call]')) return logCall(product.id);
    if (e.target.closest('.p-info [data-share], .gallery [data-share]')) return shareProduct({ ...product, cover: images[0] });
    if (e.target.closest('[data-back]')) {
      if (history.length > 1 && document.referrer.startsWith(location.origin)) history.back();
      else navigate('/shop');
      return undefined;
    }
    const more = e.target.closest('[data-more]');
    if (more) {
      const desc = main.querySelector('[data-desc]');
      const open = desc.classList.toggle('is-clamped') === false;
      more.textContent = open ? 'Show less' : 'Read more';
      more.setAttribute('aria-expanded', String(open));
    }
    return undefined;
  });

  initGallery(main, images, product.name);

  // Sticky buy bar (phones) once the main buttons scroll out of view
  const sticky = main.querySelector('[data-sticky]');
  const io = new IntersectionObserver(([entry]) => {
    const show = !entry.isIntersecting && entry.boundingClientRect.top < 0;
    sticky.classList.toggle('is-visible', show);
    sticky.setAttribute('aria-hidden', String(!show));
    sticky.querySelector('button').tabIndex = show ? 0 : -1;
    document.body.classList.toggle('has-sticky-bar', show);
  });
  io.observe(main.querySelector('[data-actions]'));
  cleanups.push(() => { io.disconnect(); document.body.classList.remove('has-sticky-bar'); });

  // Reviews
  const reviews = initReviews(main, product);
  cleanups.push(subscribe(() => reviews.refreshIfUserChanged()));
  if (query.get('review') === 'write') setTimeout(() => main.querySelector('[data-write]')?.click(), 300);

  // Visit card + map
  if (shop) {
    const { renderVisit } = await import('./home.js');
    renderVisit(main, shop);
    main.querySelector('#visit-title').textContent = 'Pick it up or get it delivered';
    cleanups.push(mountShopMap(main.querySelector('[data-map]'), shop));
  }

  // Related
  apiRequest(`/products/${product.id}/related`).then(({ products }) => {
    if (!main.isConnected) return;
    if (!products.length) main.querySelector('[data-related-section]').remove();
    else main.querySelector('[data-related]').innerHTML = products.map((p) => productCard(p)).join('');
  }).catch(() => main.querySelector('[data-related-section]')?.remove());

  setJsonLd('product-jsonld', productJsonLd(product, images, shop));
  return () => {
    cleanups.forEach((fn) => fn());
    setJsonLd('product-jsonld', null);
  };
}

function ratingSummaryInline(avg, count) {
  if (!count) return `<span style="color:var(--text-muted)">${icon('star', { className: 'is-empty' })} No reviews yet</span>`;
  return `<span style="color:var(--star)">${icon('star')}</span> <strong>${Number(avg).toFixed(1)}</strong> (${count})`;
}

function productJsonLd(p, images, shop) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: p.name,
    image: images.map((src) => new URL(src, location.origin).href),
    description: p.description || p.name,
    sku: p.part_number || String(p.id),
    ...(p.brand ? { brand: { '@type': 'Brand', name: p.brand } } : {}),
    offers: {
      '@type': 'Offer', url: `${location.origin}${productPath(p)}`, priceCurrency: 'GHS', price: Number(p.price).toFixed(2),
      availability: p.stock === 'In Stock' ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      itemCondition: `https://schema.org/${p.condition === 'Used' ? 'UsedCondition' : p.condition === 'Refurbished' ? 'RefurbishedCondition' : 'NewCondition'}`,
      seller: { '@type': 'AutoPartsStore', name: shop?.name || 'Never Ends Enterprise' },
    },
    ...(p.rating.count ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: p.rating.average, reviewCount: p.rating.count, bestRating: 5, worstRating: 1 } } : {}),
  };
}

// ---------- Gallery ----------
function initGallery(main, images, name) {
  const track = main.querySelector('[data-track]');
  if (!track || images.length === 0) return;
  let index = 0;
  const go = (i, smooth = true) => {
    index = Math.max(0, Math.min(images.length - 1, i));
    track.scrollTo({ left: track.clientWidth * index, behavior: smooth ? 'smooth' : 'auto' });
  };
  const mark = () => {
    main.querySelectorAll('[data-dot]').forEach((d) => {
      if (Number(d.dataset.dot) === index) d.setAttribute('aria-current', 'true');
      else d.removeAttribute('aria-current');
    });
  };
  track.addEventListener('scroll', () => {
    const i = Math.round(track.scrollLeft / track.clientWidth);
    if (i !== index) { index = i; mark(); }
  }, { passive: true });
  track.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); go(index + 1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(index - 1); }
  });
  main.addEventListener('click', (e) => {
    const dot = e.target.closest('[data-dot]');
    if (dot) { go(Number(dot.dataset.dot)); return; }
    const nav = e.target.closest('[data-nav]');
    if (nav) { go(index + Number(nav.dataset.nav)); return; }
    const zoom = e.target.closest('[data-zoom]');
    if (zoom) openLightbox(images, Number(zoom.dataset.zoom), name);
  });
}

function openLightbox(images, start, name) {
  const previous = document.activeElement;
  const box = document.createElement('div');
  box.className = 'lightbox';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', `${name} photos`);
  box.innerHTML = `
    <button type="button" class="icon-btn" data-close aria-label="Close photos">${icon('close')}</button>
    <div class="lightbox-track">${images.map((src, i) => `<div class="lightbox-slide"><img src="${escapeHtml(imgUrl(src, 1200))}" alt="${escapeHtml(name)} — photo ${i + 1}" decoding="async" /></div>`).join('')}</div>`;
  document.body.appendChild(box);
  document.documentElement.style.overflow = 'hidden';
  const track = box.querySelector('.lightbox-track');
  requestAnimationFrame(() => { track.scrollLeft = track.clientWidth * start; });
  const close = () => {
    box.remove();
    document.documentElement.style.overflow = '';
    previous?.focus();
  };
  box.querySelector('[data-close]').focus();
  box.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) return close();
    const img = e.target.closest('img');
    if (img) {
      const rect = img.getBoundingClientRect();
      img.style.transformOrigin = `${((e.clientX - rect.left) / rect.width) * 100}% ${((e.clientY - rect.top) / rect.height) * 100}%`;
      img.classList.toggle('is-zoomed');
    } else if (e.target.classList.contains('lightbox-slide')) close();
    return undefined;
  });
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
    if (e.key === 'Tab') { e.preventDefault(); box.querySelector('[data-close]').focus(); }
    if (e.key === 'ArrowRight') track.scrollBy({ left: track.clientWidth, behavior: 'smooth' });
    if (e.key === 'ArrowLeft') track.scrollBy({ left: -track.clientWidth, behavior: 'smooth' });
  });
}

// ---------- Reviews ----------
function initReviews(main, product) {
  let sort = 'newest';
  let page = 1;
  let mine = null;
  let lastUserId = state.user?.id ?? null;
  const listEl = main.querySelector('[data-review-list]');

  const renderSummary = (summary) => {
    const { average, count, distribution } = summary;
    const max = Math.max(1, ...Object.values(distribution));
    main.querySelector('[data-summary]').innerHTML = `
      <div class="rating-big">
        <span class="num">${count ? average.toFixed(1) : '–'}</span>
        <div>${stars(average)}<div class="muted" style="font-size:var(--fs-sm);margin-top:4px">${count ? `${count} review${count === 1 ? '' : 's'}` : 'No reviews yet'}</div></div>
      </div>
      <div class="dist" role="list" aria-label="Rating breakdown">
        ${[5, 4, 3, 2, 1].map((n) => `
          <div class="dist-row" role="listitem" aria-label="${n} star: ${distribution[n]} review${distribution[n] === 1 ? '' : 's'}">
            <span>${n} ${icon('star')}</span>
            <span class="dist-bar" aria-hidden="true"><span style="width:${(distribution[n] / max) * 100}%"></span></span>
            <span class="n" aria-hidden="true">${distribution[n]}</span>
          </div>`).join('')}
      </div>
      ${mine
        ? `<button type="button" class="btn btn-outline btn-block" data-edit-mine>${icon('pen')} Edit your review</button>`
        : `<button type="button" class="btn btn-black btn-block btn-dot" data-write>Write a review <span class="dot">${icon('pen')}</span></button>`}
      <p class="field-hint">Reviews are from signed-in customers. One review per customer per product.</p>`;
    main.querySelector('[data-top-rating]').innerHTML = ratingSummaryInline(average, count);
    updateCardRating(product.id, average, count);
    product.rating = { average, count, distribution };
  };

  const reviewHtml = (r, isMine = false) => `
    <article class="review-item ${isMine ? 'is-mine' : ''}" data-review-id="${r.id}">
      <div class="review-head">
        <span class="avatar" aria-hidden="true">${escapeHtml(initials(r.display_name))}</span>
        <div class="review-who">
          <div class="who-name">${escapeHtml(r.display_name)}
            ${r.verified_buyer ? `<span class="badge badge-tint" style="height:22px">${icon('check')} Verified buyer</span>` : ''}
            ${isMine ? '<span class="badge badge-outline" style="height:22px">Your review</span>' : ''}
            ${isMine && r.status !== 'Published' ? `<span class="badge badge-warning" style="height:22px">${r.status === 'Pending' ? 'Waiting for approval' : 'Hidden'}</span>` : ''}
          </div>
          <time datetime="${escapeHtml(r.created_at)}">${formatDate(r.created_at)}${r.updated_at && new Date(r.updated_at) - new Date(r.created_at) > 60000 ? ' · edited' : ''}</time>
        </div>
        ${stars(r.rating)}
      </div>
      ${r.title ? `<div class="review-title">${escapeHtml(r.title)}</div>` : ''}
      ${r.body ? `<p class="review-body">${escapeHtml(r.body)}</p>` : ''}
      ${r.owner_reply ? `<div class="owner-reply"><strong>${icon('reply')} Reply from ${escapeHtml(state.shop?.name || 'the shop')}</strong>${escapeHtml(r.owner_reply)}</div>` : ''}
      <div class="review-actions">
        ${isMine
          ? `<button type="button" data-edit-mine>${icon('pen')} Edit</button><button type="button" data-delete-mine>${icon('trash')} Delete</button>`
          : `<button type="button" data-report="${r.id}">${icon('flag')} Report</button>`}
      </div>
    </article>`;

  const load = async () => {
    try {
      const data = await apiRequest(`/products/${product.id}/reviews?sort=${sort}&page=${page}`);
      if (!main.isConnected) return;
      mine = data.mine;
      renderSummary(data.summary);
      main.querySelector('[data-review-count]').textContent = data.total ? `${data.total} review${data.total === 1 ? '' : 's'}` : '';
      const others = data.reviews.filter((r) => r.id !== mine?.id);
      listEl.innerHTML = (mine ? reviewHtml(mine, true) : '') + others.map((r) => reviewHtml(r)).join('')
        || `<div class="empty-state card"><div class="empty-icon">${icon('star')}</div><h3>No reviews yet</h3><p>Bought this from us? Be the first to share how it worked for your car.</p></div>`;
      const pagesEl = main.querySelector('[data-review-pages]');
      pagesEl.innerHTML = data.pages > 1 ? Array.from({ length: data.pages }, (_, i) => `<a href="#reviews" data-review-page="${i + 1}" ${i + 1 === page ? 'aria-current="page"' : ''}>${i + 1}</a>`).join('') : '';
    } catch (err) {
      listEl.innerHTML = `<p class="muted">Reviews could not load. ${escapeHtml(err.message)}</p>`;
    }
  };

  const write = async (existing) => {
    const { openReviewForm } = await import('../components/review-form.js');
    const res = await openReviewForm({ product, existing });
    if (res) { page = 1; await load(); }
  };

  main.querySelector('[data-review-sort]').addEventListener('change', (e) => { sort = e.target.value; page = 1; load(); });
  main.querySelector('#reviews').addEventListener('click', async (e) => {
    if (e.target.closest('[data-write]')) return write(null);
    if (e.target.closest('[data-edit-mine]')) return write(mine);
    if (e.target.closest('[data-delete-mine]')) {
      if (!confirm('Delete your review? This cannot be undone.')) return undefined;
      try {
        await apiRequest(`/reviews/${mine.id}`, { method: 'DELETE' });
        showToast('Your review was deleted.', 'success');
        mine = null;
        await load();
      } catch (err) { showToast(err.message, 'error'); }
      return undefined;
    }
    const report = e.target.closest('[data-report]');
    if (report) {
      if (!confirm('Report this review as abusive or fake? The shop will check it.')) return undefined;
      try {
        const res = await apiRequest(`/reviews/${report.dataset.report}/report`, { method: 'POST' });
        showToast(res.message, 'success');
        report.disabled = true;
        report.textContent = 'Reported';
      } catch (err) { showToast(err.message, 'error'); }
      return undefined;
    }
    const pg = e.target.closest('[data-review-page]');
    if (pg) {
      e.preventDefault();
      page = Number(pg.dataset.reviewPage);
      await load();
      main.querySelector('#reviews').scrollIntoView({ behavior: 'smooth' });
    }
    return undefined;
  });

  // If a draft is waiting (e.g. after sign-in in another tab), offer it again.
  import('../components/review-form.js').then(({ getDraft }) => {
    if (getDraft(product.id) && state.user) setTimeout(() => write(null), 400);
  });

  load();
  return {
    refreshIfUserChanged() {
      const uid = state.user?.id ?? null;
      if (uid !== lastUserId) { lastUserId = uid; load(); }
    },
  };
}
