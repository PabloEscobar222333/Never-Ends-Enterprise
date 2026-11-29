# Never Ends Enterprise — website

Mobile-first, installable website (PWA) for **Never Ends Enterprise**, a shop in Abossey Okai, Accra that sells **car engine radiators only**.
Customers find the radiator for their car by make, model and year, chat the shop on WhatsApp about a specific radiator, get directions, share radiators and leave reviews.
The owner manages everything from a private dashboard at `/dashboard`.

There is no cart or online payment: a sale starts on WhatsApp, by phone or in the shop.

| Layer | Choice |
|---|---|
| Frontend | Vite 5, vanilla JavaScript ES modules, HTML, CSS, Font Awesome 6 icons (inline SVG) |
| Backend | Node 22, Express 4, deployed as one Vercel serverless function |
| Database | Neon Postgres (`@neondatabase/serverless`) |
| Auth | JWT, bcrypt-hashed 4-digit owner PIN, Google sign-in through Firebase |
| Maps | Google Maps JavaScript API (AdvancedMarkerElement) |
| Hosting | Vercel |

---

## 1. Local setup

You need **Node 22 or newer**.

```bash
git clone <your-repo-url> never-ends-enterprise
cd never-ends-enterprise
npm install
cp .env.example .env
```

Open `.env` and fill in at least:

```bash
DATABASE_URL=postgresql://...      # your Neon connection string (see section 2)
JWT_SECRET=...                     # any long random string, e.g. `openssl rand -hex 32`
SITE_URL=http://localhost:5173
```

> **Trying it without a Neon account?** Set `DATABASE_URL=pglite://.data/dev`. This runs a small Postgres inside Node
> (PGlite, a dev-only dependency) and stores it in `.data/`. Only one process can open it at a time,
> so stop the server before running `migrate`, `seed` or `set-pin`. Use Neon for anything real.

Then create the tables, add the shop details and create the owner account:

```bash
npm run migrate                          # creates tables (safe to run again)
npm run seed                             # shop profile and settings (add -- --samples for test radiators and reviews)
npm run set-pin -- owner@example.com     # creates the owner account; prints a temporary PIN
```

Start the site:

```bash
npm run dev
```

- Website: http://localhost:5173 (Vite; `/api` is forwarded to the API)
- API: http://localhost:3001 (try http://localhost:3001/api/health)
- Owner dashboard: http://localhost:5173/dashboard/login. Sign in with the owner phone number and the temporary PIN, then choose your own PIN. (The owner signs in with phone + PIN only — no email or Google.)

To try the production build locally (including product link previews, gzip and the service worker):

```bash
npm run preview          # builds, then serves dist/ and the API on http://localhost:3001
```

### Useful scripts

| Command | What it does |
|---|---|
| `npm run dev` | API (port 3001, restarts on change) + Vite (port 5173) |
| `npm run build` | Production build into `dist/` |
| `npm run server` | API only (also serves `dist/` if it exists) |
| `npm run migrate` | Runs `server/schema.sql` (idempotent) |
| `npm run seed` | Fills the shop profile and settings only (safe for the live database) |
| `npm run seed -- --samples` | Also adds sample radiators and reviews, for local testing (skips if products exist) |
| `npm run seed -- --samples --force` | Deletes all products, reviews and analytics, then re-adds the samples (local testing only) |
| `npm run set-pin -- <phone>` | Creates the owner account or resets its PIN (prints a temporary PIN); adds the phone to an existing owner account that has none |
| `npm run images` | Converts `images-src/` into WebP in `public/assets/images/` and rebuilds PWA icons |

---

## 2. Services to set up (all new accounts)

### Neon (database)
1. Create a project at https://neon.tech and copy the **pooled** connection string.
2. Put it in `DATABASE_URL`, then run `npm run migrate`, `npm run seed` and `npm run set-pin -- <email or phone>`.

### Firebase (Google sign-in) — optional
Without it, Google buttons are hidden and email/phone sign-in still works.
1. Create a project at https://console.firebase.google.com and enable **Authentication → Sign-in method → Google**.
2. Add your domain (and `localhost`) under **Authentication → Settings → Authorized domains**.
3. **Project settings → General → Your apps → Web app**: copy `apiKey`, `authDomain`, `projectId`, `appId` into the `VITE_FIREBASE_*` variables.
4. **Project settings → Service accounts → Generate new private key**. Base64-encode the JSON file and put it in `FIREBASE_SERVICE_ACCOUNT`:
   ```bash
   base64 -i service-account.json | tr -d '\n'
   ```
   Then delete the JSON file. Never commit it.
5. Set `FIREBASE_PROJECT_ID`.
6. To let the owner use Google: sign in once with the same email address as the owner account. The Google account is linked automatically.

### Google Maps — optional but recommended
Without a key, the public pages show Google's keyless embedded map and the owner can still set the pin by GPS, presets or coordinates.
1. In Google Cloud, create a project, enable **Maps JavaScript API** (and **Geocoding API** for address search in the location picker).
2. Create an API key and **restrict it** to HTTP referrers: your domain and `localhost`.
3. Create a **Map ID** (Map Management) and put it in `VITE_GOOGLE_MAPS_MAP_ID` (needed for the green pin marker).
4. Put the key in `VITE_GOOGLE_MAPS_API_KEY`.

---

## 3. Deploy to Vercel

1. Push the project to a Git repository (`.env`, `.data/` and service-account files are in `.gitignore`).
2. In Vercel, **Add New → Project**, import the repository. `vercel.json` already sets the build command (`npm run build`), the output directory (`dist`) and the rewrites (`/api/*`, `/product/*`, `/sitemap.xml` and `/robots.txt` go to the serverless function; everything else goes to `index.html`).
3. Under **Settings → Environment Variables**, add every variable from `.env.example` for Production (and Preview if you use it):
   `DATABASE_URL`, `JWT_SECRET`, `SITE_URL` (e.g. `https://neverendsenterprise.com`), `FIREBASE_SERVICE_ACCOUNT`, `FIREBASE_PROJECT_ID`,
   `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`, `VITE_GOOGLE_MAPS_API_KEY`, `VITE_GOOGLE_MAPS_MAP_ID`.
   The API refuses to start in production without `JWT_SECRET`.
4. Deploy, then check `https://<your-domain>/api/health` returns `{"ok":true,...}`.
5. **Domain:** Settings → Domains → add the domain and follow the DNS instructions. Then update `SITE_URL`, the Firebase authorized domains and the Maps key referrer restriction.
6. Test a product link in the [Facebook Sharing Debugger](https://developers.facebook.com/tools/debug/) and by pasting it into WhatsApp.
7. Submit `https://<your-domain>/sitemap.xml` in Google Search Console.

---

## 4. Owner guide (short)

- **Sign in:** `/dashboard/login` (bookmark it: there is no link to it on the public site). After 5 wrong PINs, PIN sign-in locks for 15 minutes. Forgot the PIN? Run `npm run set-pin -- <email or phone>` again.
- **Radiators:** add a radiator in 3 steps (details, cars it fits, photos). Photos are shrunk on the phone before upload (about 100–250 KB each, up to 5; the first is the cover).
- **Shop info:** WhatsApp number, call number, hours, social links, logo, cover, and the map pin (stand in the shop and press "Use my location").
- **Site settings:** announcement banner, categories, vehicle makes/models, FAQ, "Why buy from us", and whether reviews need approval.
- **Reviews:** approve, hide or unhide, reply, and mark verified buyers. Reviews with 3 reports hide themselves until you check them.

---

## 5. Project structure

```
api/index.js                 Vercel entry (wraps the Express app)
server/
  index.js                   Express app: /api routes, JSON 404/500, CORS, local static serving
  db.js                      Lazy Neon client, sql tag, query(), transaction(), paramBuilder()
  utils.js                   Phone/PIN rules, LIKE escaping, rate limiter, image storage helpers
  schema.sql  migrate.js  seed.js  set-pin.js  firebase-admin.js
  middleware/auth.js         requireAuth, optionalAuth, requireOwner, token signing
  routes/                    auth, shop, products, reviews, owner, settings, pages (previews, sitemap, robots)
src/
  main.js  router.js  api.js  state.js
  pages/                     home, catalog, product, contact, about, not-found, dashboard/*
  components/                product-card, stars, share-sheet, review-form, auth-modal, map, modal, toast, layout, vehicle-search
  lib/                       whatsapp, share, image-compress, maps, firebase, escape, format, hours, seo, icons
  styles/                    tokens.css (brand colours), base, components, pages, dashboard
public/                      manifest.json, sw.js, offline.html, icons/, assets/images/
images-src/                  original site images (hero radiator illustration)
scripts/                     optimize-images.js, dev.js
```

**Radiators only:** the database keeps the original `main_type` column, and every radiator is stored as `parts`.
Radiator categories (vehicle types: Saloon / Sedan, SUV & 4x4, Pickup, Van & Bus, Truck) live in the `part_categories` site setting and can be edited in the dashboard.

**Brand colours** live in `src/styles/tokens.css`. Change a value there and the whole site follows.
**Image storage** is all in `server/utils.js` (validation, decoding, serving) so it can move to a storage service later.
Browsers only ever get resized WebP versions (160 / 400 / 800 / 1200 px, `?w=`), never the stored original. Those are made
when the owner saves a product and kept in the `image_variants` table, so a photo request is one small row read; on top of
that, versioned URLs (`?v=`) are cached for a year by Vercel's CDN, the browser and the service worker.

---

## 6. Security notes

- Every owner route checks the owner role on the server (`requireOwner`); hiding buttons is not protection.
- All SQL is parameterised; dynamic filters use `paramBuilder().add(value)`.
- All user and database text is escaped before it reaches the page (`escapeHtml` / the `html` template tag).
- Sign-in: 10 tries per 15 minutes per IP. Reviews: at most 5 per customer per hour, checked in the database.
  The per-IP limits are kept in memory per server instance; on Vercel each warm instance counts separately.
  The PIN lockout and the review limit are stored in the database, so they hold everywhere.
- CORS allows only `SITE_URL` and localhost.
- Uploads: JPEG/PNG/WebP/GIF only, at most 5 per product, at most 2 MB each. Vercel limits a request to 4.5 MB in total.
