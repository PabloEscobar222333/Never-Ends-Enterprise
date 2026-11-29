// Server-rendered head tags for product links (WhatsApp/Facebook previews do not run JavaScript),
// plus sitemap.xml and robots.txt.
import { Router } from 'express';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { query } from '../db.js';
import { asyncHandler, escapeHtml, formatCedis, siteUrl } from '../utils.js';
import { loadShop } from './shop.js';

const router = Router();
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
let cachedHtml = null;
let cachedMtime = 0;

async function indexHtml(req) {
  // On Vercel each deployment is a fresh function, so caching is safe. Locally, re-read after a rebuild.
  if (cachedHtml && process.env.VERCEL) return cachedHtml;
  for (const file of [path.join(root, 'dist', 'index.html'), path.join(process.cwd(), 'dist', 'index.html')]) {
    try {
      const { mtimeMs } = await stat(file);
      if (cachedHtml && mtimeMs === cachedMtime) return cachedHtml;
      cachedHtml = await readFile(file, 'utf8');
      cachedMtime = mtimeMs;
      return cachedHtml;
    } catch { /* try next */ }
  }
  if (cachedHtml) return cachedHtml;
  // Last resort on Vercel: fetch the static index.html from the same deployment.
  const res = await fetch(`${siteUrl(req)}/index.html`);
  if (!res.ok) throw new Error('index.html not found');
  cachedHtml = await res.text();
  return cachedHtml;
}

const SEO_BLOCK = /<!-- seo:start -->[\s\S]*?<!-- seo:end -->/;

router.get('/product/:idslug', asyncHandler(async (req, res, next) => {
  const id = Number.parseInt(req.params.idslug, 10);
  let html;
  try {
    html = await indexHtml(req);
  } catch {
    return next(); // dev without a build: let the SPA fallback handle it
  }
  const base = siteUrl(req);
  const [product] = Number.isInteger(id) && id > 0
    ? await query(
      `SELECT id, slug, name, brand, category, part_number, condition, price, stock, description, compatibility_text,
         avg_rating, review_count, updated_at, image_count, EXTRACT(EPOCH FROM updated_at)::bigint AS v
       FROM products WHERE id = $1 AND status = 'Live'`, [id],
    ).catch(() => [])
    : [];

  if (!product) {
    res.status(404).setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.send(html);
  }

  const shop = await loadShop().catch(() => null);
  const shopName = shop?.name || 'Never Ends Enterprise';
  const url = `${base}/product/${product.id}-${product.slug}`;
  const v = product.v; // same rounding as the API's photo URLs, so the preloaded photo is the one the page shows
  const image = Number(product.image_count) > 0 ? `${base}/api/products/${product.id}/og-image.jpg?v=${v}` : `${base}/icons/og-default.jpg`;
  const price = Number(product.price);
  const title = `${product.name} — ${formatCedis(price)} | ${shopName}`;
  const fits = product.compatibility_text === 'Universal Fit' ? 'Universal fit. ' : '';
  const description = `${product.condition || 'New'} car radiator${product.brand ? ` by ${product.brand}` : ''}${product.category ? ` (${product.category})` : ''}. ${fits}${(product.description || '').slice(0, 120)} Available at ${shopName}, Abossey Okai, Accra.`.replace(/\s+/g, ' ').trim();

  const reviews = await query(
    `SELECT r.rating, r.title, r.body, r.created_at, COALESCE(NULLIF(u.display_name, ''), 'Customer') AS author
     FROM product_reviews r JOIN users u ON u.id = r.user_id
     WHERE r.product_id = $1 AND r.status = 'Published' ORDER BY r.created_at DESC LIMIT 5`, [product.id],
  ).catch(() => []);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    image: [image],
    description: product.description || description,
    sku: product.part_number || String(product.id),
    ...(product.part_number ? { mpn: product.part_number } : {}),
    ...(product.brand ? { brand: { '@type': 'Brand', name: product.brand } } : {}),
    category: product.category || undefined,
    offers: {
      '@type': 'Offer',
      url,
      priceCurrency: 'GHS',
      price: price.toFixed(2),
      itemCondition: `https://schema.org/${product.condition === 'Used' ? 'UsedCondition' : product.condition === 'Refurbished' ? 'RefurbishedCondition' : 'NewCondition'}`,
      availability: product.stock === 'In Stock' ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      seller: { '@type': 'AutoPartsStore', name: shopName },
    },
    ...(Number(product.review_count) > 0 ? {
      aggregateRating: { '@type': 'AggregateRating', ratingValue: Number(product.avg_rating), reviewCount: Number(product.review_count), bestRating: 5, worstRating: 1 },
      review: reviews.map((r) => ({
        '@type': 'Review',
        author: { '@type': 'Person', name: r.author },
        datePublished: new Date(r.created_at).toISOString().slice(0, 10),
        reviewRating: { '@type': 'Rating', ratingValue: r.rating, bestRating: 5, worstRating: 1 },
        ...(r.title ? { name: r.title } : {}),
        ...(r.body ? { reviewBody: r.body } : {}),
      })),
    } : {}),
  };

  const e = escapeHtml;
  const cover = Number(product.image_count) > 0 ? `/api/products/${product.id}/images/0?v=${v}` : null;
  const tags = `<!-- seo:start -->
    ${cover ? `<link rel="preload" as="image" href="${e(`${cover}&w=800`)}" imagesrcset="${e(`${cover}&w=400 400w, ${cover}&w=800 800w, ${cover}&w=1200 1200w`)}" imagesizes="(min-width: 960px) 560px, 100vw" fetchpriority="high" />` : ''}
    <title>${e(title)}</title>
    <meta name="description" content="${e(description.slice(0, 300))}" />
    <link rel="canonical" href="${e(url)}" />
    <meta property="og:site_name" content="${e(shopName)}" />
    <meta property="og:type" content="product" />
    <meta property="og:title" content="${e(`${product.name} — ${formatCedis(price)}`)}" />
    <meta property="og:description" content="${e(description.slice(0, 200))}" />
    <meta property="og:url" content="${e(url)}" />
    <meta property="og:image" content="${e(image)}" />
    <meta property="og:image:type" content="image/jpeg" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${e(product.name)}" />
    <meta property="product:price:amount" content="${price.toFixed(2)}" />
    <meta property="product:price:currency" content="GHS" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${e(`${product.name} — ${formatCedis(price)}`)}" />
    <meta name="twitter:description" content="${e(description.slice(0, 200))}" />
    <meta name="twitter:image" content="${e(image)}" />
    <script type="application/ld+json" id="product-jsonld">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>
    <!-- seo:end -->`;

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=15, stale-while-revalidate=30');
  res.send(html.replace(SEO_BLOCK, tags));
}));

router.get('/sitemap.xml', asyncHandler(async (req, res) => {
  const base = siteUrl(req);
  const products = await query(`SELECT id, slug, updated_at FROM products WHERE status = 'Live' ORDER BY id`);
  const today = new Date().toISOString().slice(0, 10);
  const urls = [
    { loc: `${base}/`, lastmod: today, priority: '1.0' },
    { loc: `${base}/shop`, lastmod: today, priority: '0.9' },
    { loc: `${base}/about`, lastmod: today, priority: '0.5' },
    { loc: `${base}/contact`, lastmod: today, priority: '0.7' },
    ...products.map((p) => ({
      loc: `${base}/product/${p.id}-${p.slug}`,
      lastmod: new Date(p.updated_at).toISOString().slice(0, 10),
      priority: '0.8',
    })),
  ];
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${escapeHtml(u.loc)}</loc><lastmod>${u.lastmod}</lastmod><priority>${u.priority}</priority></url>`).join('\n')}
</urlset>
`);
}));

router.get('/robots.txt', (req, res) => {
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.send(`User-agent: *\nAllow: /\nDisallow: /dashboard\nDisallow: /api/\nAllow: /api/products/\n\nSitemap: ${siteUrl(req)}/sitemap.xml\n`);
});

export default router;
