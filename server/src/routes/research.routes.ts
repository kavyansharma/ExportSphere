import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/index.js';
import { logLeadActivity } from '../services/activity.helper.js';
import type { LeadRow, ManualResearchRow } from '../types.js';

const router = Router();

const optionalHttpUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v === '' || /^https?:\/\/.+/i.test(v), {
    message: 'URL must start with http:// or https://',
  })
  .optional()
  .default('');

const optionalEmail = z
  .string()
  .trim()
  .max(200)
  .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), {
    message: 'Enter a valid email address or leave blank',
  })
  .optional()
  .default('');

const researchSchema = z.object({
  company_name: z.string().trim().min(1, 'Company name is required').max(200),
  country: z.string().trim().min(1, 'Country is required').max(100),
  city: z.string().trim().max(100).optional().default(''),
  website: optionalHttpUrl,
  business_category: z.string().trim().max(150).optional().default(''),
  public_business_email: optionalEmail,
  public_business_phone: z.string().trim().max(60).optional().default(''),
  source_platform: z.string().trim().min(1, 'Source platform is required').max(120),
  original_source_url: optionalHttpUrl,
  research_notes: z.string().trim().max(3000).optional().default(''),
});

const researchUpdateSchema = researchSchema.partial();

router.get('/', async (req, res, next) => {
  try {
    const db = getDb();
    const ownerId = req.user!.id;
    const q = String(req.query.q || '').trim().toLowerCase();
    const platform = String(req.query.platform || '').trim();
    const country = String(req.query.country || '').trim();

    const where: string[] = ['owner_id = ?'];
    const params: unknown[] = [ownerId];

    if (q) {
      where.push(
        '(LOWER(company_name) LIKE ? OR LOWER(city) LIKE ? OR LOWER(business_category) LIKE ? OR LOWER(public_business_email) LIKE ? OR LOWER(research_notes) LIKE ?)'
      );
      const like = `%${q}%`;
      params.push(like, like, like, like, like);
    }
    if (platform) {
      where.push('LOWER(source_platform) = LOWER(?)');
      params.push(platform);
    }
    if (country) {
      where.push('LOWER(country) = LOWER(?)');
      params.push(country);
    }

    const items = await db.query<ManualResearchRow>(
      `SELECT * FROM manual_research WHERE ${where.join(' AND ')} ORDER BY updated_at DESC, id DESC`,
      params
    );
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const parsed = researchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Validation failed' });
      return;
    }
    const d = parsed.data;
    const db = getDb();
    const ownerId = req.user!.id;
    const now = new Date().toISOString();

    const result = await db.run(
      `INSERT INTO manual_research (
        owner_id, company_name, country, city, website, business_category,
        public_business_email, public_business_phone, source_platform,
        original_source_url, research_notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        ownerId,
        d.company_name,
        d.country,
        d.city,
        d.website,
        d.business_category,
        d.public_business_email.toLowerCase(),
        d.public_business_phone,
        d.source_platform,
        d.original_source_url,
        d.research_notes,
        now,
        now,
      ]
    );

    const created = await db.get<ManualResearchRow>(
      'SELECT * FROM manual_research WHERE id = ? AND owner_id = ?',
      [result.lastInsertRowid, ownerId]
    );
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid research record ID.' });
      return;
    }
    const parsed = researchUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Validation failed' });
      return;
    }

    const db = getDb();
    const ownerId = req.user!.id;
    const existing = await db.get<ManualResearchRow>(
      'SELECT * FROM manual_research WHERE id = ? AND owner_id = ?',
      [id, ownerId]
    );
    if (!existing) {
      res.status(404).json({ error: 'Research record not found.' });
      return;
    }

    const d = parsed.data;
    const fields: string[] = [];
    const values: unknown[] = [];
    const assign = (col: string, val: unknown) => {
      fields.push(`${col} = ?`);
      values.push(val);
    };

    if (d.company_name !== undefined) assign('company_name', d.company_name);
    if (d.country !== undefined) assign('country', d.country);
    if (d.city !== undefined) assign('city', d.city);
    if (d.website !== undefined) assign('website', d.website);
    if (d.business_category !== undefined) assign('business_category', d.business_category);
    if (d.public_business_email !== undefined) {
      assign('public_business_email', d.public_business_email.toLowerCase());
    }
    if (d.public_business_phone !== undefined) assign('public_business_phone', d.public_business_phone);
    if (d.source_platform !== undefined) assign('source_platform', d.source_platform);
    if (d.original_source_url !== undefined) assign('original_source_url', d.original_source_url);
    if (d.research_notes !== undefined) assign('research_notes', d.research_notes);

    assign('updated_at', new Date().toISOString());
    values.push(id, ownerId);

    await db.run(
      `UPDATE manual_research SET ${fields.join(', ')} WHERE id = ? AND owner_id = ?`,
      values
    );
    const updated = await db.get<ManualResearchRow>(
      'SELECT * FROM manual_research WHERE id = ? AND owner_id = ?',
      [id, ownerId]
    );
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid research record ID.' });
      return;
    }
    const db = getDb();
    const del = await db.run('DELETE FROM manual_research WHERE id = ? AND owner_id = ?', [
      id,
      req.user!.id,
    ]);
    if (del.changes === 0) {
      res.status(404).json({ error: 'Research record not found.' });
      return;
    }
    res.json({ deleted: true, id });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/save-lead', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid research record ID.' });
      return;
    }

    const db = getDb();
    const ownerId = req.user!.id;
    const record = await db.get<ManualResearchRow>(
      'SELECT * FROM manual_research WHERE id = ? AND owner_id = ?',
      [id, ownerId]
    );
    if (!record) {
      res.status(404).json({ error: 'Research record not found.' });
      return;
    }

    const normalizedEmail = (record.public_business_email || '').trim().toLowerCase();
    if (normalizedEmail) {
      const dupEmail = await db.get<{ id: number }>(
        'SELECT id FROM leads WHERE owner_id = ? AND LOWER(email) = ?',
        [ownerId, normalizedEmail]
      );
      if (dupEmail) {
        res.status(409).json({
          error: `A lead with email "${record.public_business_email}" already exists.`,
          existingLeadId: dupEmail.id,
        });
        return;
      }
    }

    const dupCompany = await db.get<{ id: number }>(
      'SELECT id FROM leads WHERE owner_id = ? AND LOWER(company_name) = LOWER(?) AND LOWER(country) = LOWER(?)',
      [ownerId, record.company_name, record.country]
    );
    if (dupCompany) {
      res.status(409).json({
        error: `A lead for "${record.company_name}" in ${record.country} already exists.`,
        existingLeadId: dupCompany.id,
      });
      return;
    }

    const now = new Date().toISOString();
    const productInterest =
      String(req.body?.product_interest || '').trim() ||
      record.business_category ||
      'Handmade Home Decor';

    const insert = await db.run(
      `INSERT INTO leads (
        owner_id, buyer_name, company_name, designation, country, state, city, website,
        email, phone, product_interest, lead_source, email_verification_status,
        ai_classification, outreach_status, notes, industry, source_url, provenance,
        is_sample, created_at, updated_at
      ) VALUES (?, ?, ?, '', ?, '', ?, ?, ?, ?, ?, ?, ?, 'Unclassified', 'New', ?, ?, ?, 'manual_research', 0, ?, ?)`,
      [
        ownerId,
        record.company_name,
        record.company_name,
        record.country,
        record.city,
        record.website,
        normalizedEmail,
        record.public_business_phone,
        productInterest.slice(0, 120),
        record.source_platform.slice(0, 120),
        normalizedEmail ? 'Pending' : 'Unknown',
        record.research_notes,
        record.business_category.slice(0, 150),
        record.original_source_url,
        now,
        now,
      ]
    );

    const newLeadId = Number(insert.lastInsertRowid);
    await db.run(
      'UPDATE manual_research SET saved_lead_id = ?, updated_at = ? WHERE id = ? AND owner_id = ?',
      [newLeadId, now, id, ownerId]
    );

    await logLeadActivity(
      db,
      ownerId,
      newLeadId,
      'created',
      `Saved from Manual Research (${record.source_platform}).`
    );

    const lead = await db.get<LeadRow>('SELECT * FROM leads WHERE id = ? AND owner_id = ?', [
      newLeadId,
      ownerId,
    ]);
    res.status(201).json({ lead, researchId: id });
  } catch (err) {
    next(err);
  }
});

export default router;
