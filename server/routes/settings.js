import { Router } from 'express';
import { query, transaction } from '../db.js';
import { requireOwner } from '../middleware/auth.js';
import { asyncHandler, httpError, publicCache } from '../utils.js';

const router = Router();

export const PUBLIC_KEYS = [
  'announcement', 'part_categories', 'accessory_categories', 'vehicle_taxonomy', 'faq', 'why_us', 'reviews_need_approval',
];

const isStringArray = (v) => Array.isArray(v) && v.every((s) => typeof s === 'string' && s.trim().length > 0 && s.length <= 100);

const validators = {
  announcement: (v) => v && typeof v === 'object' && typeof v.enabled === 'boolean' && typeof (v.text ?? '') === 'string' && (v.text ?? '').length <= 200,
  part_categories: isStringArray,
  accessory_categories: isStringArray,
  vehicle_taxonomy: (v) => v && typeof v === 'object' && !Array.isArray(v) &&
    Object.entries(v).every(([make, d]) => make.length <= 60 && d && isStringArray(d.models) && Array.isArray(d.years) && d.years.every(Number.isInteger)),
  faq: (v) => Array.isArray(v) && v.length <= 40 && v.every((f) => f && typeof f.q === 'string' && typeof f.a === 'string' && f.q.length <= 200 && f.a.length <= 2000),
  why_us: (v) => Array.isArray(v) && v.length <= 8 && v.every((f) => f && typeof f.title === 'string' && typeof f.text === 'string' && f.title.length <= 80 && f.text.length <= 300),
  reviews_need_approval: (v) => typeof v === 'boolean',
};

export async function getSetting(key, fallback = null) {
  const [row] = await query(`SELECT value FROM site_settings WHERE key = $1`, [key]);
  return row ? row.value : fallback;
}

router.get('/', asyncHandler(async (req, res) => {
  const rows = await query(`SELECT key, value FROM site_settings WHERE key = ANY($1)`, [PUBLIC_KEYS]);
  const out = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  publicCache(req, res);
  res.json(out);
}));

router.put('/', requireOwner, asyncHandler(async (req, res) => {
  const body = req.body || {};
  const entries = Object.entries(body).filter(([k]) => PUBLIC_KEYS.includes(k));
  if (!entries.length) throw httpError(400, 'Nothing to save.');
  for (const [key, value] of entries) {
    if (!validators[key](value)) throw httpError(400, `The "${key.replace(/_/g, ' ')}" setting is not valid.`);
  }
  await transaction(entries.map(([key, value]) => [
    `INSERT INTO site_settings (key, value, updated_at) VALUES ($1, $2::jsonb, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [key, JSON.stringify(value)],
  ]));
  const rows = await query(`SELECT key, value FROM site_settings WHERE key = ANY($1)`, [PUBLIC_KEYS]);
  res.json(Object.fromEntries(rows.map((r) => [r.key, r.value])));
}));

export default router;
