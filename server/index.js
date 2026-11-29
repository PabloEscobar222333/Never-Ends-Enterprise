import express from 'express';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { query } from './db.js';
import authRoutes from './routes/auth.js';
import shopRoutes from './routes/shop.js';
import productRoutes from './routes/products.js';
import reviewRoutes from './routes/reviews.js';
import ownerRoutes from './routes/owner.js';
import settingsRoutes from './routes/settings.js';
import pageRoutes from './routes/pages.js';

const app = express();

// Swap the old seed placeholder numbers for the shop's real call and WhatsApp numbers.
// Only rows still holding the placeholder (or empty) change, so numbers saved in the dashboard are kept.
const PLACEHOLDER_PHONE = '+233240000000';
query(
  `UPDATE shop_profile SET
     phone = CASE WHEN phone IS NULL OR phone = $1 THEN '+233548340794' ELSE phone END,
     whatsapp_phone = CASE WHEN whatsapp_phone IS NULL OR whatsapp_phone = $1 THEN '+233277821203' ELSE whatsapp_phone END,
     updated_at = NOW()
   WHERE id = 1 AND (phone IS NULL OR phone = $1 OR whatsapp_phone IS NULL OR whatsapp_phone = $1)`,
  [PLACEHOLDER_PHONE],
).catch((err) => console.warn('[startup] contact number fix skipped:', err.message));
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

app.disable('x-powered-by');
app.set('trust proxy', true);

// CORS: only SITE_URL and localhost.
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin) {
    const site = (process.env.SITE_URL || '').replace(/\/+$/, '');
    const allowed = origin === site || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
    if (allowed) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    }
    if (req.method === 'OPTIONS') return res.sendStatus(allowed ? 204 : 403);
  }
  next();
});

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Vercel caps request bodies at 4.5 MB; compressed photos are ~100–250 KB each.
app.use('/api', express.json({ limit: '4.5mb' }));

app.get('/api/health', async (_req, res) => {
  try {
    const [row] = await query('SELECT NOW() AS now');
    res.json({ ok: true, time: row.now });
  } catch (err) {
    res.status(503).json({ ok: false, error: err.message });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/shop', shopRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api', reviewRoutes); // /products/:id/reviews, /reviews/:id, /me/reviews
app.use('/api/products', productRoutes);
app.use('/api/owner', ownerRoutes);
app.use('/', pageRoutes); // /product/:id-:slug, /sitemap.xml, /robots.txt

// Local production preview: serve the built site when not on Vercel.
const dist = path.join(root, 'dist');
if (!process.env.VERCEL && existsSync(dist)) {
  // Gzip text assets like Vercel does in production (keeps local Lighthouse runs realistic).
  const gz = new Map();
  app.use((req, res, next) => {
    if (!/\.(js|css|svg|json|webmanifest)$/.test(req.path) || !/\bgzip\b/.test(req.headers['accept-encoding'] || '')) return next();
    const file = path.join(dist, path.normalize(req.path).replace(/^([\\/])+/, ''));
    if (!file.startsWith(dist) || !existsSync(file)) return next();
    if (!gz.has(file)) gz.set(file, gzipSync(readFileSync(file)));
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Vary', 'Accept-Encoding');
    res.type(path.extname(file));
    res.setHeader('Cache-Control', req.path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
    return res.end(gz.get(file));
  });
  app.use(express.static(dist, {
    index: false,
    setHeaders: (res, file) => {
      if (/[\\/]assets[\\/]/.test(file)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      if (file.endsWith('sw.js')) res.setHeader('Cache-Control', 'no-cache');
    },
  }));
  app.get(/^\/(?!api\/|assets\/|icons\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

// JSON 404 and 500 handlers.
app.use((req, res) => res.status(404).json({ error: `Not found: ${req.method} ${req.path}` }));
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, _next) => {
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'That upload is too large. Try fewer or smaller photos.' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body.' });
  const status = err.status || 500;
  if (status >= 500) console.error(`[api] ${req.method} ${req.path}`, err);
  res.status(status).json({ error: status >= 500 ? 'Something went wrong on our side. Please try again.' : err.message });
});

if (!process.env.VERCEL) {
  const port = Number(process.env.PORT) || 3001;
  app.listen(port, () => console.log(`API listening on http://localhost:${port}`));
}

export default app;
