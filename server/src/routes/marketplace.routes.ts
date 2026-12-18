import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { PRODUCT_UPLOADS_DIR } from '../config.js';
import { getDb } from '../db/index.js';
import { requireAuth, requireRole } from '../middleware/auth.middleware.js';
import type { ProductImageRow, ProductRow } from '../types.js';

const router = Router();
const buyerOnly = requireRole('BUYER');

interface PublicProductJoin extends ProductRow {
  exporter_company_name: string;
  exporter_country: string;
  exporter_state: string;
  exporter_city: string;
  exporter_website: string;
  exporter_iec_code: string;
  exporter_bio: string;
  exporter_categories: string;
}

function formatPublicProduct(
  row: PublicProductJoin,
  images: ProductImageRow[],
  isFavourite: boolean
) {
  return {
    id: Number(row.id),
    exporter_id: Number(row.exporter_id),
    name: row.name,
    category: row.category,
    hs_code: row.hs_code || '',
    description: row.description,
    price: Number(row.price),
    currency: row.currency,
    price_range: row.price_range || '',
    payment_terms: row.payment_terms || '',
    moq: Number(row.moq),
    moq_unit: row.moq_unit,
    production_capacity: row.production_capacity,
    capacity_unit: row.capacity_unit || '',
    lead_time: row.lead_time || '',
    country_of_origin: row.country_of_origin,
    availability: row.availability,
    status: row.status,
    catalogue_original_name: row.catalogue_original_name || '',
    catalogue_size: Number(row.catalogue_size || 0),
    catalogue_url: row.catalogue_filename
      ? `/api/marketplace/products/${row.id}/catalogue`
      : null,
    images: images.map((img) => ({
      id: Number(img.id),
      original_name: img.original_name,
      mime_type: img.mime_type,
      url: `/api/marketplace/products/${row.id}/images/${img.id}`,
    })),
    is_favourite: isFavourite,
    exporter: {
      id: Number(row.exporter_id),
      company_name: row.exporter_company_name,
      country: row.exporter_country,
      state: row.exporter_state,
      city: row.exporter_city,
      website: row.exporter_website,
      iec_code: row.exporter_iec_code,
      product_categories: row.exporter_categories,
      export_bio: row.exporter_bio,
    },
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

// Buyer-only facets across published products
router.get('/facets', buyerOnly, async (_req, res, next) => {
  try {
    const db = getDb();
    const [categories, origins] = await Promise.all([
      db.query<{ v: string }>(
        "SELECT DISTINCT p.category AS v FROM products p JOIN users u ON u.id = p.exporter_id WHERE p.status = 'published' AND u.is_active = 1 ORDER BY v"
      ),
      db.query<{ v: string }>(
        "SELECT DISTINCT p.country_of_origin AS v FROM products p JOIN users u ON u.id = p.exporter_id WHERE p.status = 'published' AND u.is_active = 1 ORDER BY v"
      ),
    ]);
    res.json({
      categories: categories.map((r) => r.v),
      origins: origins.map((r) => r.v),
    });
  } catch (err) {
    next(err);
  }
});

// Buyer-only browse published products
router.get('/products', buyerOnly, async (req, res, next) => {
  try {
    const db = getDb();
    const buyerId = req.user!.id;
    const q = String(req.query.q || '').trim().toLowerCase();
    const category = String(req.query.category || '').trim();
    const origin = String(req.query.country_of_origin || '').trim();
    const availability = String(req.query.availability || '').trim();
    const favouritesOnly = String(req.query.favourites_only || '') === 'true';

    const where = ["p.status = 'published'", 'u.is_active = 1'];
    const params: unknown[] = [];

    if (q) {
      where.push('(LOWER(p.name) LIKE ? OR LOWER(p.description) LIKE ? OR LOWER(ep.company_name) LIKE ?)');
      params.push(`%${q}%`, `%${q}%`, `%${q}%`);
    }
    if (category) {
      where.push('LOWER(p.category) = LOWER(?)');
      params.push(category);
    }
    if (origin) {
      where.push('LOWER(p.country_of_origin) = LOWER(?)');
      params.push(origin);
    }
    if (availability) {
      where.push('p.availability = ?');
      params.push(availability);
    }
    if (favouritesOnly) {
      where.push('EXISTS (SELECT 1 FROM product_favourites pf WHERE pf.buyer_id = ? AND pf.product_id = p.id)');
      params.push(buyerId);
    }

    const rows = await db.query<PublicProductJoin>(
      `SELECT p.*,
              ep.company_name AS exporter_company_name,
              ep.country AS exporter_country,
              ep.state AS exporter_state,
              ep.city AS exporter_city,
              ep.website AS exporter_website,
              ep.iec_code AS exporter_iec_code,
              ep.export_bio AS exporter_bio,
              ep.product_categories AS exporter_categories
       FROM products p
       JOIN users u ON u.id = p.exporter_id
       JOIN exporter_profiles ep ON ep.user_id = p.exporter_id
       WHERE ${where.join(' AND ')}
       ORDER BY p.updated_at DESC, p.id DESC`,
      params
    );

    const favRows = await db.query<{ product_id: number }>(
      'SELECT product_id FROM product_favourites WHERE buyer_id = ?',
      [buyerId]
    );
    const favSet = new Set(favRows.map((f) => Number(f.product_id)));

    const items = await Promise.all(
      rows.map(async (row) => {
        const imgs = await db.query<ProductImageRow>(
          'SELECT * FROM product_images WHERE product_id = ? ORDER BY sort_order ASC, id ASC',
          [row.id]
        );
        return formatPublicProduct(row, imgs, favSet.has(Number(row.id)));
      })
    );

    res.json({ items, total: items.length });
  } catch (err) {
    next(err);
  }
});

// Buyer-only published product detail (draft/archived return 404)
router.get('/products/:id', buyerOnly, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }
    const db = getDb();
    const row = await db.get<PublicProductJoin>(
      `SELECT p.*,
              ep.company_name AS exporter_company_name,
              ep.country AS exporter_country,
              ep.state AS exporter_state,
              ep.city AS exporter_city,
              ep.website AS exporter_website,
              ep.iec_code AS exporter_iec_code,
              ep.export_bio AS exporter_bio,
              ep.product_categories AS exporter_categories
       FROM products p
       JOIN users u ON u.id = p.exporter_id
       JOIN exporter_profiles ep ON ep.user_id = p.exporter_id
       WHERE p.id = ? AND p.status = 'published' AND u.is_active = 1`,
      [id]
    );
    if (!row) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const [imgs, fav] = await Promise.all([
      db.query<ProductImageRow>(
        'SELECT * FROM product_images WHERE product_id = ? ORDER BY sort_order ASC, id ASC',
        [id]
      ),
      db.get<{ id: number }>(
        'SELECT id FROM product_favourites WHERE buyer_id = ? AND product_id = ?',
        [req.user!.id, id]
      ),
    ]);
    res.json(formatPublicProduct(row, imgs, Boolean(fav)));
  } catch (err) {
    next(err);
  }
});

// Buyer-only exporter public profile + published products
router.get('/exporters/:exporterId', buyerOnly, async (req, res, next) => {
  try {
    const exporterId = Number(req.params.exporterId);
    if (!Number.isInteger(exporterId) || exporterId <= 0) {
      res.status(400).json({ error: 'Invalid exporter ID.' });
      return;
    }
    const db = getDb();
    const profile = await db.get<{
      user_id: number;
      company_name: string;
      country: string;
      state: string;
      city: string;
      website: string;
      iec_code: string;
      product_categories: string;
      export_bio: string;
    }>(
      `SELECT ep.user_id, ep.company_name, ep.country, ep.state, ep.city,
              ep.website, ep.iec_code, ep.product_categories, ep.export_bio
       FROM exporter_profiles ep
       JOIN users u ON u.id = ep.user_id
       WHERE ep.user_id = ? AND u.role = 'EXPORTER' AND u.is_active = 1`,
      [exporterId]
    );
    if (!profile) {
      res.status(404).json({ error: 'Exporter profile not found.' });
      return;
    }
    const products = await db.query<ProductRow>(
      "SELECT * FROM products WHERE exporter_id = ? AND status = 'published' ORDER BY updated_at DESC",
      [exporterId]
    );
    res.json({
      exporter: { ...profile, id: Number(profile.user_id) },
      published_products_count: products.length,
      products: products.map((p) => ({
        id: Number(p.id),
        name: p.name,
        category: p.category,
        price: Number(p.price),
        currency: p.currency,
        moq: Number(p.moq),
        moq_unit: p.moq_unit,
        country_of_origin: p.country_of_origin,
        availability: p.availability,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// Favourites (BUYER only, published products only)
router.post('/favourites/:productId', buyerOnly, async (req, res, next) => {
  try {
    const productId = Number(req.params.productId);
    if (!Number.isInteger(productId) || productId <= 0) {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }
    const db = getDb();
    const prod = await db.get<{ id: number }>(
      "SELECT p.id FROM products p JOIN users u ON u.id = p.exporter_id WHERE p.id = ? AND p.status = 'published' AND u.is_active = 1",
      [productId]
    );
    if (!prod) {
      res.status(404).json({ error: 'Published product not found.' });
      return;
    }
    await db.run(
      `INSERT INTO product_favourites (buyer_id, product_id, created_at)
       VALUES (?, ?, ?)
       ON CONFLICT(buyer_id, product_id) DO NOTHING`,
      [req.user!.id, productId, new Date().toISOString()]
    );
    res.status(201).json({ saved: true, product_id: productId });
  } catch (err) {
    next(err);
  }
});

router.delete('/favourites/:productId', buyerOnly, async (req, res, next) => {
  try {
    const productId = Number(req.params.productId);
    if (!Number.isInteger(productId) || productId <= 0) {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }
    const db = getDb();
    await db.run('DELETE FROM product_favourites WHERE buyer_id = ? AND product_id = ?', [
      req.user!.id,
      productId,
    ]);
    res.json({ saved: false, product_id: productId });
  } catch (err) {
    next(err);
  }
});

// Protected media serving: BUYER can view published product files; EXPORTER can view ONLY their own files
router.get('/products/:id/images/:imageId', requireAuth, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const imageId = Number(req.params.imageId);
    if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(imageId) || imageId <= 0) {
      res.status(400).json({ error: 'Invalid ID.' });
      return;
    }
    const db = getDb();
    const product = await db.get<ProductRow>('SELECT id, exporter_id, status FROM products WHERE id = ?', [id]);
    if (!product) {
      res.status(404).json({ error: 'Not found.' });
      return;
    }
    const isOwner = req.user!.role === 'EXPORTER' && Number(product.exporter_id) === req.user!.id;
    const isBuyerPublished = req.user!.role === 'BUYER' && product.status === 'published';
    if (!isOwner && !isBuyerPublished) {
      res.status(404).json({ error: 'Not found.' });
      return;
    }
    const img = await db.get<ProductImageRow>(
      'SELECT * FROM product_images WHERE id = ? AND product_id = ?',
      [imageId, id]
    );
    if (!img) {
      res.status(404).json({ error: 'Image not found.' });
      return;
    }
    const fullPath = path.join(PRODUCT_UPLOADS_DIR, path.basename(img.filename));
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'Image file missing.' });
      return;
    }
    res.setHeader('Content-Type', img.mime_type);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(fullPath);
  } catch (err) {
    next(err);
  }
});

router.get('/products/:id/catalogue', requireAuth, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid ID.' });
      return;
    }
    const db = getDb();
    const product = await db.get<ProductRow>(
      'SELECT id, exporter_id, status, catalogue_filename, catalogue_original_name FROM products WHERE id = ?',
      [id]
    );
    if (!product || !product.catalogue_filename) {
      res.status(404).json({ error: 'Catalogue not found.' });
      return;
    }
    const isOwner = req.user!.role === 'EXPORTER' && Number(product.exporter_id) === req.user!.id;
    const isBuyerPublished = req.user!.role === 'BUYER' && product.status === 'published';
    if (!isOwner && !isBuyerPublished) {
      res.status(404).json({ error: 'Catalogue not found.' });
      return;
    }
    const fullPath = path.join(PRODUCT_UPLOADS_DIR, path.basename(product.catalogue_filename));
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'Catalogue file missing.' });
      return;
    }
    const safeName = (product.catalogue_original_name || 'catalogue.pdf').replace(/["\r\n]/g, '');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
    res.sendFile(fullPath);
  } catch (err) {
    next(err);
  }
});

export default router;
