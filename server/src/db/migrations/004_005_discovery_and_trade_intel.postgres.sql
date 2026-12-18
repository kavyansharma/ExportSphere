-- Phase 3 Migrations (004 & 005) — PostgreSQL reference
-- Automatically applied on startup by server/src/db/schema.ts.

-- 004: Discovery history, lead provenance, partial unique email index, product hs_code
ALTER TABLE leads ADD COLUMN IF NOT EXISTS provenance TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN IF NOT EXISTS external_source TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN IF NOT EXISTS external_id TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN IF NOT EXISTS hs_code TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN IF NOT EXISTS industry TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN IF NOT EXISTS relevance_score INTEGER;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS relevance_explanation TEXT NOT NULL DEFAULT '';

DROP INDEX IF EXISTS idx_leads_owner_email;
ALTER TABLE leads DROP CONSTRAINT IF EXISTS leads_owner_id_email_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_owner_email_nonempty
  ON leads(owner_id, LOWER(email)) WHERE email != '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_owner_external
  ON leads(owner_id, external_source, external_id)
  WHERE external_source != '' AND external_id != '';

ALTER TABLE products ADD COLUMN IF NOT EXISTS hs_code TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS discovery_searches (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  query_product TEXT NOT NULL DEFAULT '',
  hs_code TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  industry TEXT NOT NULL DEFAULT '',
  provider TEXT NOT NULL DEFAULT 'google_places',
  result_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ok',
  error_message TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS discovery_results (
  id SERIAL PRIMARY KEY,
  search_id INTEGER NOT NULL REFERENCES discovery_searches(id) ON DELETE CASCADE,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  external_id TEXT NOT NULL DEFAULT '',
  company_name TEXT NOT NULL,
  industry TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  website TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  email_provenance TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL DEFAULT '',
  business_status TEXT NOT NULL DEFAULT '',
  provenance TEXT NOT NULL DEFAULT 'unverified_external',
  ai_score INTEGER,
  ai_explanation TEXT NOT NULL DEFAULT '',
  ai_provider TEXT NOT NULL DEFAULT '',
  matched_product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
  saved_lead_id INTEGER REFERENCES leads(id) ON DELETE SET NULL,
  expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 005: Official trade intelligence cache
CREATE TABLE IF NOT EXISTS trade_intel_cache (
  id SERIAL PRIMARY KEY,
  provider TEXT NOT NULL,
  cache_key TEXT NOT NULL UNIQUE,
  hs_code TEXT NOT NULL DEFAULT '',
  reporter_code TEXT NOT NULL DEFAULT '',
  partner_code TEXT NOT NULL DEFAULT '',
  period TEXT NOT NULL DEFAULT '',
  flow TEXT NOT NULL DEFAULT 'M',
  payload_json TEXT NOT NULL,
  fetched_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TEXT NOT NULL
);
