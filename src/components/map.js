// Shop map that only loads when it scrolls into view (keeps the first load fast).
import { icon } from '../lib/icons.js';

export function mountShopMap(el, shop, { zoom = 16 } = {}) {
  if (!el) return () => {};
  if (shop?.latitude == null || shop?.longitude == null) {
    el.innerHTML = `<div class="map-fallback"><div>${icon('pin')}<p>The shop pin has not been set yet.</p></div></div>`;
    return () => {};
  }
  el.innerHTML = `<div class="map-fallback"><div>${icon('map')}<p>Loading map…</p></div></div>`;
  let instance = null;
  let cancelled = false;
  const load = async () => {
    const { createPinMap } = await import('../lib/maps.js');
    if (cancelled) return;
    instance = await createPinMap(el, shop.latitude, shop.longitude, { zoom });
  };
  const io = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) {
      io.disconnect();
      load().catch(() => {
        el.innerHTML = `<div class="map-fallback"><div>${icon('map')}<p>The map could not load. Use “Get directions” instead.</p></div></div>`;
      });
    }
  }, { rootMargin: '200px' });
  io.observe(el);
  return () => { cancelled = true; io.disconnect(); instance?.destroy?.(); };
}
