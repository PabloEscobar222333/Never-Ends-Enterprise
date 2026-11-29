// Shared server helpers.
import { query } from './db.js';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const httpError = (status, message) => new HttpError(status, message);

/** Wrap an async route so thrown errors reach the JSON error handler. */
export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** Normalise a phone number to +<digits>. Local Ghana 0XXXXXXXXX becomes +233XXXXXXXXX. */
export function normalizePhone(input) {
  if (!input) return null;
  let digits = String(input).replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 10 && digits.startsWith('0')) digits = '233' + digits.slice(1);
  if (digits.length < 8) return null;
  return '+' + digits;
}

export const phoneDigits = (value) => String(value || '').replace(/\D/g, '');

export const isEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());

/** Weak PINs: one digit repeated (1111) or a straight run up or down (1234, 9876). */
export function isWeakPin(pin) {
  if (!/^\d{4}$/.test(pin)) return true;
  if (/^(\d)\1{3}$/.test(pin)) return true;
  const d = pin.split('').map(Number);
  const up = d.every((n, i) => i === 0 || n === d[i - 1] + 1);
  const down = d.every((n, i) => i === 0 || n === d[i - 1] - 1);
  return up || down;
}

export function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'product';
}

/** Escape % and _ (and the escape character itself) for LIKE patterns. */
export const escapeLike = (term) => String(term).replace(/[\\%_]/g, (c) => '\\' + c);

export const clampInt = (value, min, max, fallback) => {
  const n = Number.parseInt(value, 10);
  if (Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, n));
};

export const toNumber = (value) => (value === null || value === undefined || value === '' ? null : Number(value));

export const trimOrNull = (value, max) => {
  if (value === undefined || value === null) return null;
  const s = String(value).trim();
  if (!s) return null;
  return max ? s.slice(0, max) : s;
};

/** Parse "42" or "42-toyota-corolla-radiator-automatic" into 42. */
export function parseId(value) {
  const n = Number.parseInt(String(value || ''), 10);
  if (!Number.isInteger(n) || n <= 0) throw httpError(404, 'Not found');
  return n;
}

export const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const formatCedis = (amount) =>
  '₵ ' + Number(amount || 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function siteUrl(req) {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/+$/, '');
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  return `${proto}://${req.headers['x-forwarded-host'] || req.headers.host}`;
}

export function clientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  return (fwd ? String(fwd).split(',')[0] : req.socket?.remoteAddress || 'unknown').trim();
}

/**
 * Simple in-memory rate limiter (per server instance).
 * On Vercel each warm instance keeps its own counts; the PIN lockout and the
 * review limit are stored in the database, so they hold across instances.
 */
export function rateLimit({ windowMs, max, message, key = clientIp }) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const k = key(req);
    const entry = hits.get(k);
    if (!entry || entry.reset < now) {
      hits.set(k, { count: 1, reset: now + windowMs });
    } else if (++entry.count > max) {
      res.setHeader('Retry-After', Math.ceil((entry.reset - now) / 1000));
      return res.status(429).json({ error: message || 'Too many attempts. Please wait a few minutes and try again.' });
    }
    if (hits.size > 5000) for (const [kk, v] of hits) if (v.reset < now) hits.delete(kk);
    next();
  };
}

// ---- Image storage -------------------------------------------------------
// All image storage code lives here so it can move to a storage service later.

const IMAGE_RE = /^data:image\/(jpeg|jpg|png|webp|gif);base64,([A-Za-z0-9+/=]+)$/;
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const MAX_IMAGES = 5;

export function validateImageDataUrl(value) {
  const m = IMAGE_RE.exec(String(value || ''));
  if (!m) throw httpError(400, 'Images must be JPEG, PNG, WebP or GIF photos.');
  const bytes = Math.floor((m[2].length * 3) / 4);
  if (bytes > MAX_IMAGE_BYTES) throw httpError(400, 'Each photo must be 2 MB or smaller after compression.');
  return value;
}

export function decodeDataUrl(value) {
  const m = /^data:([^;,]+);base64,(.*)$/s.exec(String(value || ''));
  if (!m) return null;
  return { mime: m[1] === 'image/jpg' ? 'image/jpeg' : m[1], buffer: Buffer.from(m[2], 'base64') };
}

// Image URLs carry ?v=<updated_at>, so a given URL never changes: browsers AND the CDN keep it for a year.
// s-maxage is what lets Vercel's edge serve repeat requests without running the function or touching the database.
export const IMMUTABLE = 'public, max-age=31536000, s-maxage=31536000, immutable';

/**
 * Widths the site asks for: 160 thumbnails, 400 cards, 800 gallery, 1200 big screens and the lightbox.
 * Browsers are only ever sent these resized WebP versions; the stored original is just the source.
 */
export const IMAGE_WIDTHS = [160, 400, 800, 1200];

// Resized versions are kept in three layers, fastest first:
//   1. Vercel's CDN and the browser (IMMUTABLE headers): most requests never reach the server.
//   2. memory on a warm server instance.
//   3. the image_variants table: one small row, so a CDN miss or a cold server skips both reading the whole
//      photo array and resizing. Rows are written when the owner saves a product (warmProductImages), and
//      otherwise on first request.
// Variant keys carry the photo version (?v=), so a changed photo simply gets new keys.
const memory = new Map();
const MEMORY_MAX = 300;

function remember(key, img) {
  if (memory.size >= MEMORY_MAX) memory.delete(memory.keys().next().value);
  memory.set(key, img);
}

/** original = { buffer, mime }. Returns the resized WebP, or the original when that is already smaller. */
async function resizeImage(original, width) {
  const { default: sharp } = await import('sharp');
  const out = await sharp(original.buffer).rotate().resize({ width, height: width, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 74, effort: 4 }).toBuffer();
  if (out.length >= original.buffer.length && /jpeg|webp/.test(original.mime)) return original;
  return { buffer: out, mime: 'image/webp' };
}

async function readVariant(key) {
  const [row] = await query(`SELECT mime, data FROM image_variants WHERE key = $1`, [key]);
  return row ? { mime: row.mime, buffer: Buffer.from(row.data, 'base64') } : null;
}

/** Stores variants: [[key, { mime, buffer }], ...]. Never throws (a missing table must not break images). */
async function saveVariants(list) {
  if (!list.length) return;
  const params = [];
  const values = list.map(([key, img]) => {
    params.push(key, img.mime, img.buffer.toString('base64'));
    return `($${params.length - 2}, $${params.length - 1}, $${params.length})`;
  });
  await query(`INSERT INTO image_variants (key, mime, data) VALUES ${values.join(', ')} ON CONFLICT (key) DO NOTHING`, params)
    .catch((err) => console.warn('[images] could not store resized photos:', err.message));
}

function sendBuffer(res, { buffer, mime }) {
  res.setHeader('Content-Type', mime);
  res.setHeader('Cache-Control', IMMUTABLE);
  res.setHeader('Content-Length', buffer.length);
  return res.end(buffer);
}

/**
 * Serves one stored photo. key names the photo without version (e.g. "p/12/0"); load() returns
 * { data: <data URL>, v: <current version> }. With ?w= one of IMAGE_WIDTHS the resized WebP is sent.
 */
export async function serveImage(req, res, { key, load }) {
  const width = IMAGE_WIDTHS.includes(Number(req.query.w)) ? Number(req.query.w) : null;
  const v = String(req.query.v || '');
  const variantKey = width ? `${key}/${v}/${width}` : null;

  if (variantKey && v) {
    const hit = memory.get(variantKey) || await readVariant(variantKey).catch(() => null);
    if (hit) {
      remember(variantKey, hit);
      return sendBuffer(res, hit);
    }
  }

  const src = await load();
  const decoded = decodeDataUrl(src?.data);
  if (!decoded) return res.status(404).json({ error: 'Image not found' });
  if (!width || /svg/.test(decoded.mime)) return sendBuffer(res, decoded);

  let out;
  try {
    out = await resizeImage(decoded, width);
  } catch {
    return sendBuffer(res, decoded); // sharp unavailable or unreadable photo: send the original
  }
  // Only keep it when the URL's version is the current one, so an old link can never pin a stale photo.
  if (v && String(src.v) === v) {
    remember(variantKey, out);
    await saveVariants([[variantKey, out]]);
  }
  return sendBuffer(res, out);
}

/**
 * Makes every resized version of a product's photos ahead of time (called after the owner saves),
 * and drops versions of photos that are no longer current. Never throws.
 */
export async function warmProductImages(id) {
  try {
    const [row] = await query(`SELECT images, EXTRACT(EPOCH FROM updated_at)::bigint AS v FROM products WHERE id = $1`, [id]);
    await query(`DELETE FROM image_variants WHERE key LIKE $1 AND split_part(key, '/', 4) <> $2`, [`p/${id}/%`, String(row?.v ?? '')]);
    if (!row) return;
    const jobs = [];
    (row.images || []).forEach((dataUrl, idx) => {
      const decoded = decodeDataUrl(dataUrl);
      if (!decoded || /svg/.test(decoded.mime)) return;
      for (const width of IMAGE_WIDTHS) {
        const key = `p/${id}/${idx}/${row.v}/${width}`;
        jobs.push(resizeImage(decoded, width).then((img) => [key, img], () => null));
      }
    });
    const list = (await Promise.all(jobs)).filter(Boolean);
    for (const [key, img] of list) remember(key, img);
    await saveVariants(list);
  } catch (err) {
    console.warn('[images] could not prepare resized photos:', err.message);
  }
}

/** Forgets stored versions of a product's photos (product deleted) or of the shop logo/cover (prefix "s/"). */
export async function dropImageVariants(prefix) {
  await query(`DELETE FROM image_variants WHERE key LIKE $1`, [`${prefix}%`]).catch(() => {});
}

/**
 * Public, read-only API data. Browsers always re-check (ETag → 304), so the owner's edits are never stuck in a phone's cache.
 * Vercel's CDN holds a shared copy for a few seconds and refreshes it in the background, so a rush of customers costs
 * one database query every few seconds instead of one per visitor. Signed-in requests (Authorization header) are
 * never served from or stored in the CDN cache.
 */
export function publicCache(req, res, { fresh = 10, stale = 60 } = {}) {
  res.setHeader('Cache-Control', 'no-cache');
  if (!req.headers.authorization) {
    res.setHeader('Vercel-CDN-Cache-Control', `max-age=${fresh}, stale-while-revalidate=${stale}`);
  }
}

/** SQL expression turning products.images into public URLs (no raw data). Alias must be p. */
// Both use the image_count column, so the photo data itself is never read here.
export const IMAGE_URLS_SQL = `ARRAY(SELECT '/api/products/' || p.id || '/images/' || i || '?v=' || EXTRACT(EPOCH FROM p.updated_at)::bigint
  FROM generate_series(0, COALESCE(p.image_count, 0) - 1) AS i ORDER BY i)`;
export const COVER_URL_SQL = `CASE WHEN p.image_count > 0 THEN '/api/products/' || p.id || '/images/0?v=' || EXTRACT(EPOCH FROM p.updated_at)::bigint END`;

export function shopImageUrl(kind, value, updatedAt) {
  if (!value) return null;
  if (!String(value).startsWith('data:')) return value;
  const v = Math.floor(new Date(updatedAt || Date.now()).getTime() / 1000);
  return `/api/shop/images/${kind}?v=${v}`;
}

/** Product row → JSON-safe object with numbers as numbers. */
export function mapProduct(row) {
  if (!row) return row;
  const out = { ...row };
  for (const k of ['price', 'avg_rating']) if (k in out) out[k] = Number(out[k]);
  for (const k of ['views', 'review_count', 'share_count', 'image_count']) if (k in out) out[k] = Number(out[k] || 0);
  return out;
}

/** Recalculate a product's rating from Published reviews. productExpr is SQL that yields the product id. */
export const recalcRatingSql = (productExpr) => `UPDATE products SET
  avg_rating = COALESCE((SELECT ROUND(AVG(rating)::numeric, 1) FROM product_reviews WHERE product_id = ${productExpr} AND status = 'Published'), 0),
  review_count = (SELECT COUNT(*) FROM product_reviews WHERE product_id = ${productExpr} AND status = 'Published')
  WHERE id = ${productExpr}
  RETURNING id, avg_rating, review_count`;

export const GHANA_BOUNDS = { minLat: 4.5, maxLat: 11.2, minLng: -3.3, maxLng: 1.2 };
export const inGhana = (lat, lng) =>
  Number.isFinite(lat) && Number.isFinite(lng) &&
  lat >= GHANA_BOUNDS.minLat && lat <= GHANA_BOUNDS.maxLat &&
  lng >= GHANA_BOUNDS.minLng && lng <= GHANA_BOUNDS.maxLng;
