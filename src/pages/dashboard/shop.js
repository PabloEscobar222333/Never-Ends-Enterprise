// Shop info: name, tagline, about, logo, cover, phones, email, hours, social links, and the location picker.
import { apiRequest } from '../../api.js';
import { loadShop, setShop } from '../../state.js';
import { icon } from '../../lib/icons.js';
import { escapeHtml } from '../../lib/escape.js';
import { imgUrl } from '../../lib/format.js';
import { DAYS, DAY_NAMES } from '../../lib/hours.js';
import { compressImage, dataUrlBytes } from '../../lib/image-compress.js';
import { showToast } from '../../components/toast.js';

// Approximate preset spots around Abossey Okai — the owner should fine-tune the pin by dragging it.
const PRESETS = [
  ['Abossey Okai (centre)', 5.5537, -0.2290],
  ['Abossey Okai Road / Odawna side', 5.5578, -0.2262],
  ['Abossey Okai near Kaneshie side', 5.5590, -0.2330],
  ['Abossey Okai near Korle Bu side', 5.5495, -0.2280],
];
const BOUNDS = { minLat: 4.5, maxLat: 11.2, minLng: -3.3, maxLng: 1.2 };
const inGhana = (lat, lng) => lat >= BOUNDS.minLat && lat <= BOUNDS.maxLat && lng >= BOUNDS.minLng && lng <= BOUNDS.maxLng;

export async function render(ui) {
  const shop = await loadShop(true);
  const hours = shop.opening_hours || {};
  const social = shop.social_links || {};
  const ld = shop.location_data || {};
  const media = { logo: undefined, cover: undefined }; // undefined = unchanged, null = remove, data URL = new

  ui.content.innerHTML = `
    <form class="panel" data-info novalidate>
      <h2>Basics</h2>
      <div class="form-grid cols-2">
        <div class="field"><label for="s-name">Shop name *</label><input id="s-name" name="name" class="input" required maxlength="255" value="${escapeHtml(shop.name || '')}" /></div>
        <div class="field"><label for="s-tag">Tagline</label><input id="s-tag" name="tagline" class="input" maxlength="160" value="${escapeHtml(shop.tagline || '')}" /></div>
        <div class="field span-2"><label for="s-about">About us</label><textarea id="s-about" name="about" class="textarea" rows="5" maxlength="4000">${escapeHtml(shop.about || '')}</textarea></div>
      </div>

      <h2>Contact</h2>
      <div class="form-grid cols-2">
        <div class="field"><label for="s-wa">WhatsApp number</label><input id="s-wa" name="whatsapp_phone" class="input" inputmode="tel" value="${escapeHtml(shop.whatsapp_phone || '')}" placeholder="024 123 4567" />
          <p class="field-hint">Used for every "Chat on WhatsApp" button.</p></div>
        <div class="field"><label for="s-phone">Call number</label><input id="s-phone" name="phone" class="input" inputmode="tel" value="${escapeHtml(shop.phone || '')}" placeholder="024 123 4567" /></div>
        <div class="field"><label for="s-email">Email</label><input id="s-email" name="email" class="input" type="email" value="${escapeHtml(shop.email || '')}" /></div>
        <div class="field"><label for="s-addr">Address</label><input id="s-addr" name="address" class="input" maxlength="500" value="${escapeHtml(shop.address || '')}" /></div>
      </div>

      <h2>Logo & cover photo</h2>
      <div class="form-grid cols-2">
        ${['logo', 'cover'].map((k) => `
          <div class="field"><span class="field-label">${k === 'logo' ? 'Logo' : 'Cover photo'}</span>
            <div class="media-edit">
              ${shop[`${k}_url`] ? `<img class="media-preview ${k === 'cover' ? 'is-wide' : ''}" data-preview="${k}" src="${escapeHtml(imgUrl(shop[`${k}_url`], 400))}" alt="Current ${k}" />`
                : `<span class="media-preview ${k === 'cover' ? 'is-wide' : ''}" data-preview="${k}">${icon('image')}</span>`}
              <div style="display:grid;gap:6px">
                <label class="btn btn-outline btn-sm">${icon('image')} Choose photo<input type="file" accept="image/*" class="sr-only" data-media="${k}" /></label>
                <button type="button" class="btn btn-ghost btn-sm" data-remove-media="${k}">Remove</button>
              </div>
            </div></div>`).join('')}
      </div>

      <h2>Opening hours <span class="muted" style="font-size:var(--fs-sm);font-weight:500">Ghana time (GMT)</span></h2>
      <div class="hours-edit">
        ${DAYS.map((d) => `
          <div class="hours-row ${hours[d] ? '' : 'is-closed'}" data-day="${d}">
            <label class="switch"><input type="checkbox" data-open ${hours[d] ? 'checked' : ''} /> ${DAY_NAMES[d].slice(0, 3)}</label>
            <div class="times">
              <label class="sr-only" for="o-${d}">${DAY_NAMES[d]} opens</label><select id="o-${d}" class="select" data-o>${timeOptions(hours[d]?.open || '07:30')}</select>
              <span class="times-to" aria-hidden="true">to</span>
              <label class="sr-only" for="c-${d}">${DAY_NAMES[d]} closes</label><select id="c-${d}" class="select" data-c>${timeOptions(hours[d]?.close || '18:00')}</select>
              ${hours[d] ? '' : '<span class="muted closed-label">Closed</span>'}
            </div>
          </div>`).join('')}
      </div>

      <h2>Social links</h2>
      <div class="form-grid cols-2">
        ${[['facebook', 'Facebook'], ['instagram', 'Instagram'], ['tiktok', 'TikTok'], ['x', 'X (Twitter)']].map(([k, l]) => `
          <div class="field"><label for="sl-${k}">${icon(k)} ${l}</label><input id="sl-${k}" name="social_${k}" class="input" type="url" inputmode="url" placeholder="https://…" value="${escapeHtml(social[k] || '')}" /></div>`).join('')}
      </div>
      <p class="field-error" data-error role="alert"></p>
      <div class="save-bar"><button type="submit" class="btn btn-green">${icon('check')} Save shop info</button></div>
    </form>

    <section class="panel" aria-labelledby="loc-title" data-loc>
      <h2 id="loc-title">Shop location</h2>
      <p class="panel-sub">Customers' "Get directions" button takes them to this pin. Stand in the shop and tap "Use my location" for the most accurate pin, then drag it if needed.</p>
      <div class="loc-tools">
        <button type="button" class="btn btn-black" data-gps>${icon('locate')} Use my location</button>
        <label class="sr-only" for="loc-preset">Preset spots</label>
        <select id="loc-preset" class="select" style="width:auto" data-preset><option value="">Preset spots around Abossey Okai…</option>
          ${PRESETS.map(([n], i) => `<option value="${i}">${n}</option>`).join('')}</select>
      </div>
      <form class="loc-search" data-loc-search>
        <label class="sr-only" for="loc-q">Search an address</label>
        <input id="loc-q" class="input" placeholder="Search an address or place in Accra" />
        <button class="btn btn-outline" type="submit">${icon('search')} Search</button>
      </form>
      <div class="map-box loc-map" data-loc-map></div>
      <p class="loc-status" data-loc-status aria-live="polite">${shop.latitude != null ? `Current pin: ${Number(shop.latitude).toFixed(6)}, ${Number(shop.longitude).toFixed(6)}${ld.source ? ` (set by ${ld.source.replace('_', ' ')})` : ''}` : 'No pin yet.'}</p>
      <div class="form-grid cols-2">
        <div class="field"><label for="loc-lat">Latitude</label><input id="loc-lat" class="input" inputmode="decimal" data-lat value="${shop.latitude ?? ''}" /></div>
        <div class="field"><label for="loc-lng">Longitude</label><input id="loc-lng" class="input" inputmode="decimal" data-lng value="${shop.longitude ?? ''}" /></div>
        <div class="field"><label for="loc-stall">Stall number</label><input id="loc-stall" class="input" maxlength="60" data-stall value="${escapeHtml(ld.stall_number || '')}" placeholder="e.g. Stall 14B" /></div>
        <div class="field"><label for="loc-land">Landmarks</label><input id="loc-land" class="input" maxlength="300" data-landmarks value="${escapeHtml(ld.landmarks || '')}" placeholder="e.g. Opposite the big Shell station" /></div>
      </div>
      <div style="display:flex;justify-content:flex-end"><button type="button" class="btn btn-green" data-save-loc>${icon('pin')} Save location</button></div>
    </section>`;

  // ---- Shop info form ----
  const form = ui.content.querySelector('[data-info]');
  form.addEventListener('change', async (e) => {
    const row = e.target.closest('[data-day]');
    if (row && e.target.matches('[data-open]')) {
      row.classList.toggle('is-closed', !e.target.checked);
      row.querySelector('.closed-label')?.remove();
      if (!e.target.checked) row.querySelector('.times').insertAdjacentHTML('beforeend', '<span class="muted closed-label">Closed</span>');
    }
    const kind = e.target.dataset.media;
    if (kind && e.target.files[0]) {
      try {
        const src = await compressImage(e.target.files[0]);
        if (dataUrlBytes(src) > 2 * 1024 * 1024) throw new Error('That photo is over 2 MB even after shrinking.');
        if (!/^data:image\/(jpeg|png|webp|gif)/.test(src)) throw new Error('That photo format is not supported here. Try a JPEG.');
        media[kind] = src;
        form.querySelector(`[data-preview="${kind}"]`).outerHTML = `<img class="media-preview ${kind === 'cover' ? 'is-wide' : ''}" data-preview="${kind}" src="${src}" alt="New ${kind}" />`;
      } catch (err) { showToast(err.message, 'error'); }
    }
  });
  form.addEventListener('click', (e) => {
    const rm = e.target.closest('[data-remove-media]');
    if (!rm) return;
    const kind = rm.dataset.removeMedia;
    media[kind] = null;
    form.querySelector(`[data-preview="${kind}"]`).outerHTML = `<span class="media-preview ${kind === 'cover' ? 'is-wide' : ''}" data-preview="${kind}">${icon('image')}</span>`;
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = form.querySelector('[data-error]');
    err.textContent = '';
    const opening = {};
    let bad = null;
    form.querySelectorAll('[data-day]').forEach((row) => {
      const d = row.dataset.day;
      if (!row.querySelector('[data-open]').checked) { opening[d] = null; return; }
      const open = row.querySelector('[data-o]').value;
      const close = row.querySelector('[data-c]').value;
      if (!open || !close || open >= close) bad = `Check ${DAY_NAMES[d]}: closing time must be after opening time.`;
      opening[d] = { open, close };
    });
    if (bad) { err.textContent = bad; return; }
    const body = {
      name: form.name.value, tagline: form.tagline.value, about: form.about.value, phone: form.phone.value,
      whatsapp_phone: form.whatsapp_phone.value, email: form.email.value, address: form.address.value, opening_hours: opening,
      social_links: Object.fromEntries(['facebook', 'instagram', 'tiktok', 'x'].map((k) => [k, form[`social_${k}`].value.trim()])),
      logo: media.logo, cover: media.cover,
    };
    const btn = form.querySelector('[type="submit"]');
    btn.disabled = true;
    try {
      const updated = await apiRequest('/shop', { method: 'PUT', body });
      setShop(updated);
      media.logo = undefined;
      media.cover = undefined;
      showToast('Shop info saved. The site and WhatsApp links use it now.', 'success');
    } catch (ex) {
      err.textContent = ex.message;
    } finally {
      btn.disabled = false;
    }
  });

  // ---- Location picker ----
  const loc = ui.content.querySelector('[data-loc]');
  const statusEl = loc.querySelector('[data-loc-status]');
  const latEl = loc.querySelector('[data-lat]');
  const lngEl = loc.querySelector('[data-lng]');
  let picked = { source: ld.source || 'manual_pin', accuracy: ld.accuracy_meters ?? null, formatted: ld.formatted_address || null };
  let mapApi = null;

  const setStatus = (text, kind = '') => {
    statusEl.textContent = text;
    statusEl.className = `loc-status ${kind ? `is-${kind}` : ''}`;
  };
  const setPoint = (lat, lng, source, extra = {}) => {
    latEl.value = lat.toFixed(6);
    lngEl.value = lng.toFixed(6);
    picked = { source, accuracy: extra.accuracy ?? null, formatted: extra.formatted ?? picked.formatted };
    mapApi?.setPosition(lat, lng);
    if (!inGhana(lat, lng)) setStatus('That point is outside Ghana. Move the pin to the shop in Abossey Okai.', 'error');
    else setStatus(`Pin set: ${lat.toFixed(6)}, ${lng.toFixed(6)}${extra.accuracy ? ` (accurate to about ${Math.round(extra.accuracy)} m)` : ''}. Press "Save location" to keep it.`, 'ok');
  };

  const mapEl = loc.querySelector('[data-loc-map]');
  const startLat = shop.latitude ?? PRESETS[0][1];
  const startLng = shop.longitude ?? PRESETS[0][2];
  import('../../lib/maps.js').then(async ({ createPinMap, hasMapsKey }) => {
    if (!hasMapsKey()) {
      mapEl.innerHTML = `<div class="map-fallback"><div>${icon('map')}<p>The map needs a Google Maps key (VITE_GOOGLE_MAPS_API_KEY).<br>You can still use GPS, presets, or type the coordinates.</p></div></div>`;
      return;
    }
    try {
      mapApi = await createPinMap(mapEl, startLat, startLng, {
        zoom: 17, draggable: true,
        onMove: (lat, lng) => setPoint(lat, lng, 'manual_pin'),
      });
    } catch (err) {
      mapEl.innerHTML = `<div class="map-fallback"><div>${icon('warn')}<p>${escapeHtml(err.message)}</p></div></div>`;
    }
  });

  loc.querySelector('[data-gps]').addEventListener('click', () => {
    if (!('geolocation' in navigator)) { setStatus('This browser cannot share its location. Use a preset or drag the pin.', 'error'); return; }
    setStatus('Finding your location… allow location access if your phone asks.');
    navigator.geolocation.getCurrentPosition(
      (pos) => setPoint(pos.coords.latitude, pos.coords.longitude, 'gps', { accuracy: pos.coords.accuracy }),
      (err) => {
        const msg = {
          1: 'Location permission was denied. Allow location for this site in your browser settings, or drag the pin instead.',
          2: 'Your location is unavailable right now. Turn on GPS / location services, or drag the pin instead.',
          3: 'Finding your location took too long (10 seconds). Try again near a window or outside, or drag the pin.',
        }[err.code] || 'Could not get your location.';
        setStatus(msg, 'error');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  });

  loc.querySelector('[data-preset]').addEventListener('change', (e) => {
    if (e.target.value === '') return;
    const [name, lat, lng] = PRESETS[Number(e.target.value)];
    setPoint(lat, lng, 'preset', { formatted: `${name}, Accra, Ghana` });
  });

  loc.querySelector('[data-loc-search]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = loc.querySelector('#loc-q').value.trim();
    if (!q) return;
    setStatus('Searching…');
    try {
      const { geocodeAddress } = await import('../../lib/maps.js');
      const r = await geocodeAddress(q);
      setPoint(r.lat, r.lng, 'search', { formatted: r.formatted });
    } catch (err) {
      setStatus(`Address search did not work: ${err.message} (It needs a Google Maps key with the Geocoding API enabled.) Use GPS, a preset or drag the pin instead.`, 'error');
    }
  });

  [latEl, lngEl].forEach((el) => el.addEventListener('change', () => {
    const lat = Number(latEl.value);
    const lng = Number(lngEl.value);
    if (Number.isFinite(lat) && Number.isFinite(lng)) setPoint(lat, lng, 'manual_pin');
  }));

  loc.querySelector('[data-save-loc]').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const lat = Number(latEl.value);
    const lng = Number(lngEl.value);
    if (!latEl.value || !lngEl.value || !Number.isFinite(lat) || !Number.isFinite(lng)) { setStatus('Set the pin first.', 'error'); return; }
    if (!inGhana(lat, lng)) { setStatus('That point is outside Ghana. Move the pin to the shop in Abossey Okai.', 'error'); return; }
    btn.disabled = true;
    try {
      const updated = await apiRequest('/shop/location', {
        method: 'PUT',
        body: {
          latitude: lat, longitude: lng, source: picked.source, accuracy_meters: picked.accuracy, formatted_address: picked.formatted,
          stall_number: loc.querySelector('[data-stall]').value, landmarks: loc.querySelector('[data-landmarks]').value,
        },
      });
      setShop(updated);
      setStatus('Location saved. "Get directions" now goes to this pin.', 'ok');
      showToast('Shop location saved.', 'success');
    } catch (err) {
      setStatus(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  });
}

/** Times of day in 15-minute steps as <option>s ("07:30" shown as "7:30 AM"); keeps an off-grid saved time. */
function timeOptions(selected) {
  const values = [];
  for (let m = 0; m < 24 * 60; m += 15) values.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  if (selected && !values.includes(selected)) values.push(selected), values.sort();
  const label = (v) => {
    const [h, min] = v.split(':').map(Number);
    return `${h % 12 || 12}:${String(min).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
  };
  return values.map((v) => `<option value="${v}"${v === selected ? ' selected' : ''}>${label(v)}</option>`).join('');
}
