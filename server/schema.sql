-- Never Ends Enterprise — database schema (Neon Postgres)
-- Safe to run again: every statement uses IF NOT EXISTS.

-- Accounts: customers and the owner
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  email VARCHAR(255) UNIQUE,
  phone VARCHAR(20) UNIQUE,
  pin_hash VARCHAR(255),
  must_change_pin BOOLEAN DEFAULT FALSE,
  failed_pin_attempts INT DEFAULT 0,
  pin_locked_until TIMESTAMPTZ,
  full_name VARCHAR(255),
  display_name VARCHAR(60),
  google_id VARCHAR(255) UNIQUE,
  avatar_url TEXT,
  role VARCHAR(20) DEFAULT 'customer' CHECK (role IN ('customer','owner')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- The one shop (always id = 1)
CREATE TABLE IF NOT EXISTS shop_profile (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  name VARCHAR(255) DEFAULT 'Never Ends Enterprise',
  tagline VARCHAR(160),
  about TEXT,
  phone VARCHAR(20),
  whatsapp_phone VARCHAR(20),
  email VARCHAR(255),
  address TEXT,
  latitude DECIMAL(9,6),
  longitude DECIMAL(9,6),
  location_data JSONB,
  opening_hours JSONB,
  social_links JSONB,
  logo_url TEXT,
  cover_url TEXT,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS products (
  id SERIAL PRIMARY KEY,
  slug VARCHAR(200),
  main_type VARCHAR(20) NOT NULL CHECK (main_type IN ('parts','accessories')),
  name VARCHAR(255) NOT NULL,
  brand VARCHAR(100),
  category VARCHAR(100),
  part_number VARCHAR(100),
  condition VARCHAR(20) CHECK (condition IN ('New','Used','Refurbished')),
  price DECIMAL(10,2) NOT NULL,
  stock VARCHAR(20) DEFAULT 'In Stock',
  status VARCHAR(20) DEFAULT 'Live' CHECK (status IN ('Live','Hidden')),
  featured BOOLEAN DEFAULT FALSE,
  images TEXT[] DEFAULT '{}',
  description TEXT,
  compatibility_text VARCHAR(50),
  views INT DEFAULT 0,
  avg_rating DECIMAL(2,1) DEFAULT 0,
  review_count INT DEFAULT 0,
  share_count INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Vehicle fitment
CREATE TABLE IF NOT EXISTS product_compatibility (
  id SERIAL PRIMARY KEY,
  product_id INT REFERENCES products(id) ON DELETE CASCADE,
  make VARCHAR(100) NOT NULL,
  model VARCHAR(100) NOT NULL,
  years VARCHAR(20)
);

-- Owner-editable settings
CREATE TABLE IF NOT EXISTS site_settings (
  key VARCHAR(100) PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS product_reviews (
  id SERIAL PRIMARY KEY,
  product_id INT REFERENCES products(id) ON DELETE CASCADE,
  user_id INT REFERENCES users(id) ON DELETE CASCADE,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title VARCHAR(120),
  body TEXT CHECK (char_length(body) <= 1000),
  status VARCHAR(20) DEFAULT 'Published' CHECK (status IN ('Published','Pending','Hidden')),
  verified_buyer BOOLEAN DEFAULT FALSE,
  owner_reply TEXT,
  owner_replied_at TIMESTAMPTZ,
  report_count INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (product_id, user_id)
);

-- Customer actions the owner sees in analytics.
-- 'view' is an addition to the brief so product views can be counted per day range.
CREATE TABLE IF NOT EXISTS lead_tracking (
  id SERIAL PRIMARY KEY,
  type VARCHAR(20) NOT NULL CHECK (type IN ('whatsapp','maps','call','share','view')),
  channel VARCHAR(20),
  product_id INT REFERENCES products(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Later additions go here as ADD COLUMN IF NOT EXISTS so old databases upgrade safely.
ALTER TABLE products ADD COLUMN IF NOT EXISTS share_count INT DEFAULT 0;

-- Customer email + password sign-in (password for this site only, stored as a bcrypt hash).
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash VARCHAR(255);
ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_login_attempts INT DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS login_locked_until TIMESTAMPTZ;

-- Photo count kept in its own column, so product lists never have to read the (large) photo data.
-- A trigger keeps it in step whenever images is written; view/share counters do not fire it.
ALTER TABLE products ADD COLUMN IF NOT EXISTS image_count INT;
CREATE OR REPLACE FUNCTION products_image_count() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.image_count := COALESCE(cardinality(NEW.images), 0); RETURN NEW; END $$;
CREATE OR REPLACE TRIGGER trg_products_image_count BEFORE INSERT OR UPDATE OF images ON products FOR EACH ROW EXECUTE FUNCTION products_image_count();
UPDATE products SET image_count = COALESCE(cardinality(images), 0) WHERE image_count IS NULL;

CREATE INDEX IF NOT EXISTS idx_products_status_type ON products(status, main_type);
CREATE INDEX IF NOT EXISTS idx_products_category_price ON products(category, price);
CREATE INDEX IF NOT EXISTS idx_products_brand ON products(brand);
CREATE INDEX IF NOT EXISTS idx_products_rating ON products(avg_rating);
CREATE INDEX IF NOT EXISTS idx_products_live_popular ON products(views DESC, id DESC) WHERE status = 'Live';
CREATE INDEX IF NOT EXISTS idx_compat_product ON product_compatibility(product_id);
CREATE INDEX IF NOT EXISTS idx_compat_make_model ON product_compatibility(make, model);
CREATE INDEX IF NOT EXISTS idx_reviews_product_status ON product_reviews(product_id, status);
CREATE INDEX IF NOT EXISTS idx_reviews_user_created ON product_reviews(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_leads_type_date ON lead_tracking(type, created_at);

-- Real shop contact numbers replace the old seed placeholders (owner-entered numbers are never overwritten).
UPDATE shop_profile SET phone = '+233548340794', updated_at = NOW() WHERE id = 1 AND (phone IS NULL OR phone = '+233240000000');
UPDATE shop_profile SET whatsapp_phone = '+233277821203', updated_at = NOW() WHERE id = 1 AND (whatsapp_phone IS NULL OR whatsapp_phone = '+233240000000');

-- Resized product/shop photos (WebP), so serving a photo never re-reads the whole photo array or re-runs the resize.
-- key = p/<product>/<index>/<version>/<width> or s/<logo|cover>/<version>/<width>; data is base64.
CREATE TABLE IF NOT EXISTS image_variants (
  key VARCHAR(100) PRIMARY KEY,
  mime VARCHAR(40) NOT NULL,
  data TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
