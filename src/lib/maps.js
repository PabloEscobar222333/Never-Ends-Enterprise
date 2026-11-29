// Loads the Google Maps JavaScript API once (shared promise) and creates pin maps.
import { iconPath } from './icons.js';

let loader = null;
export const hasMapsKey = () => !!import.meta.env.VITE_GOOGLE_MAPS_API_KEY;

export function loadGoogleMaps() {
  const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
  if (!key) return Promise.reject(new Error('Google Maps key is not set (VITE_GOOGLE_MAPS_API_KEY).'));
  if (loader) return loader;

  loader = new Promise((resolve, reject) => {
    window.gm_authFailure = () => {
      console.error('[maps] Google Maps refused the API key. Check the key, that billing is on, and that this domain is allowed in Google Cloud.');
      document.dispatchEvent(new CustomEvent('maps:auth-failure'));
    };
    const callback = '__neeMapsReady';
    window[callback] = async () => {
      try {
        const [maps, marker, core] = await Promise.all([
          google.maps.importLibrary('maps'),
          google.maps.importLibrary('marker'),
          google.maps.importLibrary('core'),
        ]);
        resolve({ maps, marker, core });
      } catch (err) {
        reject(err);
      }
    };
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&loading=async&callback=${callback}`;
    script.async = true;
    script.onerror = () => {
      loader = null;
      reject(new Error('Google Maps could not load. Check your connection.'));
    };
    document.head.appendChild(script);
  }).catch((err) => {
    loader = null;
    throw err;
  });
  return loader;
}

function pinElement() {
  const [w, h, , , d] = iconPath('pin').icon;
  const el = document.createElement('div');
  el.className = 'map-pin';
  el.innerHTML = `<svg viewBox="0 0 ${w} ${h}" width="34" height="44" aria-hidden="true"><path fill="currentColor" d="${d}"/></svg>`;
  return el;
}

/** Map without an API key: Google's keyless embed (view only). */
export function embedFallback(el, lat, lng, zoom = 16) {
  el.innerHTML = `<iframe title="Map showing the shop location" loading="lazy" referrerpolicy="no-referrer-when-downgrade"
    src="https://maps.google.com/maps?q=${lat},${lng}&z=${zoom}&output=embed"></iframe>`;
  return { fallback: true, setPosition: (a, b) => embedFallback(el, a, b, zoom), destroy() { el.innerHTML = ''; } };
}

/**
 * createPinMap(el, lat, lng, { zoom, draggable, onMove(lat, lng), typeSwitch, recenter })
 * One pin (AdvancedMarkerElement with a Font Awesome location icon in brand green).
 */
export async function createPinMap(el, lat, lng, options = {}) {
  const { zoom = 16, draggable = false, onMove, typeSwitch = true, recenter = true } = options;
  let libs;
  try {
    libs = await loadGoogleMaps();
  } catch (err) {
    if (draggable) throw err;
    return embedFallback(el, lat, lng, zoom);
  }
  const { Map } = libs.maps;
  const { AdvancedMarkerElement } = libs.marker;
  el.innerHTML = '';
  const canvas = document.createElement('div');
  canvas.style.cssText = 'position:absolute;inset:0';
  el.appendChild(canvas);

  const map = new Map(canvas, {
    center: { lat, lng }, zoom,
    mapId: import.meta.env.VITE_GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID',
    disableDefaultUI: true, zoomControl: true, gestureHandling: draggable ? 'greedy' : 'cooperative', clickableIcons: false,
  });
  const marker = new AdvancedMarkerElement({ map, position: { lat, lng }, content: pinElement(), gmpDraggable: draggable, title: 'Shop location' });

  const move = (pos) => {
    marker.position = pos;
    onMove?.(pos.lat, pos.lng);
  };
  if (draggable) {
    marker.addListener('dragend', () => {
      const p = marker.position;
      onMove?.(typeof p.lat === 'function' ? p.lat() : p.lat, typeof p.lng === 'function' ? p.lng() : p.lng);
    });
    map.addListener('click', (e) => move({ lat: e.latLng.lat(), lng: e.latLng.lng() }));
  }

  const ctrls = document.createElement('div');
  ctrls.className = 'map-ctrls';
  if (typeSwitch) {
    const sw = document.createElement('div');
    sw.className = 'map-type';
    sw.innerHTML = `<button type="button" aria-pressed="true" data-type="roadmap">Map</button><button type="button" aria-pressed="false" data-type="hybrid">Satellite</button>`;
    sw.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      map.setMapTypeId(b.dataset.type);
      sw.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    });
    ctrls.appendChild(sw);
  }
  if (recenter) {
    const rc = document.createElement('button');
    rc.type = 'button';
    rc.className = 'icon-btn is-sm';
    rc.setAttribute('aria-label', 'Recentre on the pin');
    const [w, h, , , d] = iconPath('crosshairs').icon;
    rc.innerHTML = `<svg class="i" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path fill="currentColor" d="${d}"/></svg>`;
    rc.addEventListener('click', () => map.panTo(marker.position));
    ctrls.appendChild(rc);
  }
  el.appendChild(ctrls);

  return {
    map, marker,
    setPosition(a, b) {
      marker.position = { lat: a, lng: b };
      map.panTo({ lat: a, lng: b });
    },
    destroy() { el.innerHTML = ''; },
  };
}

/** Address search (needs the Geocoding API enabled for the key). */
export async function geocodeAddress(address) {
  await loadGoogleMaps();
  const { Geocoder } = await google.maps.importLibrary('geocoding');
  const geocoder = new Geocoder();
  const { results } = await geocoder.geocode({ address, region: 'gh', componentRestrictions: { country: 'GH' } });
  if (!results?.length) throw new Error('No place found for that address.');
  const r = results[0];
  return { lat: r.geometry.location.lat(), lng: r.geometry.location.lng(), formatted: r.formatted_address };
}
