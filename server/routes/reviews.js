import { Router } from 'express';
import { query, transaction } from '../db.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { asyncHandler, publicCache, httpError, parseId, clampInt, trimOrNull, rateLimit, clientIp, recalcRatingSql } from '../utils.js';
import { getSetting } from './settings.js';

const router = Router();

const REVIEWS_PER_HOUR = 5;
const REPORTS_TO_HIDE = 3;
const PAGE_SIZE = 10;
const REVIEW_SORTS = {
  newest: 'r.created_at DESC',
  highest: 'r.rating DESC, r.created_at DESC',
  lowest: 'r.rating ASC, r.created_at DESC',
};

export const REVIEW_FIELDS = `r.id, r.product_id, r.rating, r.title, r.body, r.status, r.verified_buyer, r.owner_reply, r.owner_replied_at,
  r.report_count, r.created_at, r.updated_at,
  COALESCE(NULLIF(u.display_name, ''), NULLIF(split_part(u.full_name, ' ', 1), ''), 'Customer') AS display_name`;

/** Validate rating (whole number 1–5), title (120) and body (1,000). */
function parseReview(b) {
  const rating = Number(b?.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw httpError(400, 'Choose a star rating from 1 to 5.');
  const title = trimOrNull(b?.title);
  const body = trimOrNull(b?.body);
  if (title && title.length > 120) throw httpError(400, 'The title can be at most 120 characters.');
  if (body && body.length > 1000) throw httpError(400, 'The review can be at most 1,000 characters.');
  return { rating, title, body };
}

const mapRating = (row) => row && ({ avg_rating: Number(row.avg_rating), review_count: Number(row.review_count) });

router.get('/products/:id/reviews', optionalAuth, asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const sort = REVIEW_SORTS[req.query.sort] ? req.query.sort : 'newest';
  const page = clampInt(req.query.page, 1, 500, 1);
  const [rows, [{ total }], mine, distRows, [product]] = await Promise.all([
    query(
      `SELECT ${REVIEW_FIELDS} FROM product_reviews r JOIN users u ON u.id = r.user_id
       WHERE r.product_id = $1 AND r.status = 'Published' ORDER BY ${REVIEW_SORTS[sort]} LIMIT $2 OFFSET $3`,
      [id, PAGE_SIZE, (page - 1) * PAGE_SIZE],
    ),
    query(`SELECT COUNT(*)::int AS total FROM product_reviews WHERE product_id = $1 AND status = 'Published'`, [id]),
    req.user
      ? query(`SELECT ${REVIEW_FIELDS} FROM product_reviews r JOIN users u ON u.id = r.user_id WHERE r.product_id = $1 AND r.user_id = $2`, [id, req.user.id])
      : Promise.resolve([]),
    query(`SELECT rating, COUNT(*)::int AS n FROM product_reviews WHERE product_id = $1 AND status = 'Published' GROUP BY rating`, [id]),
    query(`SELECT avg_rating, review_count FROM products WHERE id = $1`, [id]),
  ]);
  const distribution = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  for (const r of distRows) distribution[r.rating] = r.n;
  if (req.user) res.setHeader('Cache-Control', 'private, no-store'); // includes this customer's own review
  else publicCache(req, res);
  res.json({
    reviews: rows, total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)), sort, mine: mine[0] || null,
    summary: { average: Number(product?.avg_rating || 0), count: Number(product?.review_count || 0), distribution },
  });
}));

/** Recent published reviews across the shop (home page). */
router.get('/reviews/recent', asyncHandler(async (req, res) => {
  const rows = await query(
    `SELECT ${REVIEW_FIELDS}, p.name AS product_name, p.slug AS product_slug
     FROM product_reviews r JOIN users u ON u.id = r.user_id JOIN products p ON p.id = r.product_id
     WHERE r.status = 'Published' AND p.status = 'Live' AND r.rating >= 4
     ORDER BY r.created_at DESC LIMIT 6`,
  );
  const [summary] = await query(
    `SELECT COALESCE(ROUND(AVG(r.rating)::numeric, 1), 0) AS average, COUNT(*)::int AS count
     FROM product_reviews r JOIN products p ON p.id = r.product_id WHERE r.status = 'Published' AND p.status = 'Live'`,
  );
  publicCache(req, res, { fresh: 30, stale: 300 });
  res.json({ reviews: rows, summary: { average: Number(summary.average), count: summary.count } });
}));

const reviewBurst = rateLimit({ windowMs: 60 * 1000, max: 10, key: (req) => `rv:${clientIp(req)}` });

router.post('/products/:id/reviews', requireAuth(), reviewBurst, asyncHandler(async (req, res) => {
  const productId = parseId(req.params.id);
  const { rating, title, body } = parseReview(req.body);

  const [product] = await query(`SELECT id FROM products WHERE id = $1 AND status = 'Live'`, [productId]);
  if (!product) throw httpError(404, 'This product is no longer available.');

  const [{ recent }] = await query(
    `SELECT COUNT(*)::int AS recent FROM product_reviews WHERE user_id = $1 AND created_at > NOW() - INTERVAL '1 hour'`,
    [req.user.id],
  );
  if (recent >= REVIEWS_PER_HOUR) throw httpError(429, 'You have posted several reviews in the last hour. Please try again later.');

  const [existing] = await query(`SELECT id FROM product_reviews WHERE product_id = $1 AND user_id = $2`, [productId, req.user.id]);
  if (existing) throw httpError(409, 'You have already reviewed this product. You can edit your review instead.');

  const needsApproval = (await getSetting('reviews_need_approval', false)) === true;
  const status = needsApproval ? 'Pending' : 'Published';
  try {
    const [[review], [ratingRow]] = await transaction([
      [`INSERT INTO product_reviews (product_id, user_id, rating, title, body, status) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, status`,
       [productId, req.user.id, rating, title, body, status]],
      [recalcRatingSql('$1'), [productId]],
    ]);
    res.status(201).json({ id: review.id, status: review.status, product: mapRating(ratingRow) });
  } catch (err) {
    if (err.code === '23505' || /duplicate key/i.test(err.message)) {
      throw httpError(409, 'You have already reviewed this product. You can edit your review instead.');
    }
    throw err;
  }
}));

async function ownReview(reviewId, userId) {
  const [review] = await query(`SELECT * FROM product_reviews WHERE id = $1`, [reviewId]);
  if (!review) throw httpError(404, 'Review not found.');
  if (review.user_id !== userId) throw httpError(403, 'You can only change your own review.');
  return review;
}

router.put('/reviews/:id', requireAuth(), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const review = await ownReview(id, req.user.id);
  const { rating, title, body } = parseReview(req.body);
  const needsApproval = (await getSetting('reviews_need_approval', false)) === true;
  const status = review.status === 'Hidden' ? 'Hidden' : needsApproval ? 'Pending' : 'Published';
  const [[updated], [ratingRow]] = await transaction([
    [`UPDATE product_reviews SET rating = $2, title = $3, body = $4, status = $5, updated_at = NOW() WHERE id = $1 RETURNING id, status`,
     [id, rating, title, body, status]],
    [recalcRatingSql('$1'), [review.product_id]],
  ]);
  res.json({ id: updated.id, status: updated.status, product: mapRating(ratingRow) });
}));

router.delete('/reviews/:id', requireAuth(), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const review = await ownReview(id, req.user.id);
  const [, [ratingRow]] = await transaction([
    [`DELETE FROM product_reviews WHERE id = $1`, [id]],
    [recalcRatingSql('$1'), [review.product_id]],
  ]);
  res.json({ deleted: id, product: mapRating(ratingRow) });
}));

router.get('/me/reviews', requireAuth(), asyncHandler(async (req, res) => {
  const rows = await query(
    `SELECT ${REVIEW_FIELDS}, p.name AS product_name, p.slug AS product_slug
     FROM product_reviews r JOIN users u ON u.id = r.user_id JOIN products p ON p.id = r.product_id
     WHERE r.user_id = $1 ORDER BY r.created_at DESC`,
    [req.user.id],
  );
  res.json({ reviews: rows });
}));

// Anyone can report. One report per review per IP (per server instance).
const reported = new Set();
const reportLimit = rateLimit({ windowMs: 60 * 60 * 1000, max: 20, key: (req) => `rp:${clientIp(req)}` });

router.post('/reviews/:id/report', reportLimit, asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const key = `${clientIp(req)}:${id}`;
  if (reported.has(key)) return res.json({ ok: true, message: 'Thanks, you already reported this review.' });
  reported.add(key);
  if (reported.size > 20000) reported.clear();

  const [[row]] = await transaction([
    [`UPDATE product_reviews SET report_count = report_count + 1,
        status = CASE WHEN report_count + 1 >= ${REPORTS_TO_HIDE} AND status = 'Published' THEN 'Hidden' ELSE status END
      WHERE id = $1 RETURNING id, product_id, status`, [id]],
    [recalcRatingSql(`(SELECT product_id FROM product_reviews WHERE id = $1)`), [id]],
  ]);
  if (!row) throw httpError(404, 'Review not found.');
  res.json({ ok: true, message: 'Thanks. The shop will check this review.' });
}));

export default router;
