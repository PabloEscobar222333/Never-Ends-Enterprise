import { loadShop, subscribe, state } from '../state.js';
import { icon } from '../lib/icons.js';
import { escapeHtml } from '../lib/escape.js';
import { mountShopMap } from '../components/map.js';
import { openStatus, DAYS, DAY_NAMES, to12h, todayKey } from '../lib/hours.js';
import { chatGeneral, openDirections, telHref, logCall, cleanWhatsAppNumber } from '../lib/whatsapp.js';
import { setMeta, setJsonLd, localBusinessJsonLd } from '../lib/seo.js';

export async function render(main) {
  setMeta({ title: 'Contact & directions', description: 'Find Never Ends Enterprise in Abossey Okai, Accra: map, directions, stall number, landmarks, opening hours, phone and WhatsApp.' });
  main.innerHTML = `<div class="container page-head"><div class="skeleton sk-line" style="width:240px;height:40px"></div></div>`;
  const shop = await loadShop();
  if (!main.isConnected) return undefined;

  let mapCleanup = () => {};
  const paint = (s) => {
    const ld = s.location_data || {};
    const status = openStatus(s.opening_hours);
    const tel = telHref(s);
    const wa = cleanWhatsAppNumber(s.whatsapp_phone || s.phone);
    const today = todayKey();
    const social = s.social_links || {};
    main.innerHTML = `
      <div class="container page-head">
        <nav class="breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a>${icon('chev-right')}<span aria-current="page">Contact</span></nav>
        <div style="display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap">
          <div><h1 style="font-size:var(--fs-2xl)">Visit or message us</h1>
          <p class="muted" style="margin-top:8px">${escapeHtml(s.address || 'Abossey Okai, Accra')}</p></div>
          <span class="open-pill ${status.open ? 'is-open' : 'is-closed'}" style="height:36px;font-size:var(--fs-sm)">${escapeHtml(status.label)}</span>
        </div>
      </div>
      <div class="container contact-grid">
        <div class="map-box" data-map></div>
        <div class="contact-cards">
          <div class="card card-pad" style="display:grid;gap:12px">
            <button type="button" class="btn btn-directions btn-lg btn-dot btn-block" data-directions>Get directions <span class="dot">${icon('chevrons')}</span></button>
            <div class="visit-actions" style="grid-template-columns:1fr 1fr">
              <button type="button" class="btn btn-whatsapp" data-wa ${wa.error ? 'disabled' : ''}>${icon('whatsapp')} WhatsApp</button>
              ${tel ? `<a class="btn btn-outline" href="${tel}" data-call>${icon('phone')} Call shop</a>` : ''}
            </div>
            <p class="field-hint">Directions open Google Maps starting from where you are now.</p>
          </div>
          <div class="card card-pad" style="display:grid;gap:18px">
            <div class="contact-line"><span class="ic">${icon('pin')}</span><div><small>Address</small><strong>${escapeHtml(s.address || 'Abossey Okai, Accra')}</strong></div></div>
            ${ld.stall_number ? `<div class="contact-line"><span class="ic">${icon('store')}</span><div><small>Stall number</small><strong>${escapeHtml(ld.stall_number)}</strong></div></div>` : ''}
            ${ld.landmarks ? `<div class="contact-line"><span class="ic">${icon('flag')}</span><div><small>Landmarks</small><strong>${escapeHtml(ld.landmarks)}</strong></div></div>` : ''}
            ${s.phone ? `<div class="contact-line"><span class="ic">${icon('phone')}</span><div><small>Phone</small><a href="${tel}" data-call>${escapeHtml(s.phone)}</a></div></div>` : ''}
            ${s.whatsapp_phone ? `<div class="contact-line"><span class="ic">${icon('whatsapp')}</span><div><small>WhatsApp</small><strong>${escapeHtml(s.whatsapp_phone)}</strong></div></div>` : ''}
            ${s.email ? `<div class="contact-line"><span class="ic">${icon('mail')}</span><div><small>Email</small><a href="mailto:${escapeHtml(s.email)}">${escapeHtml(s.email)}</a></div></div>` : ''}
          </div>
          <div class="card card-pad">
            <h2 style="font-size:var(--fs-md);margin-bottom:12px;display:flex;gap:8px;align-items:center">${icon('clock')} Opening hours <span class="muted" style="font-weight:400;font-size:var(--fs-xs)">(Ghana time, GMT)</span></h2>
            <div class="hours">
              ${DAYS.map((d) => {
                const h = s.opening_hours?.[d];
                return `<div class="${d === today ? 'is-today' : ''}"><span>${DAY_NAMES[d]}${d === today ? ' (today)' : ''}</span><span class="${h ? '' : 'closed'}">${h ? `${to12h(h.open)} – ${to12h(h.close)}` : 'Closed'}</span></div>`;
              }).join('')}
            </div>
          </div>
          ${Object.values(social).some(Boolean) ? `
          <div class="card card-pad">
            <h2 style="font-size:var(--fs-md);margin-bottom:12px">Follow us</h2>
            <div style="display:flex;gap:10px">${[['facebook', 'Facebook'], ['instagram', 'Instagram'], ['tiktok', 'TikTok'], ['x', 'X']].filter(([k]) => social[k])
              .map(([k, l]) => `<a class="icon-btn" href="${escapeHtml(social[k])}" target="_blank" rel="noopener" aria-label="${l}">${icon(k)}</a>`).join('')}</div>
          </div>` : ''}
        </div>
      </div>`;
    main.querySelector('[data-directions]').addEventListener('click', () => openDirections(s));
    main.querySelector('[data-wa]').addEventListener('click', () => chatGeneral(s));
    main.querySelectorAll('[data-call]').forEach((a) => a.addEventListener('click', () => logCall()));
    mapCleanup();
    mapCleanup = mountShopMap(main.querySelector('[data-map]'), s);
    setJsonLd('shop-jsonld', localBusinessJsonLd(s));
  };
  paint(shop);

  // Open/closed label stays accurate while the page is open
  let lastShop = shop;
  const unsub = subscribe(() => { if (state.shop && state.shop !== lastShop) { lastShop = state.shop; paint(state.shop); } });
  const timer = setInterval(() => {
    const pill = main.querySelector('.page-head .open-pill');
    if (!pill) return;
    const st = openStatus(lastShop.opening_hours);
    pill.textContent = st.label;
    pill.className = `open-pill ${st.open ? 'is-open' : 'is-closed'}`;
  }, 60000);

  return () => { mapCleanup(); unsub(); clearInterval(timer); setJsonLd('shop-jsonld', null); };
}
