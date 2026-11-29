// Client-side titles, descriptions, canonical URLs and JSON-LD for each page.
import { state } from '../state.js';

const site = () => state.shop?.name || 'Never Ends Enterprise';

function meta(attr, key, content) {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

export function setMeta({ title, description, path, image, type = 'website' }) {
  const SITE = site();
  const fullTitle = title ? `${title} | ${SITE}` : `${SITE} — Car Engine Radiators in Abossey Okai, Accra`;
  document.title = fullTitle;
  if (description) {
    meta('name', 'description', description);
    meta('property', 'og:description', description);
  }
  meta('property', 'og:title', title || SITE);
  meta('property', 'og:type', type);
  const url = `${location.origin}${path ?? location.pathname}`;
  meta('property', 'og:url', url);
  if (image) meta('property', 'og:image', image);
  let canonical = document.head.querySelector('link[rel="canonical"]');
  if (!canonical) {
    canonical = document.createElement('link');
    canonical.rel = 'canonical';
    document.head.appendChild(canonical);
  }
  canonical.href = url;
}

export function setJsonLd(id, data) {
  let el = document.getElementById(id);
  if (!data) { el?.remove(); return; }
  if (!el) {
    el = document.createElement('script');
    el.type = 'application/ld+json';
    el.id = id;
    document.head.appendChild(el);
  }
  el.textContent = JSON.stringify(data).replace(/</g, '\\u003c');
}

const DAY_SCHEMA = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };

export function localBusinessJsonLd(shop) {
  if (!shop) return null;
  const hours = Object.entries(shop.opening_hours || {}).filter(([, h]) => h).map(([d, h]) => ({
    '@type': 'OpeningHoursSpecification', dayOfWeek: `https://schema.org/${DAY_SCHEMA[d]}`, opens: h.open, closes: h.close,
  }));
  return {
    '@context': 'https://schema.org',
    '@type': 'AutoPartsStore',
    name: shop.name,
    description: shop.tagline || undefined,
    url: location.origin,
    telephone: shop.phone || undefined,
    email: shop.email || undefined,
    image: shop.cover_url ? new URL(shop.cover_url, location.origin).href : `${location.origin}/icons/og-default.jpg`,
    logo: shop.logo_url ? new URL(shop.logo_url, location.origin).href : `${location.origin}/icons/icon-512.png`,
    address: {
      '@type': 'PostalAddress',
      streetAddress: [shop.location_data?.stall_number, shop.address].filter((s) => s && !s.includes('PLACEHOLDER')).join(', ') || 'Abossey Okai',
      addressLocality: 'Accra', addressRegion: 'Greater Accra', addressCountry: 'GH',
    },
    ...(shop.latitude != null ? { geo: { '@type': 'GeoCoordinates', latitude: shop.latitude, longitude: shop.longitude } } : {}),
    ...(hours.length ? { openingHoursSpecification: hours } : {}),
    sameAs: Object.values(shop.social_links || {}).filter(Boolean),
    priceRange: '₵₵',
  };
}
