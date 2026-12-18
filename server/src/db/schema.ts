import crypto from 'node:crypto';
import type { DbClient } from './index.js';

export const LEGACY_OWNER_EMAIL = 'legacy-migration@exportsphere.internal';

export async function runMigrations(db: DbClient): Promise<void> {
  const isPg = db.dialect === 'postgres';
  const pk = isPg ? 'SERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
  const tsDefault = isPg ? 'CURRENT_TIMESTAMP' : "(datetime('now'))";

  await db.exec(`
    CREATE TABLE IF NOT EXISTS leads (
      id ${pk},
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
      created_at TEXT NOT NULL DEFAULT ${tsDefault},
      updated_at TEXT NOT NULL DEFAULT ${tsDefault}
    );

    CREATE INDEX IF NOT EXISTS idx_leads_country ON leads(country);
    CREATE INDEX IF NOT EXISTS idx_leads_product ON leads(product_interest);
    CREATE INDEX IF NOT EXISTS idx_leads_verification ON leads(email_verification_status);
    CREATE INDEX IF NOT EXISTS idx_leads_classification ON leads(ai_classification);
    CREATE INDEX IF NOT EXISTS idx_leads_outreach ON leads(outreach_status);

    CREATE TABLE IF NOT EXISTS discovery_catalog (
      id ${pk},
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
      id ${pk},
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      product_focus TEXT NOT NULL DEFAULT 'Singing Bowls',
      target_region TEXT NOT NULL DEFAULT 'United States',
      status TEXT NOT NULL DEFAULT 'Draft',
      subject_template TEXT NOT NULL DEFAULT '',
      body_template TEXT NOT NULL DEFAULT '',
      attach_pdf INTEGER NOT NULL DEFAULT 1,
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT ${tsDefault},
      updated_at TEXT NOT NULL DEFAULT ${tsDefault}
    );

    CREATE TABLE IF NOT EXISTS campaign_recipients (
      id ${pk},
      campaign_id INTEGER NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
      lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'Pending',
      added_at TEXT NOT NULL DEFAULT ${tsDefault},
      UNIQUE(campaign_id, lead_id)
    );

    CREATE TABLE IF NOT EXISTS outreach_emails (
      id ${pk},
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
      created_at TEXT NOT NULL DEFAULT ${tsDefault},
      updated_at TEXT NOT NULL DEFAULT ${tsDefault}
    );

    CREATE INDEX IF NOT EXISTS idx_outreach_lead ON outreach_emails(lead_id);
    CREATE INDEX IF NOT EXISTS idx_outreach_campaign ON outreach_emails(campaign_id);
    CREATE INDEX IF NOT EXISTS idx_outreach_status ON outreach_emails(status);

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT ${tsDefault}
    );

    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT ${tsDefault}
    );
  `);

  // Safe, additive, idempotent versioned migrations
  const migrations: Array<{ version: string; name: string; sql: string }> = [
    {
      version: '001',
      name: 'initial_auth_and_profiles',
      sql: `
        CREATE TABLE IF NOT EXISTS users (
          id ${pk},
          email TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL,
          full_name TEXT NOT NULL,
          role TEXT NOT NULL CHECK (role IN ('EXPORTER', 'BUYER')),
          is_active INTEGER NOT NULL DEFAULT 1,
          last_login_at TEXT,
          created_at TEXT NOT NULL DEFAULT ${tsDefault},
          updated_at TEXT NOT NULL DEFAULT ${tsDefault}
        );

        CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

        CREATE TABLE IF NOT EXISTS sessions (
          id ${pk},
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          token_hash TEXT NOT NULL UNIQUE,
          expires_at TEXT NOT NULL,
          ip_address TEXT NOT NULL DEFAULT '',
          user_agent TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT ${tsDefault}
        );

        CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
        CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

        CREATE TABLE IF NOT EXISTS exporter_profiles (
          id ${pk},
          user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
          company_name TEXT NOT NULL,
          country TEXT NOT NULL DEFAULT 'India',
          state TEXT NOT NULL DEFAULT '',
          city TEXT NOT NULL DEFAULT '',
          phone TEXT NOT NULL DEFAULT '',
          website TEXT NOT NULL DEFAULT '',
          iec_code TEXT NOT NULL DEFAULT '',
          gst_number TEXT NOT NULL DEFAULT '',
          product_categories TEXT NOT NULL DEFAULT '',
          export_bio TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT ${tsDefault},
          updated_at TEXT NOT NULL DEFAULT ${tsDefault}
        );

        CREATE TABLE IF NOT EXISTS buyer_profiles (
          id ${pk},
          user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
          company_name TEXT NOT NULL,
          buyer_type TEXT NOT NULL DEFAULT 'Retailer',
          country TEXT NOT NULL DEFAULT 'United States',
          state TEXT NOT NULL DEFAULT '',
          city TEXT NOT NULL DEFAULT '',
          phone TEXT NOT NULL DEFAULT '',
          website TEXT NOT NULL DEFAULT '',
          interested_categories TEXT NOT NULL DEFAULT '',
          sourcing_notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT ${tsDefault},
          updated_at TEXT NOT NULL DEFAULT ${tsDefault}
        );
      `,
    },
  ];

  for (const m of migrations) {
    const applied = await db.get<{ version: string }>(
      'SELECT version FROM schema_migrations WHERE version = ?',
      [m.version]
    );
    if (!applied) {
      await db.exec(m.sql);
      await db.run(
        'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
        [m.version, m.name, new Date().toISOString()]
      );
      console.log(`[db] Applied migration ${m.version}_${m.name}`);
    }
  }

  // Migration 002: Multi-tenant data isolation (owner_id + exporter_settings + legacy owner backfill)
  const m002 = await db.get<{ version: string }>(
    "SELECT version FROM schema_migrations WHERE version = '002'"
  );
  if (!m002) {
    const now = new Date().toISOString();

    // 1. Create a disabled, locked legacy migration owner account for all pre-existing CRM records
    let legacyUser = await db.get<{ id: number }>('SELECT id FROM users WHERE email = ?', [
      LEGACY_OWNER_EMAIL,
    ]);
    if (!legacyUser) {
      const lockedHash = `locked$${crypto.randomBytes(32).toString('hex')}`;
      const ins = await db.run(
        `INSERT INTO users (email, password_hash, full_name, role, is_active, created_at, updated_at)
         VALUES (?, ?, ?, 'EXPORTER', 0, ?, ?)`,
        [LEGACY_OWNER_EMAIL, lockedHash, 'Legacy Migration Archive', now, now]
      );
      legacyUser = { id: Number(ins.lastInsertRowid) };
      await db.run(
        `INSERT INTO exporter_profiles (user_id, company_name, country, export_bio, created_at, updated_at)
         VALUES (?, 'Legacy Migration Archive (System)', 'India', 'System archive account holding pre-Phase-2 single-tenant records. Disabled from login.', ?, ?)
         ON CONFLICT(user_id) DO NOTHING`,
        [legacyUser.id, now, now]
      );
    }
    const legacyId = Number(legacyUser.id);

    // 2. Add owner_id to leads (and scope UNIQUE to (owner_id, email) safely without losing rows)
    if (isPg) {
      await db.exec(`
        ALTER TABLE leads ADD COLUMN IF NOT EXISTS owner_id INTEGER REFERENCES users(id) ON DELETE CASCADE;
        UPDATE leads SET owner_id = ${legacyId} WHERE owner_id IS NULL;
        ALTER TABLE leads ALTER COLUMN owner_id SET NOT NULL;
        ALTER TABLE leads DROP CONSTRAINT IF EXISTS leads_email_key;
        CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_owner_email ON leads(owner_id, email);
        CREATE INDEX IF NOT EXISTS idx_leads_owner ON leads(owner_id);

        ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS owner_id INTEGER REFERENCES users(id) ON DELETE CASCADE;
        UPDATE campaigns SET owner_id = ${legacyId} WHERE owner_id IS NULL;
        ALTER TABLE campaigns ALTER COLUMN owner_id SET NOT NULL;
        CREATE INDEX IF NOT EXISTS idx_campaigns_owner ON campaigns(owner_id);

        ALTER TABLE campaign_recipients ADD COLUMN IF NOT EXISTS owner_id INTEGER REFERENCES users(id) ON DELETE CASCADE;
        UPDATE campaign_recipients SET owner_id = ${legacyId} WHERE owner_id IS NULL;
        ALTER TABLE campaign_recipients ALTER COLUMN owner_id SET NOT NULL;
        CREATE INDEX IF NOT EXISTS idx_campaign_recipients_owner ON campaign_recipients(owner_id);

        ALTER TABLE outreach_emails ADD COLUMN IF NOT EXISTS owner_id INTEGER REFERENCES users(id) ON DELETE CASCADE;
        UPDATE outreach_emails SET owner_id = ${legacyId} WHERE owner_id IS NULL;
        ALTER TABLE outreach_emails ALTER COLUMN owner_id SET NOT NULL;
        CREATE INDEX IF NOT EXISTS idx_outreach_owner ON outreach_emails(owner_id);
      `);
    } else {
      const leadCols = await db.query<{ name: string }>('PRAGMA table_info(leads)');
      if (!leadCols.some((c) => c.name === 'owner_id')) {
        // Safely rebuild leads table to replace global UNIQUE(email) with UNIQUE(owner_id, email)
        await db.exec('PRAGMA foreign_keys = OFF;');
        try {
          await db.exec(`
            BEGIN TRANSACTION;
            CREATE TABLE leads_v2 (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              buyer_name TEXT NOT NULL,
              company_name TEXT NOT NULL,
              designation TEXT NOT NULL DEFAULT '',
              country TEXT NOT NULL DEFAULT 'United States',
              state TEXT NOT NULL DEFAULT '',
              city TEXT NOT NULL DEFAULT '',
              website TEXT NOT NULL DEFAULT '',
              email TEXT NOT NULL,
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
              created_at TEXT NOT NULL DEFAULT (datetime('now')),
              updated_at TEXT NOT NULL DEFAULT (datetime('now')),
              UNIQUE(owner_id, email)
            );
            INSERT INTO leads_v2 (
              id, owner_id, buyer_name, company_name, designation, country, state, city, website,
              email, phone, product_interest, lead_source, email_verification_status,
              email_verification_reason, email_verified_at, ai_classification, ai_confidence,
              ai_reasoning, ai_provider, ai_classified_at, outreach_status, notes, is_sample,
              created_at, updated_at
            )
            SELECT
              id, ${legacyId}, buyer_name, company_name, designation, country, state, city, website,
              email, phone, product_interest, lead_source, email_verification_status,
              email_verification_reason, email_verified_at, ai_classification, ai_confidence,
              ai_reasoning, ai_provider, ai_classified_at, outreach_status, notes, is_sample,
              created_at, updated_at
            FROM leads;
            DROP TABLE leads;
            ALTER TABLE leads_v2 RENAME TO leads;
            CREATE INDEX IF NOT EXISTS idx_leads_owner ON leads(owner_id);
            CREATE INDEX IF NOT EXISTS idx_leads_country ON leads(country);
            CREATE INDEX IF NOT EXISTS idx_leads_product ON leads(product_interest);
            CREATE INDEX IF NOT EXISTS idx_leads_verification ON leads(email_verification_status);
            CREATE INDEX IF NOT EXISTS idx_leads_classification ON leads(ai_classification);
            CREATE INDEX IF NOT EXISTS idx_leads_outreach ON leads(outreach_status);
            COMMIT;
          `);
        } catch (err) {
          await db.exec('ROLLBACK;').catch(() => {});
          throw err;
        } finally {
          await db.exec('PRAGMA foreign_keys = ON;');
        }
      }

      const addOwnerColSqlite = async (table: string, idxName: string) => {
        const cols = await db.query<{ name: string }>(`PRAGMA table_info(${table})`);
        if (!cols.some((c) => c.name === 'owner_id')) {
          await db.exec(`ALTER TABLE ${table} ADD COLUMN owner_id INTEGER REFERENCES users(id) ON DELETE CASCADE;`);
          await db.run(`UPDATE ${table} SET owner_id = ? WHERE owner_id IS NULL`, [legacyId]);
        }
        await db.exec(`CREATE INDEX IF NOT EXISTS ${idxName} ON ${table}(owner_id);`);
      };

      await addOwnerColSqlite('campaigns', 'idx_campaigns_owner');
      await addOwnerColSqlite('campaign_recipients', 'idx_campaign_recipients_owner');
      await addOwnerColSqlite('outreach_emails', 'idx_outreach_owner');
    }

    // 3. Per-exporter isolated settings table (backfilled from legacy app_settings)
    await db.exec(`
      CREATE TABLE IF NOT EXISTS exporter_settings (
        owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        key TEXT NOT NULL,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT ${tsDefault},
        PRIMARY KEY (owner_id, key)
      );
    `);

    const legacySettings = await db.query<{ key: string; value: string; updated_at: string }>(
      'SELECT key, value, updated_at FROM app_settings'
    );
    for (const s of legacySettings) {
      await db.run(
        `INSERT INTO exporter_settings (owner_id, key, value, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(owner_id, key) DO NOTHING`,
        [legacyId, s.key, s.value, s.updated_at || now]
      );
    }

    await db.run(
      'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
      ['002', 'multitenant_isolation', now]
    );
    console.log(`[db] Applied migration 002_multitenant_isolation (legacy owner id=${legacyId})`);
  }

  // Migration 003: Marketplace product catalogue, images, favourites, and RFQs
  const m003 = await db.get<{ version: string }>(
    "SELECT version FROM schema_migrations WHERE version = '003'"
  );
  if (!m003) {
    const now = new Date().toISOString();
    await db.exec(`
      CREATE TABLE IF NOT EXISTS products (
        id ${pk},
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
        created_at TEXT NOT NULL DEFAULT ${tsDefault},
        updated_at TEXT NOT NULL DEFAULT ${tsDefault}
      );

      CREATE INDEX IF NOT EXISTS idx_products_exporter ON products(exporter_id);
      CREATE INDEX IF NOT EXISTS idx_products_status ON products(status);
      CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
      CREATE INDEX IF NOT EXISTS idx_products_origin ON products(country_of_origin);

      CREATE TABLE IF NOT EXISTS product_images (
        id ${pk},
        product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        filename TEXT NOT NULL,
        original_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size INTEGER NOT NULL DEFAULT 0,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT ${tsDefault}
      );

      CREATE INDEX IF NOT EXISTS idx_product_images_product ON product_images(product_id);

      CREATE TABLE IF NOT EXISTS product_favourites (
        id ${pk},
        buyer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL DEFAULT ${tsDefault},
        UNIQUE(buyer_id, product_id)
      );

      CREATE INDEX IF NOT EXISTS idx_favourites_buyer ON product_favourites(buyer_id);

      CREATE TABLE IF NOT EXISTS rfqs (
        id ${pk},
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
        created_at TEXT NOT NULL DEFAULT ${tsDefault},
        updated_at TEXT NOT NULL DEFAULT ${tsDefault}
      );

      CREATE INDEX IF NOT EXISTS idx_rfqs_buyer ON rfqs(buyer_id);
      CREATE INDEX IF NOT EXISTS idx_rfqs_exporter ON rfqs(exporter_id);
      CREATE INDEX IF NOT EXISTS idx_rfqs_product ON rfqs(product_id);
    `);

    await db.run(
      'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
      ['003', 'marketplace_products_and_rfqs', now]
    );
    console.log('[db] Applied migration 003_marketplace_products_and_rfqs');
  }

  // Migration 004: Discovery history, lead provenance, and nullable/partial-unique lead emails
  const m004 = await db.get<{ version: string }>(
    "SELECT version FROM schema_migrations WHERE version = '004'"
  );
  if (!m004) {
    const now = new Date().toISOString();
    if (isPg) {
      await db.exec(`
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
      `);
    } else {
      const leadCols = await db.query<{ name: string }>('PRAGMA table_info(leads)');
      if (!leadCols.some((c) => c.name === 'provenance')) {
        // Safely rebuild leads table to replace UNIQUE(owner_id, email) with partial unique index (email != '')
        await db.exec('PRAGMA foreign_keys = OFF;');
        try {
          await db.exec(`
            BEGIN TRANSACTION;
            CREATE TABLE leads_v3 (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              buyer_name TEXT NOT NULL,
              company_name TEXT NOT NULL,
              designation TEXT NOT NULL DEFAULT '',
              country TEXT NOT NULL DEFAULT 'United States',
              state TEXT NOT NULL DEFAULT '',
              city TEXT NOT NULL DEFAULT '',
              website TEXT NOT NULL DEFAULT '',
              email TEXT NOT NULL DEFAULT '',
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
              provenance TEXT NOT NULL DEFAULT '',
              external_source TEXT NOT NULL DEFAULT '',
              external_id TEXT NOT NULL DEFAULT '',
              hs_code TEXT NOT NULL DEFAULT '',
              industry TEXT NOT NULL DEFAULT '',
              relevance_score INTEGER,
              relevance_explanation TEXT NOT NULL DEFAULT '',
              created_at TEXT NOT NULL DEFAULT (datetime('now')),
              updated_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
            INSERT INTO leads_v3 (
              id, owner_id, buyer_name, company_name, designation, country, state, city, website,
              email, phone, product_interest, lead_source, email_verification_status,
              email_verification_reason, email_verified_at, ai_classification, ai_confidence,
              ai_reasoning, ai_provider, ai_classified_at, outreach_status, notes, is_sample,
              provenance, created_at, updated_at
            )
            SELECT
              id, owner_id, buyer_name, company_name, designation, country, state, city, website,
              COALESCE(email, ''), phone, product_interest, lead_source, email_verification_status,
              email_verification_reason, email_verified_at, ai_classification, ai_confidence,
              ai_reasoning, ai_provider, ai_classified_at, outreach_status, notes, is_sample,
              CASE WHEN is_sample = 1 THEN 'sample_demo' ELSE 'manual' END,
              created_at, updated_at
            FROM leads;
            DROP TABLE leads;
            ALTER TABLE leads_v3 RENAME TO leads;
            CREATE INDEX IF NOT EXISTS idx_leads_owner ON leads(owner_id);
            CREATE INDEX IF NOT EXISTS idx_leads_country ON leads(country);
            CREATE INDEX IF NOT EXISTS idx_leads_product ON leads(product_interest);
            CREATE INDEX IF NOT EXISTS idx_leads_verification ON leads(email_verification_status);
            CREATE INDEX IF NOT EXISTS idx_leads_classification ON leads(ai_classification);
            CREATE INDEX IF NOT EXISTS idx_leads_outreach ON leads(outreach_status);
            CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_owner_email_nonempty
              ON leads(owner_id, LOWER(email)) WHERE email != '';
            CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_owner_external
              ON leads(owner_id, external_source, external_id)
              WHERE external_source != '' AND external_id != '';
            COMMIT;
          `);
        } catch (err) {
          await db.exec('ROLLBACK;').catch(() => {});
          throw err;
        } finally {
          await db.exec('PRAGMA foreign_keys = ON;');
        }
      }

      const prodCols = await db.query<{ name: string }>('PRAGMA table_info(products)');
      if (!prodCols.some((c) => c.name === 'hs_code')) {
        await db.exec("ALTER TABLE products ADD COLUMN hs_code TEXT NOT NULL DEFAULT '';");
      }
    }

    await db.exec(`
      CREATE TABLE IF NOT EXISTS discovery_searches (
        id ${pk},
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
        created_at TEXT NOT NULL DEFAULT ${tsDefault}
      );

      CREATE INDEX IF NOT EXISTS idx_disc_searches_owner ON discovery_searches(owner_id);

      CREATE TABLE IF NOT EXISTS discovery_results (
        id ${pk},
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
        created_at TEXT NOT NULL DEFAULT ${tsDefault}
      );

      CREATE INDEX IF NOT EXISTS idx_disc_results_search ON discovery_results(search_id);
      CREATE INDEX IF NOT EXISTS idx_disc_results_owner ON discovery_results(owner_id);
    `);

    await db.run(
      'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
      ['004', 'discovery_history_and_lead_provenance', now]
    );
    console.log('[db] Applied migration 004_discovery_history_and_lead_provenance');
  }

  // Migration 005: Official trade intelligence cache
  const m005 = await db.get<{ version: string }>(
    "SELECT version FROM schema_migrations WHERE version = '005'"
  );
  if (!m005) {
    const now = new Date().toISOString();
    await db.exec(`
      CREATE TABLE IF NOT EXISTS trade_intel_cache (
        id ${pk},
        provider TEXT NOT NULL,
        cache_key TEXT NOT NULL UNIQUE,
        hs_code TEXT NOT NULL DEFAULT '',
        reporter_code TEXT NOT NULL DEFAULT '',
        partner_code TEXT NOT NULL DEFAULT '',
        period TEXT NOT NULL DEFAULT '',
        flow TEXT NOT NULL DEFAULT 'M',
        payload_json TEXT NOT NULL,
        fetched_at TEXT NOT NULL DEFAULT ${tsDefault},
        expires_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_trade_cache_key ON trade_intel_cache(cache_key);
      CREATE INDEX IF NOT EXISTS idx_trade_cache_expires ON trade_intel_cache(expires_at);
    `);

    await db.run(
      'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
      ['005', 'trade_intelligence_cache', now]
    );
    console.log('[db] Applied migration 005_trade_intelligence_cache');
  }

  // Migration 006: Account email verification, password reset tokens, and in-app notifications
  // Strictly additive — never rebuilds or drops existing tables or resets user data.
  const m006 = await db.get<{ version: string }>(
    "SELECT version FROM schema_migrations WHERE version = '006'"
  );
  if (!m006) {
    const now = new Date().toISOString();
    if (isPg) {
      await db.exec(`
        ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at TEXT;
      `);
    } else {
      const userCols = await db.query<{ name: string }>('PRAGMA table_info(users)');
      if (!userCols.some((c) => c.name === 'email_verified')) {
        await db.exec('ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0;');
      }
      if (!userCols.some((c) => c.name === 'email_verified_at')) {
        await db.exec('ALTER TABLE users ADD COLUMN email_verified_at TEXT;');
      }
    }

    await db.exec(`
      CREATE TABLE IF NOT EXISTS email_verification_tokens (
        id ${pk},
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at TEXT NOT NULL,
        used_at TEXT,
        created_at TEXT NOT NULL DEFAULT ${tsDefault}
      );
      CREATE INDEX IF NOT EXISTS idx_email_ver_user ON email_verification_tokens(user_id);

      CREATE TABLE IF NOT EXISTS password_reset_tokens (
        id ${pk},
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at TEXT NOT NULL,
        used_at TEXT,
        created_at TEXT NOT NULL DEFAULT ${tsDefault}
      );
      CREATE INDEX IF NOT EXISTS idx_pw_reset_user ON password_reset_tokens(user_id);

      CREATE TABLE IF NOT EXISTS notifications (
        id ${pk},
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        type TEXT NOT NULL,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        link_path TEXT NOT NULL DEFAULT '',
        entity_type TEXT NOT NULL DEFAULT '',
        entity_id INTEGER,
        is_read INTEGER NOT NULL DEFAULT 0,
        read_at TEXT,
        created_at TEXT NOT NULL DEFAULT ${tsDefault}
      );
      CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, is_read, created_at);
    `);

    await db.run(
      'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
      ['006', 'account_verification_password_reset_notifications', now]
    );
    console.log('[db] Applied migration 006_account_verification_password_reset_notifications');
  }

  // Migration 007: Video-based CRM upgrade (manual research, lead activities, templates, suppression, follow-ups)
  // Strictly additive — never rebuilds or drops existing tables or resets user data.
  const m007 = await db.get<{ version: string }>(
    "SELECT version FROM schema_migrations WHERE version = '007'"
  );
  if (!m007) {
    const now = new Date().toISOString();
    if (isPg) {
      await db.exec(`
        ALTER TABLE leads ADD COLUMN IF NOT EXISTS follow_up_date TEXT;
        ALTER TABLE leads ADD COLUMN IF NOT EXISTS source_url TEXT NOT NULL DEFAULT '';
        ALTER TABLE leads ADD COLUMN IF NOT EXISTS ai_next_action TEXT NOT NULL DEFAULT '';
        ALTER TABLE leads ADD COLUMN IF NOT EXISTS product_id INTEGER REFERENCES products(id) ON DELETE SET NULL;
        ALTER TABLE leads ADD COLUMN IF NOT EXISTS buyer_type TEXT NOT NULL DEFAULT '';
        ALTER TABLE outreach_emails ADD COLUMN IF NOT EXISTS follow_up_at TEXT;
        ALTER TABLE outreach_emails ADD COLUMN IF NOT EXISTS approved_at TEXT;
        ALTER TABLE outreach_emails ADD COLUMN IF NOT EXISTS product_id INTEGER REFERENCES products(id) ON DELETE SET NULL;
      `);
    } else {
      const leadCols = await db.query<{ name: string }>('PRAGMA table_info(leads)');
      const leadColNames = new Set(leadCols.map((c) => c.name));
      if (!leadColNames.has('follow_up_date')) {
        await db.exec('ALTER TABLE leads ADD COLUMN follow_up_date TEXT;');
      }
      if (!leadColNames.has('source_url')) {
        await db.exec("ALTER TABLE leads ADD COLUMN source_url TEXT NOT NULL DEFAULT '';");
      }
      if (!leadColNames.has('ai_next_action')) {
        await db.exec("ALTER TABLE leads ADD COLUMN ai_next_action TEXT NOT NULL DEFAULT '';");
      }
      if (!leadColNames.has('product_id')) {
        await db.exec('ALTER TABLE leads ADD COLUMN product_id INTEGER REFERENCES products(id) ON DELETE SET NULL;');
      }
      if (!leadColNames.has('buyer_type')) {
        await db.exec("ALTER TABLE leads ADD COLUMN buyer_type TEXT NOT NULL DEFAULT '';");
      }

      const emailCols = await db.query<{ name: string }>('PRAGMA table_info(outreach_emails)');
      const emailColNames = new Set(emailCols.map((c) => c.name));
      if (!emailColNames.has('follow_up_at')) {
        await db.exec('ALTER TABLE outreach_emails ADD COLUMN follow_up_at TEXT;');
      }
      if (!emailColNames.has('approved_at')) {
        await db.exec('ALTER TABLE outreach_emails ADD COLUMN approved_at TEXT;');
      }
      if (!emailColNames.has('product_id')) {
        await db.exec('ALTER TABLE outreach_emails ADD COLUMN product_id INTEGER REFERENCES products(id) ON DELETE SET NULL;');
      }
    }

    await db.exec(`
      CREATE INDEX IF NOT EXISTS idx_leads_follow_up ON leads(owner_id, follow_up_date);
      CREATE INDEX IF NOT EXISTS idx_leads_product_id ON leads(owner_id, product_id);

      CREATE TABLE IF NOT EXISTS manual_research (
        id ${pk},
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
        created_at TEXT NOT NULL DEFAULT ${tsDefault},
        updated_at TEXT NOT NULL DEFAULT ${tsDefault}
      );
      CREATE INDEX IF NOT EXISTS idx_manual_research_owner ON manual_research(owner_id, created_at);

      CREATE TABLE IF NOT EXISTS lead_activities (
        id ${pk},
        lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
        owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        type TEXT NOT NULL,
        summary TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT ${tsDefault}
      );
      CREATE INDEX IF NOT EXISTS idx_lead_activities_lead ON lead_activities(owner_id, lead_id, created_at);

      CREATE TABLE IF NOT EXISTS email_templates (
        id ${pk},
        owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
        name TEXT NOT NULL,
        subject TEXT NOT NULL,
        body TEXT NOT NULL,
        attach_product_pdf INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT ${tsDefault},
        updated_at TEXT NOT NULL DEFAULT ${tsDefault}
      );
      CREATE INDEX IF NOT EXISTS idx_email_templates_owner ON email_templates(owner_id);

      CREATE TABLE IF NOT EXISTS suppressed_emails (
        id ${pk},
        owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        email TEXT NOT NULL,
        reason TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT ${tsDefault},
        UNIQUE(owner_id, email)
      );
      CREATE INDEX IF NOT EXISTS idx_suppressed_emails_owner ON suppressed_emails(owner_id);
    `);

    await db.run(
      'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
      ['007', 'video_crm_upgrade', now]
    );
    console.log('[db] Applied migration 007_video_crm_upgrade');
  }

  // Migration 008: RFQ workspace upgrade (structured quote fields, read state, status/response history)
  // Strictly additive — never rebuilds or alters existing rfqs rows or the existing status CHECK constraint.
  const m008 = await db.get<{ version: string }>(
    "SELECT version FROM schema_migrations WHERE version = '008'"
  );
  if (!m008) {
    const now = new Date().toISOString();
    if (isPg) {
      await db.exec(`
        ALTER TABLE rfqs ADD COLUMN IF NOT EXISTS quoted_price_unit TEXT NOT NULL DEFAULT '';
        ALTER TABLE rfqs ADD COLUMN IF NOT EXISTS quoted_moq TEXT NOT NULL DEFAULT '';
        ALTER TABLE rfqs ADD COLUMN IF NOT EXISTS estimated_delivery TEXT NOT NULL DEFAULT '';
        ALTER TABLE rfqs ADD COLUMN IF NOT EXISTS additional_terms TEXT NOT NULL DEFAULT '';
        ALTER TABLE rfqs ADD COLUMN IF NOT EXISTS exporter_read_at TEXT;
      `);
    } else {
      const rfqCols = await db.query<{ name: string }>('PRAGMA table_info(rfqs)');
      const names = new Set(rfqCols.map((c) => c.name));
      if (!names.has('quoted_price_unit')) {
        await db.exec("ALTER TABLE rfqs ADD COLUMN quoted_price_unit TEXT NOT NULL DEFAULT '';");
      }
      if (!names.has('quoted_moq')) {
        await db.exec("ALTER TABLE rfqs ADD COLUMN quoted_moq TEXT NOT NULL DEFAULT '';");
      }
      if (!names.has('estimated_delivery')) {
        await db.exec("ALTER TABLE rfqs ADD COLUMN estimated_delivery TEXT NOT NULL DEFAULT '';");
      }
      if (!names.has('additional_terms')) {
        await db.exec("ALTER TABLE rfqs ADD COLUMN additional_terms TEXT NOT NULL DEFAULT '';");
      }
      if (!names.has('exporter_read_at')) {
        await db.exec('ALTER TABLE rfqs ADD COLUMN exporter_read_at TEXT;');
      }
    }

    await db.exec(`
      CREATE TABLE IF NOT EXISTS rfq_events (
        id ${pk},
        rfq_id INTEGER NOT NULL REFERENCES rfqs(id) ON DELETE CASCADE,
        actor_role TEXT NOT NULL,
        event_type TEXT NOT NULL,
        status TEXT NOT NULL,
        summary TEXT NOT NULL,
        response_body TEXT NOT NULL DEFAULT '',
        quoted_unit_price REAL,
        quoted_currency TEXT NOT NULL DEFAULT '',
        quoted_price_unit TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT ${tsDefault}
      );
      CREATE INDEX IF NOT EXISTS idx_rfq_events_rfq ON rfq_events(rfq_id, created_at);
    `);

    await db.run(
      'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
      ['008', 'rfq_workspace_upgrade', now]
    );
    console.log('[db] Applied migration 008_rfq_workspace_upgrade');
  }

  // Migration 009: Product catalogue upgrade (optional commercial & production fields)
  // Strictly additive — never rebuilds or alters existing product rows.
  const m009 = await db.get<{ version: string }>(
    "SELECT version FROM schema_migrations WHERE version = '009'"
  );
  if (!m009) {
    const now = new Date().toISOString();
    if (isPg) {
      await db.exec(`
        ALTER TABLE products ADD COLUMN IF NOT EXISTS price_range TEXT NOT NULL DEFAULT '';
        ALTER TABLE products ADD COLUMN IF NOT EXISTS payment_terms TEXT NOT NULL DEFAULT '';
        ALTER TABLE products ADD COLUMN IF NOT EXISTS capacity_unit TEXT NOT NULL DEFAULT '';
        ALTER TABLE products ADD COLUMN IF NOT EXISTS lead_time TEXT NOT NULL DEFAULT '';
      `);
    } else {
      const prodCols = await db.query<{ name: string }>('PRAGMA table_info(products)');
      const names = new Set(prodCols.map((c) => c.name));
      if (!names.has('price_range')) {
        await db.exec("ALTER TABLE products ADD COLUMN price_range TEXT NOT NULL DEFAULT '';");
      }
      if (!names.has('payment_terms')) {
        await db.exec("ALTER TABLE products ADD COLUMN payment_terms TEXT NOT NULL DEFAULT '';");
      }
      if (!names.has('capacity_unit')) {
        await db.exec("ALTER TABLE products ADD COLUMN capacity_unit TEXT NOT NULL DEFAULT '';");
      }
      if (!names.has('lead_time')) {
        await db.exec("ALTER TABLE products ADD COLUMN lead_time TEXT NOT NULL DEFAULT '';");
      }
    }

    await db.run(
      'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
      ['009', 'product_catalogue_fields', now]
    );
    console.log('[db] Applied migration 009_product_catalogue_fields');
  }
}
