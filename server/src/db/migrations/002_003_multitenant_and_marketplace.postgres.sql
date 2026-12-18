-- Phase 2 Migrations (002 & 003) — PostgreSQL reference
-- Automatically applied on startup by server/src/db/schema.ts.

-- 002: Multi-tenant data isolation
-- Note: Replace <LEGACY_OWNER_ID> with the inserted legacy-migration@exportsphere.internal user id.
ALTER TABLE leads ADD COLUMN IF NOT EXISTS owner_id INTEGER REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE leads DROP CONSTRAINT IF EXISTS leads_email_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_owner_email ON leads(owner_id, email);
CREATE INDEX IF NOT EXISTS idx_leads_owner ON leads(owner_id);

ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS owner_id INTEGER REFERENCES users(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_campaigns_owner ON campaigns(owner_id);

ALTER TABLE campaign_recipients ADD COLUMN IF NOT EXISTS owner_id INTEGER REFERENCES users(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_campaign_recipients_owner ON campaign_recipients(owner_id);

ALTER TABLE outreach_emails ADD COLUMN IF NOT EXISTS owner_id INTEGER REFERENCES users(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_outreach_owner ON outreach_emails(owner_id);

CREATE TABLE IF NOT EXISTS exporter_settings (
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (owner_id, key)
);

-- 003: Marketplace product catalogue, images, favourites, and RFQs
CREATE TABLE IF NOT EXISTS products (
  id SERIAL PRIMARY KEY,
  exporter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  price REAL NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
  moq INTEGER NOT NULL DEFAULT 1,
  moq_unit TEXT NOT NULL DEFAULT 'pieces',
  production_capacity TEXT NOT NULL DEFAULT '',
  country_of_origin TEXT NOT NULL DEFAULT 'India',
  availability TEXT NOT NULL DEFAULT 'In Stock',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  catalogue_filename TEXT NOT NULL DEFAULT '',
  catalogue_original_name TEXT NOT NULL DEFAULT '',
  catalogue_size INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS product_images (
  id SERIAL PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  original_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS product_favourites (
  id SERIAL PRIMARY KEY,
  buyer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(buyer_id, product_id)
);

CREATE TABLE IF NOT EXISTS rfqs (
  id SERIAL PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  buyer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  exporter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL,
  quantity_unit TEXT NOT NULL DEFAULT 'pieces',
  destination_country TEXT NOT NULL,
  preferred_currency TEXT NOT NULL DEFAULT 'USD',
  message TEXT NOT NULL,
  expected_delivery_timeline TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Responded', 'Quoted', 'Closed', 'Declined')),
  exporter_response TEXT NOT NULL DEFAULT '',
  quoted_unit_price REAL,
  quoted_currency TEXT NOT NULL DEFAULT '',
  responded_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
