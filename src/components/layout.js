// Site chrome: announcement banner, header (search + autocomplete, menu), footer, floating WhatsApp.
import { icon, categoryIcon } from '../lib/icons.js';
import { escapeHtml } from '../lib/escape.js';
import { formatCedis, productPath, debounce, imgUrl } from '../lib/format.js';
import { state, loadShop, loadSettings, subscribe } from '../state.js';
import { apiRequest } from '../api.js';
import { navigate, onRouteChange } from '../router.js';
import { waLink, generalMessage, telHref, logCall, chatGeneral } from '../lib/whatsapp.js';
import { openStatus } from '../lib/hours.js';

export function initLayout() {
  const header = document.getElementById('site-header');
  header.querySelector('[data-call-link]').innerHTML = icon('phone');
  header.querySelector('[data-wa-general]').innerHTML = icon('whatsapp');
  header.querySelector('[data-open-menu]').innerHTML = icon('menu');

  initSearch();
  initMobileMenu();
  initFloatingWhatsApp();
  onRouteChange(updateActiveNav);

  const paint = () => {
    paintBrand();
    paintShopLinks();
    renderFooter();
    renderAnnouncement();
  };
  subscribe(paint);
  paint();
  loadShop().catch(() => {});
  loadSettings().catch(() => {});

  // A tab left open picks up dashboard changes (hours, numbers, banner, logo…) when the visitor comes back to it.
  let lastRefresh = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - lastRefresh < 60_000) return;
    lastRefresh = Date.now();
    loadShop(true).catch(() => {});
    loadSettings(true).catch(() => {});
  });
}

// ---------- Logo / shop name ----------
/** The uploaded logo if there is one, otherwise the shop name as the two-line wordmark. */
export function brandMarkInner(shop) {
  const name = (shop?.name || 'Never Ends Enterprise').trim();
  if (shop?.logo_url) return `<img class="wordmark-logo" src="${escapeHtml(imgUrl(shop.logo_url, 400))}" alt="${escapeHtml(name)}" decoding="async" />`;
  const words = name.split(/\s+/);
  const top = words.length > 1 ? words.slice(0, -1).join(' ') : name;
  const bottom = words.length > 1 ? words[words.length - 1] : '';
  return `<span class="wm-top">${escapeHtml(top)}</span>${bottom ? `<span class="wm-bottom">${escapeHtml(bottom)}</span>` : ''}`;
}

function paintBrand() {
  const shop = state.shop;
  if (!shop) return;
  document.querySelectorAll('[data-brand-mark]').forEach((a) => {
    a.innerHTML = brandMarkInner(shop);
    a.classList.toggle('has-logo', !!shop.logo_url);
    a.setAttribute('aria-label', `${shop.name || 'Never Ends Enterprise'} — home`);
  });
}

// ---------- Active navigation ----------
function updateActiveNav() {
  const path = location.pathname;
  const type = new URLSearchParams(location.search).get('type');
  document.querySelectorAll('.main-nav a, .mobile-menu nav a').forEach((a) => {
    const url = new URL(a.href);
    let active = url.pathname === path;
    if (active && url.pathname === '/shop') active = url.searchParams.get('type') === type;
    if (url.hash) active = false;
    if (active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}

// ---------- WhatsApp / call links ----------
function paintShopLinks() {
  const shop = state.shop;
  if (!shop) return;
  const { url } = waLink(shop.whatsapp_phone || shop.phone, generalMessage(shop.name));
  document.querySelectorAll('[data-wa-general]').forEach((a) => { if (url) a.href = url; });
  const tel = telHref(shop);
  document.querySelectorAll('[data-call-link]').forEach((a) => { if (tel) a.href = tel; });
}

function initFloatingWhatsApp() {
  const a = document.createElement('a');
  a.className = 'wa-float';
  a.href = '/contact';
  a.target = '_blank';
  a.rel = 'noopener';
  a.setAttribute('aria-label', 'Chat with Never Ends Enterprise on WhatsApp');
  a.dataset.waGeneral = '';
  a.innerHTML = icon('whatsapp');
  document.body.appendChild(a);

  document.addEventListener('click', (e) => {
    // Every general WhatsApp link (header, floating button, mobile menu, footer, shop page) opens the chat
    // with the shop's current WhatsApp number, even if it was clicked before the shop details had loaded.
    const wa = e.target.closest('[data-wa-general]');
    if (wa) {
      e.preventDefault();
      if (state.shop) chatGeneral(state.shop);
      else loadShop().then(chatGeneral).catch(() => { window.location.href = '/contact'; });
      return;
    }
    const call = e.target.closest('[data-call-link]');
    if (call && call.href.startsWith('tel:')) logCall();
  });
}

// ---------- Announcement ----------
function renderAnnouncement() {
  const host = document.getElementById('announcement');
  const a = state.settings?.announcement;
  if (!a?.enabled || !a.text) { host.innerHTML = ''; return; }
  const key = `nee_ann_${hash(a.text)}`;
  if (sessionStorage.getItem(key)) { host.innerHTML = ''; return; }
  const text = escapeHtml(a.text);
  const link = a.link && /^(\/|https:\/\/)/.test(a.link) ? escapeHtml(a.link) : null;
  host.innerHTML = `<div class="announcement" role="region" aria-label="Announcement">
    ${link ? `<a href="${link}">${text}</a>` : text}
    <button type="button" class="announcement-close" aria-label="Dismiss announcement">${icon('close')}</button></div>`;
  host.querySelector('.announcement-close').addEventListener('click', () => {
    sessionStorage.setItem(key, '1');
    host.innerHTML = '';
  });
}
const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 0).toString(36);

// ---------- Footer ----------
function renderFooter() {
  const footer = document.getElementById('site-footer');
  const shop = state.shop || {};
  const makes = ['Toyota', 'Honda', 'Nissan', 'Hyundai', 'Kia'].filter((m) => !state.settings?.vehicle_taxonomy || state.settings.vehicle_taxonomy[m]);
  const social = shop.social_links || {};
  const status = openStatus(shop.opening_hours);
  const socialLinks = [['facebook', 'Facebook'], ['instagram', 'Instagram'], ['tiktok', 'TikTok'], ['x', 'X']]
    .filter(([k]) => social[k])
    .map(([k, label]) => `<a href="${escapeHtml(social[k])}" target="_blank" rel="noopener" aria-label="${label}">${icon(k)}</a>`).join('');
  const tel = telHref(shop);

  const navLink = (href, label, attrs = '') => `<li><a href="${href}"${attrs}><span>${label}</span>${icon('chev-right')}</a></li>`;
  const info = (ic, html) => `<li><span class="footer-info-ic" aria-hidden="true">${icon(ic)}</span><span>${html}</span></li>`;

  footer.className = 'site-footer';
  footer.innerHTML = `
    <div class="container">
      <div class="footer-top">
        <div class="footer-brand">
          <a href="/" class="wordmark on-dark${shop.logo_url ? ' has-logo' : ''}" aria-label="${escapeHtml(shop.name || 'Never Ends Enterprise')} — home">${brandMarkInner(shop)}</a>
          <p>${escapeHtml(shop.tagline || 'Car engine radiators in Abossey Okai, Accra.')}</p>
        </div>
        ${socialLinks ? `<div class="footer-social">${socialLinks}</div>` : ''}
      </div>
      <div class="footer-grid">
        <nav class="footer-col" aria-labelledby="ft-shop">
          <h2 id="ft-shop">Shop</h2>
          <ul class="footer-links">
            ${navLink('/shop', 'All radiators')}
            ${navLink('/#find', 'Find by car')}
            ${navLink('/shop?sort=newest', 'New arrivals')}
            ${navLink('/shop?sort=top_rated', 'Top rated')}
          </ul>
        </nav>
        <nav class="footer-col" aria-labelledby="ft-makes">
          <h2 id="ft-makes">Popular brands</h2>
          <ul class="footer-links">${makes.map((m) => navLink(`/shop?make=${encodeURIComponent(m)}`, `${escapeHtml(m)} radiators`)).join('')}</ul>
        </nav>
        <div class="footer-col footer-visit">
          <h2>Visit us</h2>
          <ul class="footer-info">
            ${info('pin', escapeHtml(shop.address || 'Abossey Okai, Accra'))}
            ${tel ? info('phone', `<a href="${tel}" data-call-link>${escapeHtml(shop.phone || '')}</a>`) : ''}
            ${shop.whatsapp_phone ? info('whatsapp', `<a href="${waLink(shop.whatsapp_phone, generalMessage(shop.name)).url || '/contact'}" data-wa-general target="_blank" rel="noopener">${escapeHtml(shop.whatsapp_phone)} <span class="footer-info-note">WhatsApp</span></a>`) : ''}
            ${shop.email ? info('mail', `<a href="mailto:${escapeHtml(shop.email)}">${escapeHtml(shop.email)}</a>`) : ''}
            ${info('clock', `<span class="open-pill ${status.open ? 'is-open' : 'is-closed'}" style="background:rgba(255,255,255,.08);color:${status.open ? '#4ADE80' : '#FCA5A5'}">${escapeHtml(status.label)}</span> <a href="/contact" class="footer-hours-link">Directions & hours</a>`)}
          </ul>
        </div>
      </div>
      <div class="footer-bottom">
        <span>© ${new Date().getFullYear()} ${escapeHtml(shop.name || 'Never Ends Enterprise')}. All prices in Ghana cedis (₵).</span>
        <span><a href="/about">About</a> · <a href="/contact">Contact</a></span>
      </div>
    </div>`;
}

// ---------- Mobile menu ----------
function initMobileMenu() {
  const btn = document.querySelector('[data-open-menu]');
  const menu = document.createElement('div');
  menu.className = 'mobile-menu';
  menu.id = 'mobile-menu';
  menu.innerHTML = `
    <div class="mobile-menu-panel" role="dialog" aria-modal="true" aria-label="Menu">
      <div class="menu-head">
        <a href="/" class="wordmark" data-brand-mark><span class="wm-top">NEVER ENDS</span><span class="wm-bottom">ENTERPRISE</span></a>
        <button type="button" class="icon-btn" data-close aria-label="Close menu">${icon('close')}</button>
      </div>
      <nav aria-label="Mobile">
        <a href="/">Home ${icon('chev-right')}</a>
        <a href="/shop">Radiators ${icon('chev-right')}</a>
        <a href="/#find">Find by car ${icon('chev-right')}</a>
        <a href="/about">About ${icon('chev-right')}</a>
        <a href="/contact">Contact ${icon('chev-right')}</a>
      </nav>
      <div class="menu-foot">
        <a class="btn btn-whatsapp btn-block" data-wa-general href="/contact" target="_blank" rel="noopener">${icon('whatsapp')} Chat on WhatsApp</a>
        <a class="btn btn-outline btn-block" data-call-link href="/contact">${icon('phone')} Call shop</a>
      </div>
    </div>`;
  document.body.appendChild(menu);
  const panel = menu.querySelector('.mobile-menu-panel');
  const open = () => {
    menu.classList.add('is-open');
    btn.setAttribute('aria-expanded', 'true');
    paintShopLinks();
    setTimeout(() => panel.querySelector('[data-close]').focus(), 50);
  };
  const close = () => {
    if (!menu.classList.contains('is-open')) return;
    menu.classList.remove('is-open');
    btn.setAttribute('aria-expanded', 'false');
    btn.focus();
  };
  btn.addEventListener('click', open);
  menu.addEventListener('click', (e) => {
    if (e.target === menu || e.target.closest('[data-close]') || e.target.closest('nav a')) close();
  });
  menu.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  onRouteChange(close);
}

// ---------- Search with autocomplete ----------
function initSearch() {
  const toggle = document.querySelector('[data-toggle-search]');
  const mobile = document.getElementById('mobile-search');
  toggle.addEventListener('click', () => {
    const show = mobile.hidden;
    mobile.hidden = !show;
    toggle.setAttribute('aria-expanded', String(show));
    if (show) mobile.querySelector('input').focus();
  });
  onRouteChange(() => {
    const q = new URLSearchParams(location.search).get('search') || '';
    document.querySelectorAll('[data-search-form] input').forEach((i) => { if (document.activeElement !== i) i.value = location.pathname === '/shop' ? q : ''; });
  });
  document.querySelectorAll('[data-search-form]').forEach((form) => attachAutocomplete(form));
}

export function attachAutocomplete(form) {
  const input = form.querySelector('input');
  const list = document.createElement('div');
  const listId = `${input.id}-list`;
  list.className = 'autocomplete';
  list.id = listId;
  list.setAttribute('role', 'listbox');
  list.hidden = true;
  form.parentElement.style.position = 'relative';
  form.parentElement.appendChild(list);
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', listId);
  input.setAttribute('aria-expanded', 'false');

  let items = [];
  let active = -1;
  let controller = null;

  const close = () => {
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    active = -1;
  };
  const setActive = (i) => {
    const opts = list.querySelectorAll('[role="option"]');
    opts.forEach((o, idx) => o.setAttribute('aria-selected', String(idx === i)));
    active = i;
    if (opts[i]) {
      input.setAttribute('aria-activedescendant', opts[i].id);
      opts[i].scrollIntoView({ block: 'nearest' });
    }
  };

  const go = (q) => {
    close();
    input.blur();
    document.getElementById('mobile-search').hidden = true;
    navigate(`/shop?search=${encodeURIComponent(q)}`);
  };

  const search = debounce(async () => {
    const q = input.value.trim();
    if (q.length < 2) return close();
    controller?.abort();
    controller = new AbortController();
    const lower = q.toLowerCase();
    const cats = [
      ...(state.settings?.part_categories || []).map((c) => ({ c, kind: 'cat' })),
      ...Object.keys(state.settings?.vehicle_taxonomy || {}).map((c) => ({ c, kind: 'make' })),
    ].filter(({ c }) => c.toLowerCase().includes(lower)).slice(0, 3);
    let products = [];
    try {
      const res = await apiRequest(`/products?search=${encodeURIComponent(q)}&limit=5`, { signal: controller.signal });
      products = res.products;
    } catch (err) {
      if (err.name === 'AbortError') return;
    }
    items = [
      ...cats.map(({ c, kind }) => ({ href: kind === 'make' ? `/shop?make=${encodeURIComponent(c)}` : `/shop?category=${encodeURIComponent(c)}`, kind: 'cat', label: c, type: kind })),
      ...products.map((p) => ({ href: productPath(p), kind: 'product', p })),
    ];
    let idx = 0;
    list.innerHTML = `
      ${cats.length ? `<div class="ac-group">Browse</div>` : ''}
      ${items.filter((i) => i.kind === 'cat').map((i) => `
        <a class="ac-item" role="option" id="${listId}-${idx++}" href="${i.href}" aria-selected="false">
          <span class="ac-icon">${i.type === 'make' ? icon('car') : categoryIcon(i.label)}</span>
          <span class="ac-text"><span class="ac-name">${escapeHtml(i.label)}</span><span class="ac-meta">${i.type === 'make' ? `All ${escapeHtml(i.label)} radiators` : 'Vehicle type'}</span></span>
        </a>`).join('')}
      ${products.length ? `<div class="ac-group">Products</div>` : ''}
      ${items.filter((i) => i.kind === 'product').map((i) => `
        <a class="ac-item" role="option" id="${listId}-${idx++}" href="${i.href}" aria-selected="false">
          ${i.p.cover ? `<img src="${escapeHtml(imgUrl(i.p.cover, 160))}" alt="" width="40" height="40" loading="lazy" decoding="async" />` : `<span class="ac-icon">${categoryIcon(i.p.category)}</span>`}
          <span class="ac-text"><span class="ac-name">${escapeHtml(i.p.name)}</span><span class="ac-meta">${escapeHtml([i.p.brand, i.p.category].filter(Boolean).join(' · '))}</span></span>
          <span class="ac-price">${formatCedis(i.p.price)}</span>
        </a>`).join('')}
      ${!items.length ? `<div class="ac-group" style="text-transform:none;letter-spacing:0;padding:14px 10px">No quick matches. Press Enter to search everything.</div>` : ''}
      <a class="ac-all" href="/shop?search=${encodeURIComponent(q)}">See all results for “${escapeHtml(q)}”</a>`;
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    active = -1;
  }, 200);

  input.addEventListener('input', search);
  input.addEventListener('keydown', (e) => {
    const count = list.querySelectorAll('[role="option"]').length;
    if (e.key === 'ArrowDown' && !list.hidden) { e.preventDefault(); setActive(Math.min(count - 1, active + 1)); }
    else if (e.key === 'ArrowUp' && !list.hidden) { e.preventDefault(); setActive(Math.max(-1, active - 1)); }
    else if (e.key === 'Escape') close();
    else if (e.key === 'Enter' && active >= 0) {
      e.preventDefault();
      const opt = list.querySelectorAll('[role="option"]')[active];
      close();
      navigate(opt.getAttribute('href'));
    }
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (q) go(q);
  });
  list.addEventListener('click', (e) => {
    if (e.target.closest('a')) {
      close();
      document.getElementById('mobile-search').hidden = true;
    }
  });
  document.addEventListener('click', (e) => {
    if (!form.parentElement.contains(e.target)) close();
  });
}
