import { Router } from 'express';
import { query, transaction, paramBuilder } from '../db.js';
import { requireOwner } from '../middleware/auth.js';
import { asyncHandler, httpError, parseId, clampInt, trimOrNull, escapeLike, mapProduct, recalcRatingSql, IMAGE_URLS_SQL } from '../utils.js';
import { LIST_FIELDS } from './products.js';
import { REVIEW_FIELDS } from './reviews.js';

const router = Router();
router.use(requireOwner); // every route below is owner-only, checked on the server

const RANGES = { '7d': 7, '30d': 30, '90d': 90 };

router.get('/analytics', asyncHandler(async (req, res) => {
  const days = RANGES[req.query.range] || 7;
  const since = `NOW() - ($1 || ' days')::interval`;
  const p = [String(days)];

  const [totals, shares, daily, top, [ratings], [reviews]] = await Promise.all([
    query(`SELECT type, COUNT(*)::int AS n FROM lead_tracking WHERE created_at > ${since} GROUP BY type`, p),
    query(`SELECT COALESCE(channel, 'other') AS channel, COUNT(*)::int AS n FROM lead_tracking
           WHERE type = 'share' AND created_at > ${since} GROUP BY channel ORDER BY n DESC`, p),
    query(`SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS day, type, COUNT(*)::int AS n
           FROM lead_tracking WHERE created_at > ${since} AND type IN ('view', 'whatsapp') GROUP BY 1, 2 ORDER BY 1`, p),
    query(`SELECT p.id, p.name, p.slug,
             COUNT(*) FILTER (WHERE l.type = 'view')::int AS views,
             COUNT(*) FILTER (WHERE l.type = 'whatsapp')::int AS whatsapp,
             COUNT(*) FILTER (WHERE l.type = 'share')::int AS shares
           FROM lead_tracking l JOIN products p ON p.id = l.product_id
           WHERE l.created_at > ${since}
           GROUP BY p.id, p.name, p.slug ORDER BY views DESC, whatsapp DESC LIMIT 5`, p),
    query(`SELECT COALESCE(ROUND(AVG(rating)::numeric, 1), 0) AS average, COUNT(*)::int AS count
           FROM product_reviews WHERE status = 'Published'`),
    query(`SELECT COUNT(*)::int AS new_reviews,
             (SELECT COUNT(*)::int FROM product_reviews WHERE status = 'Pending') AS pending,
             (SELECT COUNT(*)::int FROM product_reviews WHERE report_count > 0 AND status = 'Hidden') AS reported
           FROM product_reviews WHERE created_at > ${since}`, p),
  ]);

  const byType = Object.fromEntries(totals.map((r) => [r.type, r.n]));
  res.json({
    range: `${days}d`,
    totals: {
      views: byType.view || 0, whatsapp: byType.whatsapp || 0, maps: byType.maps || 0,
      calls: byType.call || 0, shares: byType.share || 0,
    },
    shares_by_channel: shares,
    daily,
    top_products: top,
    rating: { average: Number(ratings.average), count: ratings.count },
    reviews,
  });
}));

// Inventory list with tabs: live | hidden | out
router.get('/products', asyncHandler(async (req, res) => {
  const { params, add } = paramBuilder();
  const where = [];
  const tab = req.query.tab;
  if (tab === 'live') where.push(`p.status = 'Live'`);
  if (tab === 'hidden') where.push(`p.status = 'Hidden'`);
  if (tab === 'out') where.push(`p.stock = 'Out of Stock'`);
  const search = trimOrNull(req.query.search, 100);
  if (search) {
    const t = add(`%${escapeLike(search.toLowerCase())}%`);
    where.push(`(LOWER(p.name) LIKE ${t} OR LOWER(COALESCE(p.brand, '')) LIKE ${t} OR LOWER(COALESCE(p.part_number, '')) LIKE ${t} OR LOWER(COALESCE(p.category, '')) LIKE ${t})`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [rows, [counts]] = await Promise.all([
    query(`SELECT ${LIST_FIELDS} FROM products p ${whereSql} ORDER BY p.updated_at DESC, p.id DESC LIMIT 500`, params),
    query(`SELECT COUNT(*) FILTER (WHERE status = 'Live')::int AS live, COUNT(*) FILTER (WHERE status = 'Hidden')::int AS hidden,
             COUNT(*) FILTER (WHERE stock = 'Out of Stock')::int AS out, COUNT(*)::int AS all FROM products`),
  ]);
  res.json({ products: rows.map(mapProduct), counts });
}));

router.get('/products/:id', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const [product] = await query(
    `SELECT p.id, p.slug, p.main_type, p.name, p.brand, p.category, p.part_number, p.condition, p.price, p.stock, p.status,
       p.featured, p.description, p.compatibility_text, p.updated_at, ${IMAGE_URLS_SQL} AS images
     FROM products p WHERE p.id = $1`, [id],
  );
  if (!product) throw httpError(404, 'Product not found');
  const compatibility = await query(`SELECT make, model, years FROM product_compatibility WHERE product_id = $1 ORDER BY id`, [id]);
  res.json({ ...mapProduct(product), compatibility });
}));

// Review moderation
router.get('/reviews', asyncHandler(async (req, res) => {
  const { params, add } = paramBuilder();
  const where = [];
  if (['Published', 'Pending', 'Hidden'].includes(req.query.status)) where.push(`r.status = ${add(req.query.status)}`);
  const rating = clampInt(req.query.rating, 1, 5, null);
  if (rating) where.push(`r.rating = ${add(rating)}`);
  if (req.query.reported === '1') where.push(`r.report_count > 0`);
  const page = clampInt(req.query.page, 1, 500, 1);
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const countParams = [...params];
  const rows = await query(
    `SELECT ${REVIEW_FIELDS}, u.email, u.phone, p.name AS product_name, p.slug AS product_slug
     FROM product_reviews r JOIN users u ON u.id = r.user_id JOIN products p ON p.id = r.product_id
     ${whereSql} ORDER BY r.created_at DESC LIMIT ${add(20)} OFFSET ${add((page - 1) * 20)}`,
    params,
  );
  const [{ total }] = await query(`SELECT COUNT(*)::int AS total FROM product_reviews r ${whereSql}`, countParams);
  res.json({ reviews: rows, total, page, pages: Math.max(1, Math.ceil(total / 20)) });
}));

router.patch('/reviews/:id', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const b = req.body || {};
  const sets = [];
  const params = [id];
  const add = (v) => { params.push(v); return `$${params.length}`; };

  if (b.status !== undefined) {
    if (!['Published', 'Pending', 'Hidden'].includes(b.status)) throw httpError(400, 'Unknown review status.');
    sets.push(`status = ${add(b.status)}`);
    if (b.status === 'Published') sets.push(`report_count = 0`); // the owner has checked it
  }
  if (b.verified_buyer !== undefined) sets.push(`verified_buyer = ${add(!!b.verified_buyer)}`);
  if (b.owner_reply !== undefined) {
    const reply = trimOrNull(b.owner_reply, 1000);
    sets.push(`owner_reply = ${add(reply)}`, `owner_replied_at = ${reply ? 'NOW()' : 'NULL'}`);
  }
  if (!sets.length) throw httpError(400, 'Nothing to change.');

  const [[review], [ratingRow]] = await transaction([
    [`UPDATE product_reviews SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $1 RETURNING id, product_id, status, verified_buyer, owner_reply`, params],
    [recalcRatingSql(`(SELECT product_id FROM product_reviews WHERE id = $1)`), [id]],
  ]);
  if (!review) throw httpError(404, 'Review not found.');
  res.json({ review, product: ratingRow ? { avg_rating: Number(ratingRow.avg_rating), review_count: ratingRow.review_count } : null });
}));

export default router;
