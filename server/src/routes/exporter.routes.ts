import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/index.js';
import type { ExporterProfileRow } from '../types.js';

const router = Router();

const exporterProfileSchema = z.object({
  full_name: z.string().trim().min(2, 'Full name must be at least 2 characters.').max(150).optional(),
  company_name: z.string().trim().min(2, 'Company name is required.').max(200),
  country: z.string().trim().min(2, 'Country is required.').max(100),
  state: z.string().trim().max(100).optional().default(''),
  city: z.string().trim().max(100).optional().default(''),
  phone: z.string().trim().max(60).optional().default(''),
  website: z
    .string()
    .trim()
    .max(300)
    .refine((v) => v === '' || /^https?:\/\/.+/i.test(v), {
      message: 'Website must start with http:// or https://',
    })
    .optional()
    .default(''),
  iec_code: z.string().trim().max(100).optional().default(''),
  gst_number: z.string().trim().max(100).optional().default(''),
  product_categories: z.string().trim().max(500).optional().default(''),
  export_bio: z.string().trim().max(2000).optional().default(''),
});

router.get('/profile', async (req, res, next) => {
  try {
    const db = getDb();
    const profile = await db.get<ExporterProfileRow>(
      'SELECT * FROM exporter_profiles WHERE user_id = ?',
      [req.user!.id]
    );
    if (!profile) {
      res.status(404).json({ error: 'Exporter profile not found.' });
      return;
    }
    res.json({ user: req.user, profile });
  } catch (err) {
    next(err);
  }
});

router.put('/profile', async (req, res, next) => {
  try {
    const parsed = exporterProfileSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Validation failed.' });
      return;
    }
    const d = parsed.data;
    const db = getDb();
    const now = new Date().toISOString();

    if (d.full_name) {
      await db.run('UPDATE users SET full_name = ?, updated_at = ? WHERE id = ?', [
        d.full_name,
        now,
        req.user!.id,
      ]);
      req.user!.full_name = d.full_name;
    }

    await db.run(
      `UPDATE exporter_profiles
       SET company_name = ?, country = ?, state = ?, city = ?, phone = ?, website = ?,
           iec_code = ?, gst_number = ?, product_categories = ?, export_bio = ?, updated_at = ?
       WHERE user_id = ?`,
      [
        d.company_name,
        d.country,
        d.state,
        d.city,
        d.phone,
        d.website,
        d.iec_code,
        d.gst_number,
        d.product_categories,
        d.export_bio,
        now,
        req.user!.id,
      ]
    );

    const updated = await db.get<ExporterProfileRow>(
      'SELECT * FROM exporter_profiles WHERE user_id = ?',
      [req.user!.id]
    );
    res.json({ user: req.user, profile: updated });
  } catch (err) {
    next(err);
  }
});

export default router;
