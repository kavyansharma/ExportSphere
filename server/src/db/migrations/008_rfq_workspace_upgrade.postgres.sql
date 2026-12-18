-- Migration 008: RFQ workspace upgrade (PostgreSQL)
-- Strictly additive — preserves all existing rfqs rows and status CHECK constraints.

ALTER TABLE rfqs ADD COLUMN IF NOT EXISTS quoted_price_unit TEXT NOT NULL DEFAULT '';
ALTER TABLE rfqs ADD COLUMN IF NOT EXISTS quoted_moq TEXT NOT NULL DEFAULT '';
ALTER TABLE rfqs ADD COLUMN IF NOT EXISTS estimated_delivery TEXT NOT NULL DEFAULT '';
ALTER TABLE rfqs ADD COLUMN IF NOT EXISTS additional_terms TEXT NOT NULL DEFAULT '';
ALTER TABLE rfqs ADD COLUMN IF NOT EXISTS exporter_read_at TEXT;

CREATE TABLE IF NOT EXISTS rfq_events (
  id SERIAL PRIMARY KEY,
  rfq_id INTEGER NOT NULL REFERENCES rfqs(id) ON DELETE CASCADE,
  actor_role TEXT NOT NULL,
  event_type TEXT NOT NULL,
  status TEXT NOT NULL,
  summary TEXT NOT NULL,
  response_body TEXT NOT NULL DEFAULT '',
  quoted_unit_price REAL,
  quoted_currency TEXT NOT NULL DEFAULT '',
  quoted_price_unit TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
);
CREATE INDEX IF NOT EXISTS idx_rfq_events_rfq ON rfq_events(rfq_id, created_at);

INSERT INTO schema_migrations (version, name, applied_at)
VALUES ('008', 'rfq_workspace_upgrade', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
ON CONFLICT (version) DO NOTHING;
