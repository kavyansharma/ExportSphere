-- Migration 009: Product catalogue upgrade (PostgreSQL)
-- Strictly additive — preserves all existing product IDs and rows.

ALTER TABLE products ADD COLUMN IF NOT EXISTS price_range TEXT NOT NULL DEFAULT '';
ALTER TABLE products ADD COLUMN IF NOT EXISTS payment_terms TEXT NOT NULL DEFAULT '';
ALTER TABLE products ADD COLUMN IF NOT EXISTS capacity_unit TEXT NOT NULL DEFAULT '';
ALTER TABLE products ADD COLUMN IF NOT EXISTS lead_time TEXT NOT NULL DEFAULT '';

INSERT INTO schema_migrations (version, name, applied_at)
VALUES ('009', 'product_catalogue_fields', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
ON CONFLICT (version) DO NOTHING;
