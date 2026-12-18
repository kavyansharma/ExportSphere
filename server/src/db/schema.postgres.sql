-- Reference PostgreSQL schema for ExportBuyer AI
-- Automatically applied on startup when DATABASE_URL is configured.

CREATE TABLE IF NOT EXISTS leads (
  id SERIAL PRIMARY KEY,
  buyer_name TEXT NOT NULL,
  company_name TEXT NOT NULL,
  designation TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT 'United States',
  state TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  website TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL DEFAULT '',
  product_interest TEXT NOT NULL DEFAULT 'Handmade Home Decor',
  lead_source TEXT NOT NULL DEFAULT 'Manual Entry',
  email_verification_status TEXT NOT NULL DEFAULT 'Pending',
  email_verification_reason TEXT NOT NULL DEFAULT '',
  email_verified_at TEXT,
  ai_classification TEXT NOT NULL DEFAULT 'Unclassified',
  ai_confidence REAL,
  ai_reasoning TEXT NOT NULL DEFAULT '',
  ai_provider TEXT NOT NULL DEFAULT '',
  ai_classified_at TEXT,
  outreach_status TEXT NOT NULL DEFAULT 'New',
  notes TEXT NOT NULL DEFAULT '',
  is_sample INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS discovery_catalog (
  id SERIAL PRIMARY KEY,
  buyer_name TEXT NOT NULL,
  company_name TEXT NOT NULL,
  designation TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT 'United States',
  state TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  website TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL DEFAULT '',
  product_category TEXT NOT NULL,
  lead_source TEXT NOT NULL DEFAULT 'Buyer Discovery Catalog',
  buyer_type_hint TEXT NOT NULL DEFAULT 'B2B Company',
  company_size TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  is_sample INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS campaigns (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  product_focus TEXT NOT NULL DEFAULT 'Singing Bowls',
  target_region TEXT NOT NULL DEFAULT 'United States',
  status TEXT NOT NULL DEFAULT 'Draft',
  subject_template TEXT NOT NULL DEFAULT '',
  body_template TEXT NOT NULL DEFAULT '',
  attach_pdf INTEGER NOT NULL DEFAULT 1,
  is_sample INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS campaign_recipients (
  id SERIAL PRIMARY KEY,
  campaign_id INTEGER NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'Pending',
  added_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(campaign_id, lead_id)
);

CREATE TABLE IF NOT EXISTS outreach_emails (
  id SERIAL PRIMARY KEY,
  campaign_id INTEGER REFERENCES campaigns(id) ON DELETE SET NULL,
  lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  recipient_name TEXT NOT NULL,
  recipient_email TEXT NOT NULL,
  company_name TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  attachment_name TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  provider TEXT NOT NULL DEFAULT 'none',
  provider_message_id TEXT,
  error_message TEXT NOT NULL DEFAULT '',
  sent_at TEXT,
  replied_at TEXT,
  is_sample INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
