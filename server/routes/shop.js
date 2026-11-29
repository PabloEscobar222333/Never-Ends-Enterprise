import { Router } from 'express';
import { query } from '../db.js';
import { requireOwner } from '../middleware/auth.js';
import {
  asyncHandler, httpError, normalizePhone, trimOrNull, isEmail, inGhana, validateImageDataUrl, serveImage, dropImageVariants, shopImageUrl, rateLimit, publicCache,
} from '../utils.js';
import { recordLead } from './products.js';

const router = Router();
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const SOCIALS = ['facebook', 'instagram', 'tiktok', 'x'];

export async function loadShop() {
  const [shop] = await query(`SELECT * FROM shop_profile WHERE id = 1`);
  if (!shop) return null;
  return {
    ...shop,
    latitude: shop.latitude === null ? null : Number(shop.latitude),
    longitude: shop.longitude === null ? null : Number(shop.longitude),
    logo_url: shopImageUrl('logo', shop.logo_url, shop.updated_at),
    cover_url: shopImageUrl('cover', shop.cover_url, shop.updated_at),
  };
}

router.get('/', asyncHandler(async (req, res) => {
  const shop = await loadShop();
  if (!shop) throw httpError(404, 'Shop profile not set up yet. Run npm run seed.');
  publicCache(req, res);
  res.json(shop);
}));

// Shop-level actions without a product (floating WhatsApp, Contact page directions, Call shop).
const leadLimit = rateLimit({ windowMs: 60 * 1000, max: 30 });
router.post('/lead', leadLimit, asyncHandler(async (req, res) => {
  await recordLead(req.body?.type, req.body?.channel, null);
  res.status(204).end();
}));

router.get('/images/:kind', asyncHandler(async (req, res) => {
  const column = { logo: 'logo_url', cover: 'cover_url' }[req.params.kind];
  if (!column) throw httpError(404, 'Image not found');
  await serveImage(req, res, {
    key: `s/${req.params.kind}`,
    // FLOOR matches shopImageUrl, which builds ?v= from whole seconds.
    load: async () => (await query(`SELECT ${column} AS data, FLOOR(EXTRACT(EPOCH FROM updated_at))::bigint AS v FROM shop_profile WHERE id = 1`))[0],
  });
}));

function cleanHours(hours) {
  if (!hours || typeof hours !== 'object') throw httpError(400, 'Opening hours are not valid.');
  const out = {};
  for (const day of DAYS) {
    const h = hours[day];
    if (!h) { out[day] = null; continue; }
    if (!/^\d{2}:\d{2}$/.test(h.open) || !/^\d{2}:\d{2}$/.test(h.close)) throw httpError(400, `Check the opening hours for ${day}.`);
    out[day] = { open: h.open, close: h.close };
  }
  return out;
}

function cleanSocial(links) {
  const out = {};
  for (const key of SOCIALS) {
    const url = trimOrNull(links?.[key], 300);
    if (url && !/^https:\/\//i.test(url)) throw httpError(400, `The ${key} link must start with https://`);
    if (url) out[key] = url;
  }
  return out;
}

/** Image field from the dashboard: data URL (new), existing /api URL (keep), or null (remove). */
function imageColumn(value, column) {
  if (value === undefined) return { sql: column };
  if (value === null || value === '') return { sql: 'NULL' };
  if (String(value).startsWith('data:')) return { value: validateImageDataUrl(value) };
  return { sql: column }; // unchanged URL
}

router.put('/', requireOwner, asyncHandler(async (req, res) => {
  const b = req.body || {};
  const name = trimOrNull(b.name, 255);
  if (!name) throw httpError(400, 'The shop name is required.');
  const email = trimOrNull(b.email, 255);
  if (email && !isEmail(email)) throw httpError(400, 'Enter a valid email address.');
  const phone = b.phone ? normalizePhone(b.phone) : null;
  if (b.phone && !phone) throw httpError(400, 'Enter a valid phone number.');
  const whatsapp = b.whatsapp_phone ? normalizePhone(b.whatsapp_phone) : null;
  if (b.whatsapp_phone && !whatsapp) throw httpError(400, 'Enter a valid WhatsApp number.');

  const params = [
    name, trimOrNull(b.tagline, 160), trimOrNull(b.about, 4000), phone, whatsapp, email, trimOrNull(b.address, 500),
    JSON.stringify(cleanHours(b.opening_hours)), JSON.stringify(cleanSocial(b.social_links)),
  ];
  const sets = [];
  for (const [field, column] of [['logo', 'logo_url'], ['cover', 'cover_url']]) {
    const img = imageColumn(b[field], column);
    if ('value' in img) { params.push(img.value); sets.push(`${column} = $${params.length}`); }
    else sets.push(`${column} = ${img.sql}`);
  }
  await query(
    `UPDATE shop_profile SET name = $1, tagline = $2, about = $3, phone = $4, whatsapp_phone = $5, email = $6, address = $7,
       opening_hours = $8::jsonb, social_links = $9::jsonb, ${sets.join(', ')}, updated_at = NOW()
     WHERE id = 1`,
    params,
  );
  await dropImageVariants('s/'); // the logo/cover version changed with updated_at
  res.json(await loadShop());
}));

router.put('/location', requireOwner, asyncHandler(async (req, res) => {
  const b = req.body || {};
  const lat = Number(b.latitude);
  const lng = Number(b.longitude);
  if (!inGhana(lat, lng)) throw httpError(400, 'That pin is outside Ghana. Move the pin to the shop in Abossey Okai and try again.');
  const source = ['gps', 'search', 'manual_pin', 'preset'].includes(b.source) ? b.source : 'manual_pin';
  const accuracy = b.accuracy_meters === undefined || b.accuracy_meters === null ? null : Math.round(Number(b.accuracy_meters)) || null;
  const locationData = {
    source,
    accuracy_meters: accuracy,
    formatted_address: trimOrNull(b.formatted_address, 300),
    stall_number: trimOrNull(b.stall_number, 60),
    landmarks: trimOrNull(b.landmarks, 300),
    captured_at: new Date().toISOString(),
  };
  await query(
    `UPDATE shop_profile SET latitude = $1, longitude = $2, location_data = $3::jsonb, updated_at = NOW() WHERE id = 1`,
    [lat.toFixed(6), lng.toFixed(6), JSON.stringify(locationData)],
  );
  res.json(await loadShop());
}));

export default router;
