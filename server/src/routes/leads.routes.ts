import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/index.js';
import { combinedRateLimit } from '../middleware/auth.middleware.js';
import { getGooglePlaceDetails } from '../services/discoveryProviders.service.js';
import { logLeadActivity } from '../services/activity.helper.js';
import {
  AI_CLASSIFICATIONS,
  EMAIL_VERIFICATION_STATUSES,
  OUTREACH_STATUSES,
  type LeadRow,
} from '../types.js';

const router = Router();

const leadInputSchema = z.object({
  buyer_name: z.string().trim().min(1, 'Buyer name is required').max(150),
  company_name: z.string().trim().min(1, 'Company name is required').max(200),
  designation: z.string().trim().max(150).optional().default(''),
  country: z.string().trim().min(1, 'Country is required').max(100),
  state: z.string().trim().max(100).optional().default(''),
  city: z.string().trim().max(100).optional().default(''),
  website: z
    .string()
    .trim()
    .max(300)
    .refine((v) => v === '' || /^https?:\/\/.+/i.test(v), {
      message: 'Website must start with http:// or https://',
    })
    .optional()
    .default(''),
  email: z
    .string()
    .trim()
    .max(200)
    .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), {
      message: 'Valid email address is required (or leave blank if unavailable)',
    })
    .optional()
    .default(''),
  phone: z.string().trim().max(60).optional().default(''),
  product_interest: z.string().trim().min(1, 'Product interest is required').max(120),
  lead_source: z.string().trim().max(120).optional().default('Manual Entry'),
  email_verification_status: z.enum(EMAIL_VERIFICATION_STATUSES).optional().default('Pending'),
  ai_classification: z.enum(AI_CLASSIFICATIONS).optional().default('Unclassified'),
  outreach_status: z.enum(OUTREACH_STATUSES).optional().default('New'),
  notes: z.string().trim().max(2000).optional().default(''),
  hs_code: z.string().trim().max(20).optional().default(''),
  industry: z.string().trim().max(150).optional().default(''),
  follow_up_date: z
    .string()
    .trim()
    .max(30)
    .refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}/.test(v), {
      message: 'Follow-up date must be in YYYY-MM-DD format',
    })
    .nullable()
    .optional()
    .transform((v) => (v && v.trim() ? v.trim().slice(0, 10) : null)),
  source_url: z
    .string()
    .trim()
    .max(500)
    .refine((v) => v === '' || /^https?:\/\/.+/i.test(v), {
      message: 'Source URL must start with http:// or https://',
    })
    .optional()
    .default(''),
  product_id: z.number().int().positive().nullable().optional().default(null),
  buyer_type: z.string().trim().max(80).optional().default(''),
  is_sample: z.boolean().optional().default(false),
});

const leadUpdateSchema = leadInputSchema.partial().extend({
  buyer_name: z.string().trim().max(150).optional(),
});

const SORTABLE_COLUMNS: Record<string, string> = {
  buyer_name: 'buyer_name',
  company_name: 'company_name',
  country: 'country',
  state: 'state',
  city: 'city',
  product_interest: 'product_interest',
  lead_source: 'lead_source',
  email_verification_status: 'email_verification_status',
  ai_classification: 'ai_classification',
  outreach_status: 'outreach_status',
  follow_up_date: 'follow_up_date',
  created_at: 'created_at',
  updated_at: 'updated_at',
};

router.get('/facets', async (req, res, next) => {
  try {
    const db = getDb();
    const ownerId = req.user!.id;
    const [countries, states, cities, categories, sources] = await Promise.all([
      db.query<{ v: string }>("SELECT DISTINCT country AS v FROM leads WHERE owner_id = ? AND country != '' ORDER BY v", [ownerId]),
      db.query<{ v: string }>("SELECT DISTINCT state AS v FROM leads WHERE owner_id = ? AND state != '' ORDER BY v", [ownerId]),
      db.query<{ v: string }>("SELECT DISTINCT city AS v FROM leads WHERE owner_id = ? AND city != '' ORDER BY v", [ownerId]),
      db.query<{ v: string }>("SELECT DISTINCT product_interest AS v FROM leads WHERE owner_id = ? AND product_interest != '' ORDER BY v", [ownerId]),
      db.query<{ v: string }>("SELECT DISTINCT lead_source AS v FROM leads WHERE owner_id = ? AND lead_source != '' ORDER BY v", [ownerId]),
    ]);
    res.json({
      countries: countries.map((r) => r.v),
      states: states.map((r) => r.v),
      cities: cities.map((r) => r.v),
      categories: categories.map((r) => r.v),
      sources: sources.map((r) => r.v),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/', async (req, res, next) => {
  try {
    const db = getDb();
    const q = String(req.query.q || '').trim().toLowerCase();
    const country = String(req.query.country || '').trim();
    const state = String(req.query.state || '').trim();
    const city = String(req.query.city || '').trim();
    const product = String(req.query.product_interest || '').trim();
    const source = String(req.query.lead_source || '').trim();
    const verification = String(req.query.email_verification_status || '').trim();
    const classification = String(req.query.ai_classification || '').trim();
    const outreach = String(req.query.outreach_status || '').trim();
    const recordType = String(req.query.record_type || '').trim(); // 'sample' | 'real'
    const followUpDue = req.query.follow_up_due === 'true' || req.query.follow_up_due === '1';
    const buyerType = String(req.query.buyer_type || '').trim();
    const productIdRaw = req.query.product_id ? Number(req.query.product_id) : null;

    const sortBy = SORTABLE_COLUMNS[String(req.query.sortBy || 'created_at')] || 'created_at';
    const sortDir = String(req.query.sortDir || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';

    const rawPage = Number(req.query.page);
    const rawLimit = Number(req.query.limit);
    const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
    const limit =
      Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(200, Math.floor(rawLimit)) : 10;
    const offset = (page - 1) * limit;

    const where: string[] = ['owner_id = ?'];
    const params: unknown[] = [req.user!.id];

    if (q) {
      where.push(
        '(LOWER(buyer_name) LIKE ? OR LOWER(company_name) LIKE ? OR LOWER(email) LIKE ? OR LOWER(city) LIKE ? OR LOWER(state) LIKE ? OR LOWER(designation) LIKE ?)'
      );
      const like = `%${q}%`;
      params.push(like, like, like, like, like, like);
    }
    if (country) {
      where.push('LOWER(country) = LOWER(?)');
      params.push(country);
    }
    if (state) {
      where.push('LOWER(state) LIKE LOWER(?)');
      params.push(`%${state}%`);
    }
    if (city) {
      where.push('LOWER(city) LIKE LOWER(?)');
      params.push(`%${city}%`);
    }
    if (product) {
      where.push('LOWER(product_interest) = LOWER(?)');
      params.push(product);
    }
    if (source) {
      where.push('LOWER(lead_source) = LOWER(?)');
      params.push(source);
    }
    if (verification) {
      where.push('email_verification_status = ?');
      params.push(verification);
    }
    if (classification) {
      where.push('ai_classification = ?');
      params.push(classification);
    }
    if (outreach) {
      where.push('outreach_status = ?');
      params.push(outreach);
    }
    if (recordType === 'sample') {
      where.push('is_sample = 1');
    } else if (recordType === 'real') {
      where.push('is_sample = 0');
    }
    if (followUpDue) {
      const today = new Date().toISOString().slice(0, 10);
      where.push("((follow_up_date IS NOT NULL AND follow_up_date != '' AND follow_up_date <= ?) OR outreach_status = 'Follow-up Pending')");
      params.push(today);
    }
    if (buyerType) {
      where.push('LOWER(buyer_type) = LOWER(?)');
      params.push(buyerType);
    }
    if (productIdRaw && Number.isInteger(productIdRaw) && productIdRaw > 0) {
      where.push('product_id = ?');
      params.push(productIdRaw);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const countRow = await db.get<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM leads ${whereSql}`,
      params
    );
    const total = Number(countRow?.cnt ?? 0);

    const items = await db.query<LeadRow>(
      `SELECT * FROM leads ${whereSql} ORDER BY ${sortBy} ${sortDir}, id DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    res.json({
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get(
  '/:id/place-details',
  combinedRateLimit('lead_place_details', { userMax: 60, ipMax: 120, windowMs: 60 * 60 * 1000 }),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid lead ID.' });
        return;
      }
      const db = getDb();
      const lead = await db.get<{ id: number; external_source: string; external_id: string }>(
        'SELECT id, external_source, external_id FROM leads WHERE id = ? AND owner_id = ?',
        [id, req.user!.id]
      );
      if (!lead) {
        res.status(404).json({ error: 'Lead not found.' });
        return;
      }
      if (lead.external_source !== 'google_places' || !lead.external_id) {
        res.status(400).json({ error: 'This lead does not have a linked Google Place ID.' });
        return;
      }
      const details = await getGooglePlaceDetails(lead.external_id);
      // Never cache or persist restricted Google Places display fields
      res.setHeader('Cache-Control', 'no-store');
      res.json(details);
    } catch (err) {
      next(err);
    }
  }
);

router.get('/:id', async (req, res, next) => {
  try {
    const db = getDb();
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid lead ID' });
      return;
    }
    const ownerId = req.user!.id;
    const lead = await db.get<LeadRow>('SELECT * FROM leads WHERE id = ? AND owner_id = ?', [
      id,
      ownerId,
    ]);
    if (!lead) {
      res.status(404).json({ error: 'Lead not found' });
      return;
    }
    const emails = await db.query(
      'SELECT * FROM outreach_emails WHERE lead_id = ? AND owner_id = ? ORDER BY created_at DESC',
      [id, ownerId]
    );
    const campaigns = await db.query(
      `SELECT c.id, c.name, c.status, cr.status AS recipient_status
       FROM campaign_recipients cr
       JOIN campaigns c ON c.id = cr.campaign_id
       WHERE cr.lead_id = ? AND c.owner_id = ?`,
      [id, ownerId]
    );
    const activities = await db.query(
      `SELECT id, type, summary, created_at
       FROM lead_activities
       WHERE lead_id = ? AND owner_id = ?
       ORDER BY created_at DESC, id DESC
       LIMIT 50`,
      [id, ownerId]
    );
    res.json({ ...lead, emails, campaigns, activities });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const parsed = leadInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Validation failed',
        issues: parsed.error.issues,
      });
      return;
    }
    const data = parsed.data;
    const db = getDb();
    const ownerId = req.user!.id;
    const now = new Date().toISOString();

    const normalizedEmail = (data.email || '').trim().toLowerCase();
    if (normalizedEmail) {
      const dup = await db.get<{ id: number }>(
        'SELECT id FROM leads WHERE owner_id = ? AND LOWER(email) = ?',
        [ownerId, normalizedEmail]
      );
      if (dup) {
        res.status(409).json({ error: `A lead with email "${data.email}" already exists.` });
        return;
      }
    }

    let validProductId: number | null = null;
    if (data.product_id) {
      const prod = await db.get<{ id: number }>(
        'SELECT id FROM products WHERE id = ? AND exporter_id = ?',
        [data.product_id, ownerId]
      );
      if (prod) validProductId = prod.id;
    }

    const result = await db.run(
      `INSERT INTO leads (
        owner_id, buyer_name, company_name, designation, country, state, city, website,
        email, phone, product_interest, lead_source, email_verification_status,
        ai_classification, outreach_status, notes, hs_code, industry,
        follow_up_date, source_url, product_id, buyer_type, provenance,
        is_sample, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        ownerId,
        data.buyer_name,
        data.company_name,
        data.designation,
        data.country,
        data.state,
        data.city,
        data.website,
        normalizedEmail,
        data.phone,
        data.product_interest,
        data.lead_source,
        normalizedEmail ? data.email_verification_status : 'Unknown',
        data.ai_classification,
        data.outreach_status,
        data.notes,
        data.hs_code,
        data.industry,
        data.follow_up_date ?? null,
        data.source_url,
        validProductId,
        data.buyer_type,
        data.is_sample ? 'sample_demo' : 'manual',
        data.is_sample ? 1 : 0,
        now,
        now,
      ]
    );

    const newLeadId = Number(result.lastInsertRowid);
    await logLeadActivity(db, ownerId, newLeadId, 'created', `Lead added via ${data.lead_source || 'Manual Entry'}.`);

    const created = await db.get<LeadRow>('SELECT * FROM leads WHERE id = ?', [newLeadId]);
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid lead ID' });
      return;
    }
    const parsed = leadUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Validation failed',
        issues: parsed.error.issues,
      });
      return;
    }
    const db = getDb();
    const ownerId = req.user!.id;
    const existing = await db.get<LeadRow>('SELECT * FROM leads WHERE id = ? AND owner_id = ?', [
      id,
      ownerId,
    ]);
    if (!existing) {
      res.status(404).json({ error: 'Lead not found' });
      return;
    }

    const data = parsed.data;
    if (
      data.email !== undefined &&
      data.email.trim() !== '' &&
      data.email.toLowerCase() !== (existing.email || '').toLowerCase()
    ) {
      const dup = await db.get<{ id: number }>(
        'SELECT id FROM leads WHERE owner_id = ? AND LOWER(email) = LOWER(?) AND id != ?',
        [ownerId, data.email, id]
      );
      if (dup) {
        res.status(409).json({ error: `Another lead already uses "${data.email}".` });
        return;
      }
    }

    const fields: string[] = [];
    const values: unknown[] = [];

    const assign = (col: string, val: unknown) => {
      fields.push(`${col} = ?`);
      values.push(val);
    };

    if (data.buyer_name !== undefined) assign('buyer_name', data.buyer_name);
    if (data.company_name !== undefined) assign('company_name', data.company_name);
    if (data.designation !== undefined) assign('designation', data.designation);
    if (data.country !== undefined) assign('country', data.country);
    if (data.state !== undefined) assign('state', data.state);
    if (data.city !== undefined) assign('city', data.city);
    if (data.website !== undefined) assign('website', data.website);
    if (data.email !== undefined) assign('email', data.email.toLowerCase());
    if (data.phone !== undefined) assign('phone', data.phone);
    if (data.product_interest !== undefined) assign('product_interest', data.product_interest);
    if (data.lead_source !== undefined) assign('lead_source', data.lead_source);
    if (
      data.email_verification_status !== undefined &&
      data.email_verification_status !== existing.email_verification_status
    ) {
      assign('email_verification_status', data.email_verification_status);
      assign('email_verification_reason', 'Manually updated via Lead Management');
      assign('email_verified_at', new Date().toISOString());
    }
    if (data.ai_classification !== undefined) {
      assign('ai_classification', data.ai_classification);
      assign('ai_provider', 'manual');
      assign('ai_classified_at', new Date().toISOString());
    }
    if (data.outreach_status !== undefined) assign('outreach_status', data.outreach_status);
    if (data.notes !== undefined) assign('notes', data.notes);
    if (data.hs_code !== undefined) assign('hs_code', data.hs_code);
    if (data.industry !== undefined) assign('industry', data.industry);
    if (data.follow_up_date !== undefined) assign('follow_up_date', data.follow_up_date ?? null);
    if (data.source_url !== undefined) assign('source_url', data.source_url);
    if (data.buyer_type !== undefined) assign('buyer_type', data.buyer_type);
    if (data.product_id !== undefined) {
      if (data.product_id === null) {
        assign('product_id', null);
      } else {
        const prod = await db.get<{ id: number }>(
          'SELECT id FROM products WHERE id = ? AND exporter_id = ?',
          [data.product_id, ownerId]
        );
        assign('product_id', prod ? prod.id : null);
      }
    }
    if (data.is_sample !== undefined) assign('is_sample', data.is_sample ? 1 : 0);

    assign('updated_at', new Date().toISOString());
    values.push(id, ownerId);

    await db.run(`UPDATE leads SET ${fields.join(', ')} WHERE id = ? AND owner_id = ?`, values);

    if (data.outreach_status !== undefined && data.outreach_status !== existing.outreach_status) {
      await logLeadActivity(
        db,
        ownerId,
        id,
        'stage_changed',
        `Stage changed from "${existing.outreach_status}" to "${data.outreach_status}".`
      );
    } else if (data.follow_up_date !== undefined && data.follow_up_date !== existing.follow_up_date) {
      await logLeadActivity(
        db,
        ownerId,
        id,
        'follow_up',
        data.follow_up_date
          ? `Follow-up scheduled for ${data.follow_up_date}.`
          : 'Follow-up date cleared.'
      );
    } else if (data.ai_classification !== undefined && data.ai_classification !== existing.ai_classification) {
      await logLeadActivity(
        db,
        ownerId,
        id,
        'classified',
        `Classification updated to "${data.ai_classification}" (manual).`
      );
    } else {
      await logLeadActivity(db, ownerId, id, 'updated', 'Lead details updated.');
    }

    const updated = await db.get<LeadRow>('SELECT * FROM leads WHERE id = ? AND owner_id = ?', [
      id,
      ownerId,
    ]);
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid lead ID' });
      return;
    }
    const db = getDb();
    const resDel = await db.run('DELETE FROM leads WHERE id = ? AND owner_id = ?', [
      id,
      req.user!.id,
    ]);
    if (resDel.changes === 0) {
      res.status(404).json({ error: 'Lead not found' });
      return;
    }
    res.json({ deleted: true, id });
  } catch (err) {
    next(err);
  }
});

router.post('/bulk-delete', async (req, res, next) => {
  try {
    const ids = Array.isArray(req.body?.ids)
      ? req.body.ids.map(Number).filter((n: number) => Number.isInteger(n))
      : [];
    if (ids.length === 0 || ids.length > 500) {
      res.status(400).json({ error: 'Provide between 1 and 500 valid lead IDs.' });
      return;
    }
    const db = getDb();
    const placeholders = ids.map(() => '?').join(',');
    const resDel = await db.run(
      `DELETE FROM leads WHERE owner_id = ? AND id IN (${placeholders})`,
      [req.user!.id, ...ids]
    );
    res.json({ deleted: resDel.changes });
  } catch (err) {
    next(err);
  }
});

export default router;
