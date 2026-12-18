import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/index.js';
import { BUYER_TYPES, type BuyerProfileRow } from '../types.js';

const router = Router();

const buyerProfileSchema = z.object({
  full_name: z.string().trim().min(2, 'Full name must be at least 2 characters.').max(150).optional(),
  company_name: z.string().trim().min(2, 'Company name is required.').max(200),
  buyer_type: z.enum(BUYER_TYPES),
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
  interested_categories: z.string().trim().max(500).optional().default(''),
  sourcing_notes: z.string().trim().max(2000).optional().default(''),
});

function computeProfileCompletion(p: BuyerProfileRow): number {
  const fields = [
    p.company_name,
    p.buyer_type,
    p.country,
    p.state,
    p.city,
    p.phone,
    p.website,
    p.interested_categories,
    p.sourcing_notes,
  ];
  const filled = fields.filter((f) => String(f || '').trim().length > 0).length;
  return Math.round((filled / fields.length) * 100);
}

router.get('/dashboard', async (req, res, next) => {
  try {
    const db = getDb();
    const profile = await db.get<BuyerProfileRow>(
      'SELECT * FROM buyer_profiles WHERE user_id = ?',
      [req.user!.id]
    );
    if (!profile) {
      res.status(404).json({ error: 'Buyer profile not found.' });
      return;
    }

    const categories = profile.interested_categories
      ? profile.interested_categories
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

    const [favCnt, rfqStats] = await Promise.all([
      db.get<{ c: number }>('SELECT COUNT(*) AS c FROM product_favourites WHERE buyer_id = ?', [
        req.user!.id,
      ]),
      db.get<{ total: number; open: number }>(
        `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN status IN ('Pending', 'Responded', 'Quoted') THEN 1 ELSE 0 END) AS open
         FROM rfqs
         WHERE buyer_id = ?`,
        [req.user!.id]
      ),
    ]);

    res.json({
      user: req.user,
      profile,
      summary: {
        profileCompletion: computeProfileCompletion(profile),
        interestedCategoriesCount: categories.length,
        interestedCategories: categories,
        activeInquiries: Number(rfqStats?.total ?? 0),
        savedSuppliers: Number(favCnt?.c ?? 0),
        openRfqs: Number(rfqStats?.open ?? 0),
        marketplaceStatus: 'Active',
      },
      roadmap: [
        {
          id: 'auth',
          title: 'Role-Based Buyer Account & Profile',
          status: 'active',
          description: 'Manage your company sourcing profile, buyer type, and product interests.',
        },
        {
          id: 'catalog',
          title: 'Exporter Product Marketplace & Favourites',
          status: 'active',
          description:
            'Browse published products from registered exporters, filter by category and origin, inspect specs/catalogues, and save favourites.',
        },
        {
          id: 'rfq',
          title: 'Direct RFQs & Exporter Responses',
          status: 'active',
          description:
            'Submit quotation requests with required quantity, destination country, currency, and delivery timeline, and track exporter quotes.',
        },
      ],
    });
  } catch (err) {
    next(err);
  }
});

router.get('/profile', async (req, res, next) => {
  try {
    const db = getDb();
    const profile = await db.get<BuyerProfileRow>(
      'SELECT * FROM buyer_profiles WHERE user_id = ?',
      [req.user!.id]
    );
    if (!profile) {
      res.status(404).json({ error: 'Buyer profile not found.' });
      return;
    }
    res.json({ user: req.user, profile });
  } catch (err) {
    next(err);
  }
});

router.put('/profile', async (req, res, next) => {
  try {
    const parsed = buyerProfileSchema.safeParse(req.body || {});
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
      `UPDATE buyer_profiles
       SET company_name = ?, buyer_type = ?, country = ?, state = ?, city = ?,
           phone = ?, website = ?, interested_categories = ?, sourcing_notes = ?, updated_at = ?
       WHERE user_id = ?`,
      [
        d.company_name,
        d.buyer_type,
        d.country,
        d.state,
        d.city,
        d.phone,
        d.website,
        d.interested_categories,
        d.sourcing_notes,
        now,
        req.user!.id,
      ]
    );

    const updated = await db.get<BuyerProfileRow>(
      'SELECT * FROM buyer_profiles WHERE user_id = ?',
      [req.user!.id]
    );
    res.json({ user: req.user, profile: updated });
  } catch (err) {
    next(err);
  }
});

export default router;
