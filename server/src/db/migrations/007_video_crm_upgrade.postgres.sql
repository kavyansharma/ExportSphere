-- Migration 007: Video-based CRM upgrade (PostgreSQL)
-- Strictly additive — does not drop, rebuild, or clear any existing data.

ALTER TABLE leads ADD COLUMN IF NOT EXISTS follow_up_date TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS source_url TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN IF NOT EXISTS ai_next_action TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN IF NOT EXISTS product_id INTEGER REFERENCES products(id) ON DELETE SET NULL;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS buyer_type TEXT NOT NULL DEFAULT '';

ALTER TABLE outreach_emails ADD COLUMN IF NOT EXISTS follow_up_at TEXT;
ALTER TABLE outreach_emails ADD COLUMN IF NOT EXISTS approved_at TEXT;
ALTER TABLE outreach_emails ADD COLUMN IF NOT EXISTS product_id INTEGER REFERENCES products(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_leads_follow_up ON leads(owner_id, follow_up_date);
CREATE INDEX IF NOT EXISTS idx_leads_product_id ON leads(owner_id, product_id);

CREATE TABLE IF NOT EXISTS manual_research (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  company_name TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  website TEXT NOT NULL DEFAULT '',
  business_category TEXT NOT NULL DEFAULT '',
  public_business_email TEXT NOT NULL DEFAULT '',
  public_business_phone TEXT NOT NULL DEFAULT '',
  source_platform TEXT NOT NULL DEFAULT 'Manual Research',
  original_source_url TEXT NOT NULL DEFAULT '',
  research_notes TEXT NOT NULL DEFAULT '',
  saved_lead_id INTEGER REFERENCES leads(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
  updated_at TEXT NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
);
CREATE INDEX IF NOT EXISTS idx_manual_research_owner ON manual_research(owner_id, created_at);

CREATE TABLE IF NOT EXISTS lead_activities (
  id SERIAL PRIMARY KEY,
  lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  summary TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
);
CREATE INDEX IF NOT EXISTS idx_lead_activities_lead ON lead_activities(owner_id, lead_id, created_at);

CREATE TABLE IF NOT EXISTS email_templates (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  attach_product_pdf INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
  updated_at TEXT NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
);
CREATE INDEX IF NOT EXISTS idx_email_templates_owner ON email_templates(owner_id);

CREATE TABLE IF NOT EXISTS suppressed_emails (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
  UNIQUE(owner_id, email)
);
CREATE INDEX IF NOT EXISTS idx_suppressed_emails_owner ON suppressed_emails(owner_id);

INSERT INTO schema_migrations (version, name, applied_at)
VALUES ('007', 'video_crm_upgrade', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
ON CONFLICT (version) DO NOTHING;
