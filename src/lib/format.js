const cedis = new Intl.NumberFormat('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** ₵ 1,250.00 */
export const formatCedis = (amount) => `₵ ${cedis.format(Number(amount) || 0)}`;
/** ₵1,250.00 (no space, for WhatsApp messages) */
export const formatCedisTight = (amount) => `₵${cedis.format(Number(amount) || 0)}`;

export function formatDate(value) {
  if (!value) return '';
  return new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Accra' });
}

export function timeAgo(value) {
  const diff = (Date.now() - new Date(value).getTime()) / 1000;
  if (diff < 60) return 'just now';
  const units = [[31536000, 'year'], [2592000, 'month'], [604800, 'week'], [86400, 'day'], [3600, 'hour'], [60, 'minute']];
  for (const [secs, name] of units) {
    const n = Math.floor(diff / secs);
    if (n >= 1) return `${n} ${name}${n > 1 ? 's' : ''} ago`;
  }
  return formatDate(value);
}

export const productPath = (p) => `/product/${p.id}-${p.slug || 'item'}`;

export const initials = (name) => String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function debounce(fn, ms = 250) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

/** Resized copy of a product/shop photo (the server makes 160, 400 and 800 px WebP versions). Other URLs pass through. */
export function imgUrl(src, width) {
  if (!src || !/^\/api\/(products\/\d+\/images\/\d+|shop\/images\/)/.test(src)) return src;
  return `${src}${src.includes('?') ? '&' : '?'}w=${width}`;
}

/** srcset for a product photo: 400, 800 and 1,200 px WebP versions (the stored original is never sent). */
export function imgSrcset(src) {
  if (!src || src === imgUrl(src, 400)) return '';
  return `${imgUrl(src, 400)} 400w, ${imgUrl(src, 800)} 800w, ${imgUrl(src, 1200)} 1200w`;
}
