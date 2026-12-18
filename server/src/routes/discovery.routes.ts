import { Router } from 'express';
import { z } from 'zod';
import { config, getExternalProviderStatus } from '../config.js';
import { getDb } from '../db/index.js';
import { combinedRateLimit } from '../middleware/auth.middleware.js';
import {
  matchProductToBuyers,
  suggestHsCodesWithGemini,
} from '../services/aiMatching.service.js';
import {
  enrichDomainWithHunter,
  purgeExpiredGooglePlacesResults,
  redactSecrets,
  searchGooglePlaces,
} from '../services/discoveryProviders.service.js';
import { verifyEmailAddress } from '../services/emailVerifier.service.js';
import { getAllSettings } from '../services/settings.helper.js';
import { parsePositiveId } from '../utils/helpers.js';
import type {
  DiscoveryResultRow,
  DiscoveryRow,
  DiscoverySearchRow,
  ProductRow,
} from '../types.js';

const router = Router();

function isResultExpired(row: Pick<DiscoveryResultRow, 'provider' | 'expires_at'>): boolean {
  if (row.provider !== 'google_places' || !row.expires_at) return false;
  return new Date(row.expires_at).getTime() <= Date.now();
}

const liveSearchSchema = z.object({
  query_product: z.string().trim().max(150).default(''),
  hs_code: z
    .string()
    .trim()
    .max(12)
    .transform((v) => v.replace(/[^0-9]/g, ''))
    .refine((v) => v === '' || (v.length >= 2 && v.length <= 6), {
      message: 'HS code must be 2 to 6 digits.',
    })
    .default(''),
  country: z.string().trim().max(100).default(''),
  state: z.string().trim().max(100).default(''),
  city: z.string().trim().max(100).default(''),
  industry: z.string().trim().max(120).default(''),
  maxResults: z.coerce.number().int().min(1).max(20).optional().default(15),
});

const suggestHsSchema = z.object({
  name: z.string().trim().min(2, 'Enter a product name (at least 2 characters).').max(200),
  category: z.string().trim().max(120).optional().default(''),
  description: z.string().trim().max(1000).optional().default(''),
});

const matchSchema = z.object({
  productId: z.coerce.number().int().positive('Select a product to match against.'),
  searchId: z.coerce.number().int().positive().optional(),
  resultIds: z.array(z.coerce.number().int().positive()).max(25).optional(),
  mode: z.enum(['gemini', 'rule-preview']).default('gemini'),
});

// ---------------------------------------------------------------------------
// Provider status
// ---------------------------------------------------------------------------
router.get('/providers', (_req, res) => {
  res.json({ providers: getExternalProviderStatus() });
});

// ---------------------------------------------------------------------------
// Live Buyer Discovery (Google Places API New)
// ---------------------------------------------------------------------------
router.post(
  '/live-search',
  combinedRateLimit('live_discovery', { userMax: 30, ipMax: 60, windowMs: 60 * 60 * 1000 }),
  async (req, res, next) => {
    try {
      const parsed = liveSearchSchema.safeParse(req.body || {});
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid search parameters.' });
        return;
      }
      const params = parsed.data;
      if (!params.query_product && !params.industry && !params.country && !params.city) {
        res.status(400).json({
          error: 'Enter at least a product, industry, or target country/city to search.',
        });
        return;
      }

      const db = getDb();
      const ownerId = req.user!.id;
      const now = new Date().toISOString();

      let searchOutput: Awaited<ReturnType<typeof searchGooglePlaces>>;
      try {
        searchOutput = await searchGooglePlaces(params);
      } catch (err: unknown) {
        const svcErr = err as Error & { statusCode?: number; code?: string };
        // Do not clutter history when provider is simply not configured yet (412)
        if (svcErr.statusCode && svcErr.statusCode !== 412 && svcErr.statusCode !== 400) {
          await db.run(
            `INSERT INTO discovery_searches (
              owner_id, query_product, hs_code, country, state, city, industry,
              provider, result_count, status, error_message, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 'google_places', 0, 'error', ?, ?)`,
            [
              ownerId,
              params.query_product,
              params.hs_code,
              params.country,
              params.state,
              params.city,
              params.industry,
              redactSecrets(svcErr.message).slice(0, 400),
              now,
            ]
          );
        }
        next(err);
        return;
      }

      const insertSearch = await db.run(
        `INSERT INTO discovery_searches (
          owner_id, query_product, hs_code, country, state, city, industry,
          provider, result_count, status, error_message, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'google_places', ?, 'ok', '', ?)`,
        [
          ownerId,
          params.query_product,
          params.hs_code,
          params.country,
          params.state,
          params.city,
          params.industry,
          searchOutput.results.length,
          now,
        ]
      );
      const searchId = insertSearch.lastInsertRowid!;

      // Check existing saved leads for this exporter to annotate saved_lead_id immediately
      const existingExt = await db.query<{ id: number; external_id: string }>(
        "SELECT id, external_id FROM leads WHERE owner_id = ? AND external_source = 'google_places' AND external_id != ''",
        [ownerId]
      );
      const extMap = new Map(existingExt.map((r) => [r.external_id, r.id]));

      for (const item of searchOutput.results) {
        const savedLeadId = extMap.get(item.external_id) ?? null;
        await db.run(
          `INSERT INTO discovery_results (
            search_id, owner_id, provider, external_id, company_name, industry,
            country, state, city, address, website, phone, email, email_provenance,
            source_url, business_status, provenance, saved_lead_id, expires_at, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            searchId,
            ownerId,
            item.provider,
            item.external_id,
            item.company_name,
            item.industry,
            item.country,
            item.state,
            item.city,
            item.address,
            item.website,
            item.phone,
            item.email,
            item.email_provenance,
            item.source_url,
            item.business_status,
            item.provenance,
            savedLeadId,
            item.expires_at,
            now,
          ]
        );
      }

      const [search, results] = await Promise.all([
        db.get<DiscoverySearchRow>('SELECT * FROM discovery_searches WHERE id = ? AND owner_id = ?', [
          searchId,
          ownerId,
        ]),
        db.query<DiscoveryResultRow>(
          'SELECT * FROM discovery_results WHERE search_id = ? AND owner_id = ? ORDER BY id ASC',
          [searchId, ownerId]
        ),
      ]);

      res.status(201).json({
        search,
        textQuery: searchOutput.textQuery,
        results,
        notice:
          'Results retrieved live from Google Maps (Google Places API New) and cached temporarily for 24 hours. Saving a result stores only the Google place_id and your own search metadata per Google Maps Platform terms — restricted business fields are never permanently saved.',
      });
    } catch (err) {
      next(err);
    }
  }
);

// ---------------------------------------------------------------------------
// Exporter-specific Discovery History
// ---------------------------------------------------------------------------
router.get('/history', async (req, res, next) => {
  try {
    const db = getDb();
    const ownerId = req.user!.id;
    await purgeExpiredGooglePlacesResults(db, ownerId);
    const limit = Math.max(1, Math.min(100, Number(req.query.limit || 50)));
    const items = await db.query<DiscoverySearchRow & { active_result_count: number }>(
      `SELECT s.*,
        (SELECT COUNT(*) FROM discovery_results r WHERE r.search_id = s.id AND r.owner_id = s.owner_id) AS active_result_count
       FROM discovery_searches s
       WHERE s.owner_id = ?
       ORDER BY s.created_at DESC, s.id DESC
       LIMIT ?`,
      [ownerId, limit]
    );
    const enriched = items.map((s) => {
      const active = Number(s.active_result_count ?? 0);
      return {
        ...s,
        active_result_count: active,
        is_expired: s.provider === 'google_places' && s.status === 'ok' && s.result_count > 0 && active === 0,
      };
    });
    res.json({ items: enriched, total: enriched.length });
  } catch (err) {
    next(err);
  }
});

router.get('/history/:id', async (req, res, next) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid search ID.' });
      return;
    }
    const db = getDb();
    const ownerId = req.user!.id;
    const purgedCount = await purgeExpiredGooglePlacesResults(db, ownerId);
    const search = await db.get<DiscoverySearchRow>(
      'SELECT * FROM discovery_searches WHERE id = ? AND owner_id = ?',
      [id, ownerId]
    );
    if (!search) {
      res.status(404).json({ error: 'Discovery search not found.' });
      return;
    }
    const results = await db.query<DiscoveryResultRow>(
      'SELECT * FROM discovery_results WHERE search_id = ? AND owner_id = ? ORDER BY COALESCE(ai_score, -1) DESC, id ASC',
      [id, ownerId]
    );
    const expired =
      search.provider === 'google_places' &&
      search.status === 'ok' &&
      search.result_count > 0 &&
      results.length === 0;
    const expiredCount = Math.max(0, search.result_count - results.length);
    res.json({
      search,
      results,
      expired,
      expiredCount: purgedCount > 0 ? Math.max(expiredCount, 1) : expiredCount,
      expiryNotice: expired
        ? 'Cached Google Places results expired after 24 hours and were purged per Google Maps Platform terms. Re-run this search to fetch fresh live results.'
        : undefined,
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/history/:id', async (req, res, next) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid search ID.' });
      return;
    }
    const db = getDb();
    const del = await db.run(
      'DELETE FROM discovery_searches WHERE id = ? AND owner_id = ?',
      [id, req.user!.id]
    );
    if (del.changes === 0) {
      res.status(404).json({ error: 'Discovery search not found.' });
      return;
    }
    res.json({ deleted: true, id });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// Opt-in single-company Hunter.io email enrichment
// ---------------------------------------------------------------------------
router.post(
  '/results/:id/enrich-email',
  combinedRateLimit('hunter_enrich', { userMax: 20, ipMax: 40, windowMs: 60 * 60 * 1000 }),
  async (req, res, next) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) {
        res.status(400).json({ error: 'Invalid result ID.' });
        return;
      }
      const db = getDb();
      const ownerId = req.user!.id;
      const row = await db.get<DiscoveryResultRow>(
        'SELECT * FROM discovery_results WHERE id = ? AND owner_id = ?',
        [id, ownerId]
      );
      if (!row) {
        res.status(404).json({ error: 'Discovery result not found.' });
        return;
      }
      if (isResultExpired(row)) {
        await purgeExpiredGooglePlacesResults(db, ownerId);
        res.status(410).json({
          code: 'GOOGLE_PLACES_EXPIRED',
          error:
            'This cached Google Places result expired after 24 hours per Google Maps Platform terms. Please re-run the search.',
        });
        return;
      }
      if (!row.website) {
        res.status(400).json({ error: 'This company has no website URL to enrich.' });
        return;
      }

      const hunter = await enrichDomainWithHunter(row.website);
      if (!hunter.found) {
        res.json({ enriched: false, hunter, result: row });
        return;
      }

      const verification = await verifyEmailAddress(hunter.email);
      const nextProvenance =
        verification.status === 'Verified' ? 'mx_verified' : 'unverified_external';
      const emailProv =
        verification.status === 'Verified'
          ? 'hunter:mx_verified'
          : `hunter:${verification.status.toLowerCase()}`;

      await db.run(
        `UPDATE discovery_results
         SET email = ?, email_provenance = ?, provenance = ?
         WHERE id = ? AND owner_id = ?`,
        [hunter.email, emailProv, nextProvenance, id, ownerId]
      );

      // If this result is already saved as a lead without an email, offer to fill it only if no conflict
      if (row.saved_lead_id) {
        const lead = await db.get<{ id: number; email: string }>(
          'SELECT id, email FROM leads WHERE id = ? AND owner_id = ?',
          [row.saved_lead_id, ownerId]
        );
        if (lead && !lead.email) {
          const dup = await db.get<{ id: number }>(
            'SELECT id FROM leads WHERE owner_id = ? AND LOWER(email) = LOWER(?) AND id != ?',
            [ownerId, hunter.email, lead.id]
          );
          if (!dup) {
            await db.run(
              `UPDATE leads
               SET email = ?, email_verification_status = ?, email_verification_reason = ?,
                   email_verified_at = ?, provenance = ?, updated_at = ?
               WHERE id = ? AND owner_id = ?`,
              [
                hunter.email,
                verification.status,
                `Hunter.io enrichment + ${verification.reason}`,
                verification.checkedAt,
                nextProvenance,
                new Date().toISOString(),
                lead.id,
                ownerId,
              ]
            );
          }
        }
      }

      const updated = await db.get<DiscoveryResultRow>(
        'SELECT * FROM discovery_results WHERE id = ? AND owner_id = ?',
        [id, ownerId]
      );
      res.json({ enriched: true, hunter, verification, result: updated });
    } catch (err) {
      next(err);
    }
  }
);

// ---------------------------------------------------------------------------
// Save live discovery results to Exporter Leads (allows blank email!)
// ---------------------------------------------------------------------------
type DiscoveryResultWithSearch = DiscoveryResultRow & {
  search_product: string;
  search_hs: string;
  search_country: string;
  search_state: string;
  search_city: string;
  search_industry: string;
};

/**
 * Converts a temporary discovery result into the fields we are allowed to store in `leads`.
 * For Google Places results, we do NOT permanently store restricted fields (name, address,
 * phone, website, or Google-parsed location/category) — only the place_id and the exporter's
 * own search query metadata, plus any Hunter.io email if enriched.
 */
function buildLeadFieldsFromResult(r: DiscoveryResultWithSearch, email: string) {
  const isMxVerified =
    r.email_provenance === 'hunter:mx_verified' || r.email_provenance === 'hunter:verified';

  let emailStatus = 'Pending';
  let emailReason = 'Pending verification';
  if (!email) {
    emailStatus = 'Unknown';
    emailReason = 'No email address provided by discovery source.';
  } else if (isMxVerified) {
    emailStatus = 'Verified';
    emailReason =
      'Enriched via Hunter.io; valid syntax and active domain MX records (mailbox existence not verified via SMTP).';
  } else if (r.email_provenance === 'hunter:invalid') {
    emailStatus = 'Invalid';
    emailReason = 'Enriched via Hunter.io (invalid)';
  } else if (r.email_provenance.startsWith('hunter:')) {
    emailReason = `Enriched via Hunter.io (${r.email_provenance.replace('hunter:', '')})`;
  }

  if (r.provider === 'google_places') {
    const shortId = r.external_id.length > 16 ? `${r.external_id.slice(0, 16)}…` : r.external_id;
    const provenance = email && isMxVerified ? 'mx_verified' : 'google_places_ref';
    const notes =
      `Google Places reference (place_id: ${r.external_id}). ` +
      'Per Google Maps Platform terms, restricted business fields (name, address, phone, website) are not stored permanently. ' +
      'Use "Load Live Details (Google Maps)" in the lead drawer or manually enter your own verified details.';

    return {
      companyName: `Google Places Ref (${shortId})`,
      country: r.search_country || 'Unspecified',
      state: r.search_state || '',
      city: r.search_city || '',
      website: '',
      phone: '',
      industry: r.search_industry || '',
      leadSource: 'Google Places Discovery',
      provenance,
      notes,
      emailStatus,
      emailReason,
    };
  }

  const noteParts: string[] = [];
  if (r.address) noteParts.push(`Address: ${r.address}`);
  if (r.source_url) noteParts.push(`Source: ${r.source_url}`);
  if (r.business_status) noteParts.push(`Status: ${r.business_status}`);

  return {
    companyName: r.company_name,
    country: r.country || 'Unknown',
    state: r.state || '',
    city: r.city || '',
    website: r.website || '',
    phone: r.phone || '',
    industry: r.industry || '',
    leadSource: r.provider,
    provenance: r.provenance || 'unverified_external',
    notes: noteParts.join(' | '),
    emailStatus,
    emailReason,
  };
}

async function saveDiscoveryResultsToLeads(ownerId: number, resultIds: number[]) {
  const db = getDb();
  const placeholders = resultIds.map(() => '?').join(',');
  const rawRows = await db.query<DiscoveryResultWithSearch>(
    `SELECT r.*,
       s.query_product AS search_product,
       s.hs_code AS search_hs,
       s.country AS search_country,
       s.state AS search_state,
       s.city AS search_city,
       s.industry AS search_industry
     FROM discovery_results r
     JOIN discovery_searches s ON s.id = r.search_id AND s.owner_id = r.owner_id
     WHERE r.owner_id = ? AND r.id IN (${placeholders})`,
    [ownerId, ...resultIds]
  );

  const expiredRows = rawRows.filter((r) => isResultExpired(r));
  if (expiredRows.length > 0) {
    await purgeExpiredGooglePlacesResults(db, ownerId);
    if (expiredRows.length === rawRows.length) {
      return { found: rawRows.length, expired: expiredRows.length, saved: 0, skipped: 0, savedIds: [] as number[] };
    }
  }
  const rows = rawRows.filter((r) => !isResultExpired(r));

  let saved = 0;
  let skipped = 0;
  const savedIds: number[] = [];
  const now = new Date().toISOString();

  for (const r of rows) {
    // Dedup by external_source + external_id
    if (r.provider && r.external_id) {
      const extDup = await db.get<{ id: number }>(
        'SELECT id FROM leads WHERE owner_id = ? AND external_source = ? AND external_id = ?',
        [ownerId, r.provider, r.external_id]
      );
      if (extDup) {
        if (!r.saved_lead_id) {
          await db.run('UPDATE discovery_results SET saved_lead_id = ? WHERE id = ? AND owner_id = ?', [
            extDup.id,
            r.id,
            ownerId,
          ]);
        }
        skipped += 1;
        continue;
      }
    }

    // Dedup by non-empty email (only Hunter-enriched or non-Google sources supply email)
    const email = (r.email || '').trim().toLowerCase();
    if (email) {
      const emailDup = await db.get<{ id: number }>(
        'SELECT id FROM leads WHERE owner_id = ? AND LOWER(email) = LOWER(?)',
        [ownerId, email]
      );
      if (emailDup) {
        if (!r.saved_lead_id) {
          await db.run('UPDATE discovery_results SET saved_lead_id = ? WHERE id = ? AND owner_id = ?', [
            emailDup.id,
            r.id,
            ownerId,
          ]);
        }
        skipped += 1;
        continue;
      }
    }

    const fields = buildLeadFieldsFromResult(r, email);

    const ins = await db.run(
      `INSERT INTO leads (
        owner_id, buyer_name, company_name, designation, country, state, city, website,
        email, phone, product_interest, lead_source, email_verification_status,
        email_verification_reason, ai_classification, outreach_status, notes,
        is_sample, provenance, external_source, external_id, hs_code, industry,
        relevance_score, relevance_explanation, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Unclassified', 'New', ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        ownerId,
        '',
        fields.companyName,
        '',
        fields.country,
        fields.state,
        fields.city,
        fields.website,
        email,
        fields.phone,
        r.search_product || 'General Export Inquiry',
        fields.leadSource,
        fields.emailStatus,
        fields.emailReason,
        fields.notes,
        fields.provenance,
        r.provider,
        r.external_id,
        r.search_hs || '',
        fields.industry,
        r.ai_score,
        r.ai_explanation || '',
        now,
        now,
      ]
    );
    const leadId = ins.lastInsertRowid!;
    await db.run('UPDATE discovery_results SET saved_lead_id = ? WHERE id = ? AND owner_id = ?', [
      leadId,
      r.id,
      ownerId,
    ]);
    saved += 1;
    savedIds.push(leadId);
  }

  return {
    found: rawRows.length,
    expired: expiredRows.length,
    saved,
    skipped,
    savedIds,
    retentionNotice:
      'For Google Places results, only the place_id and your own search metadata are stored permanently per Google Maps Platform terms.',
  };
}

router.post('/results/save-leads', async (req, res, next) => {
  try {
    const ids = Array.isArray(req.body?.resultIds)
      ? req.body.resultIds.map(Number).filter((n: number) => Number.isInteger(n) && n > 0)
      : [];
    if (ids.length === 0 || ids.length > 100) {
      res.status(400).json({ error: 'Select between 1 and 100 discovery results to save.' });
      return;
    }
    const out = await saveDiscoveryResultsToLeads(req.user!.id, ids);
    if (out.found === 0) {
      res.status(404).json({ error: 'No matching discovery results found.' });
      return;
    }
    if (out.expired === out.found) {
      res.status(410).json({
        code: 'GOOGLE_PLACES_EXPIRED',
        error:
          'Selected Google Places result(s) expired after 24 hours per Google Maps Platform terms. Please re-run the search.',
      });
      return;
    }
    res.status(201).json(out);
  } catch (err) {
    next(err);
  }
});

router.post('/results/:id/save-lead', async (req, res, next) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid result ID.' });
      return;
    }
    const out = await saveDiscoveryResultsToLeads(req.user!.id, [id]);
    if (out.found === 0) {
      res.status(404).json({ error: 'Discovery result not found.' });
      return;
    }
    if (out.expired === out.found) {
      res.status(410).json({
        code: 'GOOGLE_PLACES_EXPIRED',
        error:
          'This cached Google Places result expired after 24 hours per Google Maps Platform terms. Please re-run the search.',
      });
      return;
    }
    res.status(out.saved > 0 ? 201 : 200).json(out);
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// AI HS Code Suggestion & AI Product-to-Buyer Matching
// ---------------------------------------------------------------------------
router.post(
  '/suggest-hs',
  combinedRateLimit('discovery_suggest_hs', { userMax: 30, ipMax: 60, windowMs: 60 * 60 * 1000 }),
  async (req, res, next) => {
  try {
    const parsed = suggestHsSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid product details.' });
      return;
    }
    const db = getDb();
    const s = await getAllSettings(db, req.user!.id);
    const out = await suggestHsCodesWithGemini({
      ...parsed.data,
      model: s.gemini_model || config.gemini.defaultModel,
    });
    res.json(out);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/match',
  combinedRateLimit('discovery_match', { userMax: 30, ipMax: 60, windowMs: 60 * 60 * 1000 }),
  async (req, res, next) => {
  try {
    const parsed = matchSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid match request.' });
      return;
    }
    const { productId, searchId, resultIds, mode } = parsed.data;
    const db = getDb();
    const ownerId = req.user!.id;

    const product = await db.get<ProductRow>(
      'SELECT * FROM products WHERE id = ? AND exporter_id = ?',
      [productId, ownerId]
    );
    if (!product) {
      res.status(404).json({ error: 'Selected product not found in your catalogue.' });
      return;
    }

    let candidates: DiscoveryResultRow[] = [];
    if (resultIds && resultIds.length > 0) {
      const ph = resultIds.map(() => '?').join(',');
      candidates = await db.query<DiscoveryResultRow>(
        `SELECT * FROM discovery_results WHERE owner_id = ? AND id IN (${ph}) ORDER BY id ASC LIMIT 25`,
        [ownerId, ...resultIds]
      );
    } else if (searchId) {
      candidates = await db.query<DiscoveryResultRow>(
        'SELECT * FROM discovery_results WHERE owner_id = ? AND search_id = ? ORDER BY id ASC LIMIT 25',
        [ownerId, searchId]
      );
    } else {
      res.status(400).json({ error: 'Provide either searchId or resultIds to match.' });
      return;
    }

    if (candidates.length === 0) {
      res.status(404).json({ error: 'No discovery results found to score.' });
      return;
    }

    const expiredCands = candidates.filter((c) => isResultExpired(c));
    if (expiredCands.length > 0) {
      await purgeExpiredGooglePlacesResults(db, ownerId);
      candidates = candidates.filter((c) => !isResultExpired(c));
      if (candidates.length === 0) {
        res.status(410).json({
          code: 'GOOGLE_PLACES_EXPIRED',
          error:
            'Cached Google Places results expired after 24 hours per Google Maps Platform terms. Please re-run the search before matching.',
        });
        return;
      }
    }

    const s = await getAllSettings(db, ownerId);
    const matches = await matchProductToBuyers({
      product,
      candidates,
      mode,
      model: s.gemini_model || config.gemini.defaultModel,
      temperature: Number(s.gemini_temperature || '0.2'),
    });

    for (const m of matches) {
      await db.run(
        `UPDATE discovery_results
         SET ai_score = ?, ai_explanation = ?, ai_provider = ?, matched_product_id = ?
         WHERE id = ? AND owner_id = ?`,
        [m.score, m.explanation, m.provider, product.id, m.resultId, ownerId]
      );
    }

    const updatedIds = candidates.map((c) => c.id);
    const ph = updatedIds.map(() => '?').join(',');
    const results = await db.query<DiscoveryResultRow>(
      `SELECT * FROM discovery_results WHERE owner_id = ? AND id IN (${ph}) ORDER BY COALESCE(ai_score, -1) DESC, id ASC`,
      [ownerId, ...updatedIds]
    );

    res.json({
      mode,
      product: { id: product.id, name: product.name, category: product.category, hs_code: product.hs_code || '' },
      matchedCount: matches.length,
      matches,
      results,
      disclaimer:
        mode === 'gemini'
          ? 'Scores and explanations are AI-generated recommendations grounded only in the retrieved company attributes. Review before outreach.'
          : 'Rule Preview (Non-AI): deterministic keyword and profile heuristic. Connect GEMINI_API_KEY for real AI matching.',
    });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// Legacy Sample Catalog (Demo) — clearly segregated from Live Discovery
// ---------------------------------------------------------------------------
router.get('/facets', async (_req, res, next) => {
  try {
    const db = getDb();
    const [categories, countries, states, sources] = await Promise.all([
      db.query<{ v: string }>('SELECT DISTINCT product_category AS v FROM discovery_catalog ORDER BY v'),
      db.query<{ v: string }>('SELECT DISTINCT country AS v FROM discovery_catalog ORDER BY v'),
      db.query<{ v: string }>('SELECT DISTINCT state AS v FROM discovery_catalog WHERE state != \'\' ORDER BY v'),
      db.query<{ v: string }>('SELECT DISTINCT lead_source AS v FROM discovery_catalog ORDER BY v'),
    ]);
    res.json({
      categories: categories.map((r) => r.v),
      countries: countries.map((r) => r.v),
      states: states.map((r) => r.v),
      sources: sources.map((r) => r.v),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/search', async (req, res, next) => {
  try {
    const db = getDb();
    const product_category = String(req.query.product_category || '').trim();
    const country = String(req.query.country || '').trim();
    const state = String(req.query.state || '').trim();
    const city = String(req.query.city || '').trim();
    const company_name = String(req.query.company_name || '').trim();
    const designation = String(req.query.designation || '').trim();
    const lead_source = String(req.query.lead_source || '').trim();

    const where: string[] = [];
    const params: unknown[] = [];

    if (product_category) {
      where.push('LOWER(product_category) LIKE LOWER(?)');
      params.push(`%${product_category}%`);
    }
    if (country) {
      where.push('LOWER(country) LIKE LOWER(?)');
      params.push(`%${country}%`);
    }
    if (state) {
      where.push('LOWER(state) LIKE LOWER(?)');
      params.push(`%${state}%`);
    }
    if (city) {
      where.push('LOWER(city) LIKE LOWER(?)');
      params.push(`%${city}%`);
    }
    if (company_name) {
      where.push('LOWER(company_name) LIKE LOWER(?)');
      params.push(`%${company_name}%`);
    }
    if (designation) {
      where.push('LOWER(designation) LIKE LOWER(?)');
      params.push(`%${designation}%`);
    }
    if (lead_source) {
      where.push('LOWER(lead_source) = LOWER(?)');
      params.push(lead_source);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const rows = await db.query<DiscoveryRow>(
      `SELECT * FROM discovery_catalog ${whereSql} ORDER BY company_name ASC`,
      params
    );

    const existingEmails = await db.query<{ email: string; id: number }>(
      "SELECT id, LOWER(email) AS email FROM leads WHERE owner_id = ? AND email != ''",
      [req.user!.id]
    );
    const emailMap = new Map(existingEmails.map((r) => [r.email, r.id]));

    const items = rows.map((row) => ({
      ...row,
      in_leads: emailMap.has(row.email.toLowerCase()),
      lead_id: emailMap.get(row.email.toLowerCase()) ?? null,
    }));

    res.json({
      items,
      total: items.length,
      notice:
        'Sample Catalog (Demo): synthetic buyer records using reserved .example domains. Use the Live Discovery tab (with GOOGLE_PLACES_API_KEY) to search real businesses.',
    });
  } catch (err) {
    next(err);
  }
});

router.post('/import', async (req, res, next) => {
  try {
    const ids = Array.isArray(req.body?.ids)
      ? req.body.ids.map(Number).filter((n: number) => Number.isInteger(n) && n > 0)
      : [];
    if (ids.length === 0 || ids.length > 200) {
      res.status(400).json({ error: 'Select between 1 and 200 buyers to import.' });
      return;
    }

    const db = getDb();
    const placeholders = ids.map(() => '?').join(',');
    const rows = await db.query<DiscoveryRow>(
      `SELECT * FROM discovery_catalog WHERE id IN (${placeholders})`,
      ids
    );

    const ownerId = req.user!.id;
    let imported = 0;
    let skipped = 0;
    const now = new Date().toISOString();

    for (const row of rows) {
      const exists = await db.get<{ id: number }>(
        'SELECT id FROM leads WHERE owner_id = ? AND LOWER(email) = LOWER(?)',
        [ownerId, row.email]
      );
      if (exists) {
        skipped += 1;
        continue;
      }

      await db.run(
        `INSERT INTO leads (
          owner_id, buyer_name, company_name, designation, country, state, city, website,
          email, phone, product_interest, lead_source, email_verification_status,
          email_verification_reason, ai_classification, outreach_status, notes,
          is_sample, provenance, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', 'Imported from sample discovery catalog', 'Unclassified', 'New', ?, ?, 'sample_demo', ?, ?)`,
        [
          ownerId,
          row.buyer_name,
          row.company_name,
          row.designation,
          row.country,
          row.state,
          row.city,
          row.website,
          row.email.toLowerCase(),
          row.phone,
          row.product_category,
          row.lead_source,
          row.description,
          row.is_sample,
          now,
          now,
        ]
      );
      imported += 1;
    }

    res.json({ imported, skipped });
  } catch (err) {
    next(err);
  }
});

export default router;
