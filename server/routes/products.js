import { Router } from 'express';
import { query, transaction, paramBuilder } from '../db.js';
import { optionalAuth, requireOwner } from '../middleware/auth.js';
import {
  asyncHandler, httpError, parseId, slugify, escapeLike, clampInt, toNumber, trimOrNull, rateLimit,
  validateImageDataUrl, serveImage, warmProductImages, dropImageVariants, publicCache, IMMUTABLE, decodeDataUrl, mapProduct, IMAGE_URLS_SQL, COVER_URL_SQL, MAX_IMAGES,
} from '../utils.js';

const router = Router();

const SORTS = {
  popular: 'p.views DESC, p.id DESC',
  newest: 'p.created_at DESC, p.id DESC',
  price_low: 'p.price ASC, p.id DESC',
  price_high: 'p.price DESC, p.id DESC',
  top_rated: 'p.avg_rating DESC, p.review_count DESC, p.id DESC',
};

export const LIST_FIELDS = `p.id, p.slug, p.main_type, p.name, p.brand, p.category, p.part_number, p.condition, p.price, p.stock,
  p.status, p.featured, p.compatibility_text, p.views, p.avg_rating, p.review_count, p.share_count, p.created_at, p.updated_at,
  ${COVER_URL_SQL} AS cover, p.image_count,
  (SELECT string_agg(DISTINCT c.make || ' ' || c.model, ', ') FROM product_compatibility c WHERE c.product_id = p.id) AS fits`;

/** Build the WHERE clause for the catalogue from the query string. */
export function buildFilters(q, { add }, { includeHidden = false } = {}) {
  const where = includeHidden ? [] : [`p.status = 'Live'`];

  const search = trimOrNull(q.search, 100);
  if (search) {
    const term = add(`%${escapeLike(search.toLowerCase())}%`);
    where.push(`(LOWER(p.name) LIKE ${term} OR LOWER(COALESCE(p.brand, '')) LIKE ${term} OR LOWER(COALESCE(p.category, '')) LIKE ${term}
      OR LOWER(COALESCE(p.part_number, '')) LIKE ${term} OR LOWER(COALESCE(p.description, '')) LIKE ${term}
      OR EXISTS (SELECT 1 FROM product_compatibility sc WHERE sc.product_id = p.id AND LOWER(sc.make || ' ' || sc.model) LIKE ${term}))`);
  }
  if (q.type === 'parts' || q.type === 'accessories') where.push(`p.main_type = ${add(q.type)}`);

  const list = (v) => (Array.isArray(v) ? v : String(v || '').split(',')).map((s) => String(s).trim()).filter(Boolean).slice(0, 30);
  const categories = list(q.category);
  if (categories.length) where.push(`p.category = ANY(${add(categories)})`);
  const brands = list(q.brand);
  if (brands.length) where.push(`p.brand = ANY(${add(brands)})`);
  const carBrands = list(q.makes);
  if (carBrands.length) {
    where.push(`(EXISTS (SELECT 1 FROM product_compatibility mc WHERE mc.product_id = p.id AND mc.make = ANY(${add(carBrands)}))
      OR p.compatibility_text = 'Universal Fit')`);
  }
  const conditions = list(q.condition).filter((c) => ['New', 'Used', 'Refurbished'].includes(c));
  if (conditions.length) where.push(`p.condition = ANY(${add(conditions)})`);

  const make = trimOrNull(q.make, 100);
  if (make) {
    const fit = [`c.make = ${add(make)}`];
    const model = trimOrNull(q.model, 100);
    if (model) fit.push(`c.model = ${add(model)}`);
    const year = clampInt(q.year, 1950, 2100, null);
    if (year) {
      const y = add(year);
      fit.push(`(c.years IS NULL OR c.years = '' OR (c.years ~ '^\\d{4}(-\\d{4})?$'
        AND split_part(c.years, '-', 1)::int <= ${y}
        AND COALESCE(NULLIF(split_part(c.years, '-', 2), ''), split_part(c.years, '-', 1))::int >= ${y}))`);
    }
    where.push(`(EXISTS (SELECT 1 FROM product_compatibility c WHERE c.product_id = p.id AND ${fit.join(' AND ')})
      OR p.compatibility_text = 'Universal Fit')`);
  }

  let min = toNumber(q.min);
  let max = toNumber(q.max);
  if (Number.isFinite(min) && Number.isFinite(max) && min > max) [min, max] = [max, min];
  if (Number.isFinite(min) && min > 0) where.push(`p.price >= ${add(min)}`);
  if (Number.isFinite(max) && max > 0) where.push(`p.price <= ${add(max)}`);

  if (q.in_stock === '1' || q.in_stock === 'true') where.push(`p.stock = 'In Stock'`);
  const minRating = toNumber(q.min_rating);
  if (Number.isFinite(minRating) && minRating > 0) where.push(`p.avg_rating >= ${add(Math.min(5, minRating))}`);
  if (q.featured === '1' || q.featured === 'true') where.push(`p.featured = TRUE`);

  return where.length ? `WHERE ${where.join(' AND ')}` : '';
}

// ---- Public -----------------------------------------------------------------

router.get('/', asyncHandler(async (req, res) => {
  const q = req.query;
  const pb = paramBuilder();
  const sort = SORTS[q.sort] ? q.sort : 'popular';
  let whereSql = buildFilters(q, pb);
  // "Top rated" only lists products customers have actually rated.
  if (sort === 'top_rated') whereSql += `${whereSql ? ' AND' : 'WHERE'} p.review_count > 0`;
  const limit = clampInt(q.limit, 1, 48, 12);
  const page = clampInt(q.page, 1, 1000, 1);
  const offset = (page - 1) * limit;

  const countParams = [...pb.params];
  const limitP = pb.add(limit);
  const offsetP = pb.add(offset);

  const typed = q.type === 'parts' || q.type === 'accessories';
  const [rows, [{ total }], makeRows] = await Promise.all([
    query(`SELECT ${LIST_FIELDS} FROM products p ${whereSql} ORDER BY ${SORTS[sort]} LIMIT ${limitP} OFFSET ${offsetP}`, pb.params),
    query(`SELECT COUNT(*)::int AS total FROM products p ${whereSql}`, countParams),
    q.facets === '1'
      ? query(`SELECT c.make, COUNT(DISTINCT c.product_id)::int AS n
               FROM product_compatibility c JOIN products p ON p.id = c.product_id
               WHERE p.status = 'Live' ${typed ? 'AND p.main_type = $1' : ''}
               GROUP BY c.make`, typed ? [q.type] : [])
      : Promise.resolve(null),
  ]);

  publicCache(req, res);
  res.json({
    products: rows.map(mapProduct),
    total, page, limit, pages: Math.max(1, Math.ceil(total / limit)), sort,
    ...(makeRows ? { facets: { makes: Object.fromEntries(makeRows.map((r) => [r.make, r.n])) } } : {}),
  });
}));

router.get('/:id', optionalAuth, asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const isOwner = req.user?.role === 'owner';
  const [product] = await query(
    `SELECT p.id, p.slug, p.main_type, p.name, p.brand, p.category, p.part_number, p.condition, p.price, p.stock, p.status,
       p.featured, p.description, p.compatibility_text, p.views, p.avg_rating, p.review_count, p.share_count,
       p.created_at, p.updated_at, ${IMAGE_URLS_SQL} AS images
     FROM products p WHERE p.id = $1 ${isOwner ? '' : `AND p.status = 'Live'`}`,
    [id],
  );
  if (!product) throw httpError(404, 'This product is no longer available.');

  // Views are counted by POST /:id/view (sent by the page), so this read can be served from the CDN cache.
  const [compatibility, distRows] = await Promise.all([
    query(`SELECT make, model, years FROM product_compatibility WHERE product_id = $1 ORDER BY make, model, years`, [id]),
    query(`SELECT rating, COUNT(*)::int AS n FROM product_reviews WHERE product_id = $1 AND status = 'Published' GROUP BY rating`, [id]),
  ]);
  const distribution = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  for (const r of distRows) distribution[r.rating] = r.n;

  if (req.headers.authorization) res.setHeader('Cache-Control', 'private, no-store'); // the owner may be previewing a hidden item
  else publicCache(req, res);
  res.json({ ...mapProduct(product), compatibility, rating: { average: Number(product.avg_rating), count: Number(product.review_count), distribution } });
}));

router.get('/:id/images/:idx', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const idx = clampInt(req.params.idx, 0, MAX_IMAGES - 1, -1);
  if (idx < 0) throw httpError(404, 'Image not found');
  await serveImage(req, res, {
    key: `p/${id}/${idx}`,
    load: async () => (await query(
      `SELECT images[$2] AS data, EXTRACT(EPOCH FROM updated_at)::bigint AS v FROM products WHERE id = $1`, [id, idx + 1],
    ))[0],
  });
}));

// Social preview image: the cover photo on a 1200 × 630 white canvas, JPEG.
router.get('/:id/og-image.jpg', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const [row] = await query(`SELECT images[1] AS data FROM products WHERE id = $1`, [id]);
  const decoded = decodeDataUrl(row?.data);
  if (!decoded) throw httpError(404, 'Image not found');
  try {
    const { default: sharp } = await import('sharp');
    const inner = await sharp(decoded.buffer).resize(1120, 590, { fit: 'contain', background: '#ffffff' }).flatten({ background: '#ffffff' }).toBuffer();
    const out = await sharp({ create: { width: 1200, height: 630, channels: 3, background: '#ffffff' } })
      .composite([{ input: inner, gravity: 'center' }])
      .jpeg({ quality: 78, mozjpeg: true })
      .toBuffer();
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', IMMUTABLE);
    res.end(out);
  } catch {
    res.setHeader('Content-Type', decoded.mime); // fall back to the original cover
    res.setHeader('Cache-Control', IMMUTABLE);
    res.end(decoded.buffer);
  }
}));

router.get('/:id/related', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const rows = await query(
    `WITH me AS (SELECT id, category, main_type FROM products WHERE id = $1),
          my_fit AS (SELECT make, model FROM product_compatibility WHERE product_id = $1)
     SELECT ${LIST_FIELDS},
       ((p.category = (SELECT category FROM me))::int * 2
        + EXISTS (SELECT 1 FROM product_compatibility c JOIN my_fit f ON f.make = c.make AND f.model = c.model WHERE c.product_id = p.id)::int) AS score
     FROM products p
     WHERE p.status = 'Live' AND p.id <> $1
       AND (p.category = (SELECT category FROM me)
            OR EXISTS (SELECT 1 FROM product_compatibility c JOIN my_fit f ON f.make = c.make AND f.model = c.model WHERE c.product_id = p.id)
            OR p.main_type = (SELECT main_type FROM me))
     ORDER BY score DESC, p.views DESC
     LIMIT 8`,
    [id],
  );
  publicCache(req, res, { fresh: 30, stale: 300 });
  res.json({ products: rows.map(mapProduct) });
}));

const leadLimit = rateLimit({ windowMs: 60 * 1000, max: 30 });
const LEAD_TYPES = ['whatsapp', 'maps', 'call', 'share'];
const SHARE_CHANNELS = ['whatsapp', 'facebook', 'x', 'telegram', 'copy', 'native', 'photo'];

export async function recordLead(type, channel, productId) {
  if (!LEAD_TYPES.includes(type)) throw httpError(400, 'Unknown action.');
  const ch = type === 'share' ? (SHARE_CHANNELS.includes(channel) ? channel : 'copy') : null;
  const list = [[`INSERT INTO lead_tracking (type, channel, product_id) VALUES ($1, $2, $3)`, [type, ch, productId]]];
  if (type === 'share' && productId) list.push([`UPDATE products SET share_count = share_count + 1 WHERE id = $1`, [productId]]);
  await transaction(list);
}

// One page view (fire-and-forget from the product page). Not counted for the owner.
const viewLimit = rateLimit({ windowMs: 60 * 1000, max: 60 });
router.post('/:id/view', viewLimit, optionalAuth, asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  if (req.user?.role !== 'owner') {
    await transaction([
      [`UPDATE products SET views = views + 1 WHERE id = $1 AND status = 'Live'`, [id]],
      [`INSERT INTO lead_tracking (type, product_id) SELECT 'view', id FROM products WHERE id = $1 AND status = 'Live'`, [id]],
    ]);
  }
  res.status(204).end();
}));

router.post('/:id/lead', leadLimit, asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const [exists] = await query(`SELECT id FROM products WHERE id = $1`, [id]);
  if (!exists) throw httpError(404, 'Product not found');
  await recordLead(req.body?.type, req.body?.channel, id);
  res.status(204).end();
}));

// ---- Owner ------------------------------------------------------------------

/** The car brand must be one from Site settings → Vehicle brands & models. Returns it in the saved spelling. */
async function checkCarBrand(brand) {
  if (!brand) return brand;
  const [row] = await query(`SELECT value FROM site_settings WHERE key = 'vehicle_taxonomy'`);
  const known = Object.keys(row?.value || {});
  const match = known.find((b) => b.toLowerCase() === brand.toLowerCase());
  if (!match) {
    throw httpError(400, `"${brand}" is not in your car brand list. Pick a brand from the suggestions, or add it first in Site settings → Vehicle brands & models.`);
  }
  return match;
}

/** Validate and normalise a product body. existingImages: stored data URLs for an edit. */
function parseProductBody(b, existingImages = [], productId = null) {
  // The shop sells radiators only; they are stored as main_type 'parts'.
  const main_type = b.main_type === 'accessories' ? 'accessories' : 'parts';
  const name = trimOrNull(b.name, 255);
  if (!name || name.length < 3) throw httpError(400, 'Enter a product name (at least 3 characters).');
  const price = Number(b.price);
  if (!Number.isFinite(price) || price <= 0 || price > 99999999) throw httpError(400, 'Enter a price greater than 0.');
  const condition = ['New', 'Used', 'Refurbished'].includes(b.condition) ? b.condition : 'New';
  const stock = b.stock === 'Out of Stock' ? 'Out of Stock' : 'In Stock';
  const status = b.status === 'Hidden' ? 'Hidden' : 'Live';
  // Fitment: specific cars, universal fit, or none / N/A (no vehicles listed).
  const fitMode = ['specific', 'universal', 'none'].includes(b.fit_mode) ? b.fit_mode : (b.universal_fit ? 'universal' : 'specific');
  const universal = fitMode === 'universal';

  const compatibility = fitMode !== 'specific' ? [] : (Array.isArray(b.compatibility) ? b.compatibility : []).slice(0, 60).map((c) => {
    const make = trimOrNull(c?.make, 100);
    const model = trimOrNull(c?.model, 100);
    const years = trimOrNull(c?.years, 20);
    if (!make || !model) throw httpError(400, 'Each vehicle needs a brand and a model.');
    if (years && !/^\d{4}(-\d{4})?$/.test(years)) throw httpError(400, 'Years must look like 2015 or 2014-2019.');
    return { make, model, years };
  });

  const input = Array.isArray(b.images) ? b.images : [];
  if (input.length > MAX_IMAGES) throw httpError(400, `A product can have at most ${MAX_IMAGES} photos.`);
  const images = input.map((img) => {
    const s = String(img || '');
    if (s.startsWith('data:')) return validateImageDataUrl(s);
    const m = /^\/api\/products\/(\d+)\/images\/(\d+)/.exec(s);
    if (m && Number(m[1]) === productId && existingImages[Number(m[2])]) return existingImages[Number(m[2])];
    throw httpError(400, 'One of the photos could not be read. Please add it again.');
  });

  return {
    main_type, name, price: price.toFixed(2), condition, stock, status, compatibility,
    slug: slugify(name),
    brand: trimOrNull(b.brand, 100),
    category: trimOrNull(b.category, 100),
    part_number: trimOrNull(b.part_number, 100),
    description: trimOrNull(b.description, 5000),
    featured: !!b.featured,
    compatibility_text: universal ? 'Universal Fit' : fitMode === 'none' ? 'N/A' : null,
    images,
  };
}

const compatInsert = (idExpr, list) => list.map((c) => [
  `INSERT INTO product_compatibility (product_id, make, model, years) VALUES (${idExpr}, $1, $2, $3)`,
  [c.make, c.model, c.years],
]);

router.post('/', requireOwner, asyncHandler(async (req, res) => {
  const p = parseProductBody(req.body || {});
  p.brand = await checkCarBrand(p.brand);
  const results = await transaction([
    [`INSERT INTO products (slug, main_type, name, brand, category, part_number, condition, price, stock, status, featured, images, description, compatibility_text)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id`,
     [p.slug, p.main_type, p.name, p.brand, p.category, p.part_number, p.condition, p.price, p.stock, p.status, p.featured, p.images, p.description, p.compatibility_text]],
    ...compatInsert(`currval(pg_get_serial_sequence('products', 'id'))`, p.compatibility),
  ]);
  const id = results[0][0].id;
  await warmProductImages(id); // resized photos ready before the first customer asks
  res.status(201).json({ id, slug: p.slug });
}));

// Bulk actions: { ids, stock } or { ids, status } or { ids, featured }
router.patch('/bulk', requireOwner, asyncHandler(async (req, res) => {
  const { ids, stock, status, featured } = req.body || {};
  const list = (Array.isArray(ids) ? ids : []).map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 500);
  if (!list.length) throw httpError(400, 'Select at least one product.');
  let set;
  let value;
  if (stock !== undefined) {
    if (!['In Stock', 'Out of Stock'].includes(stock)) throw httpError(400, 'Unknown stock value.');
    set = 'stock'; value = stock;
  } else if (status !== undefined) {
    if (!['Live', 'Hidden'].includes(status)) throw httpError(400, 'Unknown status.');
    set = 'status'; value = status;
  } else if (featured !== undefined) {
    set = 'featured'; value = !!featured;
  } else throw httpError(400, 'Nothing to change.');
  // updated_at is left alone: image cache-busting only changes when photos may have changed.
  const rows = await query(`UPDATE products SET ${set} = $2 WHERE id = ANY($1) RETURNING id`, [list, value]);
  res.json({ updated: rows.length });
}));

router.put('/:id', requireOwner, asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const [existing] = await query(`SELECT images FROM products WHERE id = $1`, [id]);
  if (!existing) throw httpError(404, 'Product not found');
  const p = parseProductBody(req.body || {}, existing.images || [], id);
  p.brand = await checkCarBrand(p.brand);
  await transaction([
    [`UPDATE products SET slug = $2, main_type = $3, name = $4, brand = $5, category = $6, part_number = $7, condition = $8,
        price = $9, stock = $10, status = $11, featured = $12, images = $13, description = $14, compatibility_text = $15, updated_at = NOW()
      WHERE id = $1`,
     [id, p.slug, p.main_type, p.name, p.brand, p.category, p.part_number, p.condition, p.price, p.stock, p.status, p.featured, p.images, p.description, p.compatibility_text]],
    [`DELETE FROM product_compatibility WHERE product_id = $1`, [id]],
    ...compatInsert(String(id), p.compatibility),
  ]);
  await warmProductImages(id);
  res.json({ id, slug: p.slug });
}));

router.post('/:id/duplicate', requireOwner, asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const [exists] = await query(`SELECT id FROM products WHERE id = $1`, [id]);
  if (!exists) throw httpError(404, 'Product not found');
  const results = await transaction([
    [`INSERT INTO products (slug, main_type, name, brand, category, part_number, condition, price, stock, status, featured, images, description, compatibility_text)
      SELECT slug, main_type, LEFT(name || ' (copy)', 255), brand, category, part_number, condition, price, stock, 'Hidden', FALSE, images, description, compatibility_text
      FROM products WHERE id = $1 RETURNING id`, [id]],
    [`INSERT INTO product_compatibility (product_id, make, model, years)
      SELECT currval(pg_get_serial_sequence('products', 'id')), make, model, years FROM product_compatibility WHERE product_id = $1`, [id]],
  ]);
  if (!results[0][0]) throw httpError(404, 'Product not found');
  res.status(201).json({ id: results[0][0].id });
}));

router.delete('/:id', requireOwner, asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const rows = await query(`DELETE FROM products WHERE id = $1 RETURNING id`, [id]);
  if (!rows.length) throw httpError(404, 'Product not found');
  await dropImageVariants(`p/${id}/`);
  res.json({ deleted: id });
}));

export default router;
