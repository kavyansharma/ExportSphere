import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { PRODUCT_UPLOADS_DIR } from '../config.js';
import { getDb } from '../db/index.js';
import {
  detectImageMimeFromMagicBytes,
  hasPdfMagicBytes,
} from '../services/fileValidation.service.js';
import {
  CURRENCIES,
  PRODUCT_AVAILABILITIES,
  PRODUCT_STATUSES,
  type ProductImageRow,
  type ProductRow,
} from '../types.js';

const router = Router();
fs.mkdirSync(PRODUCT_UPLOADS_DIR, { recursive: true });

const ALLOWED_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);

function safeExt(original: string): string {
  const ext = path.extname(original || '').toLowerCase();
  return ext.replace(/[^a-z0-9.]/g, '');
}

const imageStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, PRODUCT_UPLOADS_DIR),
  filename: (req, file, cb) => {
    const ext = safeExt(file.originalname) || '.img';
    cb(
      null,
      `prod-img-${req.user?.id ?? 'u'}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}${ext}`
    );
  },
});

const uploadImages = multer({
  storage: imageStorage,
  limits: { fileSize: 5 * 1024 * 1024, files: 8 }, // 5 MB each, max 8 per request
  fileFilter: (_req, file, cb) => {
    const ext = safeExt(file.originalname);
    if (!ALLOWED_IMAGE_EXTS.has(ext) || !ALLOWED_IMAGE_MIMES.has(file.mimetype)) {
      const err = new Error('Only PNG, JPEG, and WebP images are allowed.') as Error & {
        statusCode?: number;
      };
      err.statusCode = 400;
      cb(err);
      return;
    }
    cb(null, true);
  },
});

const catalogueStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, PRODUCT_UPLOADS_DIR),
  filename: (req, _file, cb) =>
    cb(
      null,
      `prod-cat-${req.user?.id ?? 'u'}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.pdf`
    ),
});

const uploadCatalogue = multer({
  storage: catalogueStorage,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok =
      file.mimetype === 'application/pdf' && file.originalname.toLowerCase().endsWith('.pdf');
    if (!ok) {
      const err = new Error('Only PDF catalogue files (.pdf) are allowed.') as Error & {
        statusCode?: number;
      };
      err.statusCode = 400;
      cb(err);
      return;
    }
    cb(null, true);
  },
});

const productSchema = z.object({
  name: z.string().trim().min(2, 'Product name is required.').max(200),
  category: z.string().trim().min(2, 'Category is required.').max(120),
  hs_code: z
    .string()
    .trim()
    .max(20)
    .refine((v) => v === '' || /^\d{2,6}$/.test(v), 'HS code must be 2 to 6 digits (e.g. 830610).')
    .optional()
    .default(''),
  description: z.string().trim().min(5, 'Description must be at least 5 characters.').max(5000),
  price: z.coerce.number().positive('Unit price must be greater than 0.').max(10_000_000),
  currency: z.enum(CURRENCIES).optional().default('USD'),
  price_range: z.string().trim().max(120).optional().default(''),
  payment_terms: z.string().trim().max(240).optional().default(''),
  moq: z.coerce.number().int().min(1, 'MOQ must be at least 1.').max(10_000_000),
  moq_unit: z.string().trim().min(1).max(40).optional().default('pieces'),
  production_capacity: z.string().trim().max(150).optional().default(''),
  capacity_unit: z.string().trim().max(60).optional().default(''),
  lead_time: z.string().trim().max(120).optional().default(''),
  country_of_origin: z.string().trim().min(2, 'Country of origin is required.').max(100),
  availability: z.enum(PRODUCT_AVAILABILITIES).optional().default('In Stock'),
  status: z.enum(PRODUCT_STATUSES).optional().default('draft'),
});

const productUpdateSchema = productSchema.partial();

function formatProduct(row: ProductRow, images: ProductImageRow[], inquiryCount = 0) {
  return {
    ...row,
    price: Number(row.price),
    moq: Number(row.moq),
    price_range: row.price_range || '',
    payment_terms: row.payment_terms || '',
    capacity_unit: row.capacity_unit || '',
    lead_time: row.lead_time || '',
    catalogue_size: Number(row.catalogue_size),
    catalogue_url: row.catalogue_filename
      ? `/api/marketplace/products/${row.id}/catalogue`
      : null,
    images: images.map((img) => ({
      id: Number(img.id),
      original_name: img.original_name,
      mime_type: img.mime_type,
      size: Number(img.size),
      url: `/api/marketplace/products/${row.id}/images/${img.id}`,
    })),
    inquiry_count: inquiryCount,
  };
}

function unlinkIfExists(filename: string) {
  if (!filename) return;
  const full = path.join(PRODUCT_UPLOADS_DIR, path.basename(filename));
  if (fs.existsSync(full)) {
    fs.unlinkSync(full);
  }
}

router.get('/', async (req, res, next) => {
  try {
    const db = getDb();
    const exporterId = req.user!.id;
    const status = String(req.query.status || '').trim();
    const category = String(req.query.category || '').trim();
    const q = String(req.query.q || '').trim().toLowerCase();

    const where = ['exporter_id = ?'];
    const params: unknown[] = [exporterId];
    if (status && PRODUCT_STATUSES.includes(status as (typeof PRODUCT_STATUSES)[number])) {
      where.push('status = ?');
      params.push(status);
    }
    if (category) {
      where.push('LOWER(category) = LOWER(?)');
      params.push(category);
    }
    if (q) {
      where.push('(LOWER(name) LIKE ? OR LOWER(description) LIKE ?)');
      params.push(`%${q}%`, `%${q}%`);
    }

    const rows = await db.query<ProductRow>(
      `SELECT * FROM products WHERE ${where.join(' AND ')} ORDER BY updated_at DESC, id DESC`,
      params
    );

    const items = await Promise.all(
      rows.map(async (row) => {
        const [imgs, rfqCnt] = await Promise.all([
          db.query<ProductImageRow>(
            'SELECT * FROM product_images WHERE product_id = ? ORDER BY sort_order ASC, id ASC',
            [row.id]
          ),
          db.get<{ c: number }>('SELECT COUNT(*) AS c FROM rfqs WHERE product_id = ?', [row.id]),
        ]);
        return formatProduct(row, imgs, Number(rfqCnt?.c ?? 0));
      })
    );

    res.json({ items });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }
    const db = getDb();
    const row = await db.get<ProductRow>(
      'SELECT * FROM products WHERE id = ? AND exporter_id = ?',
      [id, req.user!.id]
    );
    if (!row) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const [imgs, rfqCnt] = await Promise.all([
      db.query<ProductImageRow>(
        'SELECT * FROM product_images WHERE product_id = ? ORDER BY sort_order ASC, id ASC',
        [row.id]
      ),
      db.get<{ c: number }>('SELECT COUNT(*) AS c FROM rfqs WHERE product_id = ?', [row.id]),
    ]);
    res.json(formatProduct(row, imgs, Number(rfqCnt?.c ?? 0)));
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const parsed = productSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Validation failed.' });
      return;
    }
    const d = parsed.data;
    const db = getDb();
    const now = new Date().toISOString();
    const ins = await db.run(
      `INSERT INTO products (
        exporter_id, name, category, hs_code, description, price, currency,
        price_range, payment_terms, moq, moq_unit,
        production_capacity, capacity_unit, lead_time,
        country_of_origin, availability, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        req.user!.id,
        d.name,
        d.category,
        d.hs_code,
        d.description,
        d.price,
        d.currency,
        d.price_range,
        d.payment_terms,
        d.moq,
        d.moq_unit,
        d.production_capacity,
        d.capacity_unit,
        d.lead_time,
        d.country_of_origin,
        d.availability,
        d.status,
        now,
        now,
      ]
    );
    const created = await db.get<ProductRow>('SELECT * FROM products WHERE id = ?', [
      ins.lastInsertRowid,
    ]);
    res.status(201).json(formatProduct(created!, []));
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }
    const parsed = productUpdateSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Validation failed.' });
      return;
    }
    const db = getDb();
    const existing = await db.get<ProductRow>(
      'SELECT * FROM products WHERE id = ? AND exporter_id = ?',
      [id, req.user!.id]
    );
    if (!existing) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const d = parsed.data;
    const fields: string[] = [];
    const vals: unknown[] = [];
    const assign = (col: string, val: unknown) => {
      fields.push(`${col} = ?`);
      vals.push(val);
    };
    if (d.name !== undefined) assign('name', d.name);
    if (d.category !== undefined) assign('category', d.category);
    if (d.hs_code !== undefined) assign('hs_code', d.hs_code);
    if (d.description !== undefined) assign('description', d.description);
    if (d.price !== undefined) assign('price', d.price);
    if (d.currency !== undefined) assign('currency', d.currency);
    if (d.price_range !== undefined) assign('price_range', d.price_range);
    if (d.payment_terms !== undefined) assign('payment_terms', d.payment_terms);
    if (d.moq !== undefined) assign('moq', d.moq);
    if (d.moq_unit !== undefined) assign('moq_unit', d.moq_unit);
    if (d.production_capacity !== undefined) assign('production_capacity', d.production_capacity);
    if (d.capacity_unit !== undefined) assign('capacity_unit', d.capacity_unit);
    if (d.lead_time !== undefined) assign('lead_time', d.lead_time);
    if (d.country_of_origin !== undefined) assign('country_of_origin', d.country_of_origin);
    if (d.availability !== undefined) assign('availability', d.availability);
    if (d.status !== undefined) assign('status', d.status);
    assign('updated_at', new Date().toISOString());
    vals.push(id, req.user!.id);

    await db.run(`UPDATE products SET ${fields.join(', ')} WHERE id = ? AND exporter_id = ?`, vals);
    const updated = await db.get<ProductRow>(
      'SELECT * FROM products WHERE id = ? AND exporter_id = ?',
      [id, req.user!.id]
    );
    const imgs = await db.query<ProductImageRow>(
      'SELECT * FROM product_images WHERE product_id = ? ORDER BY sort_order ASC, id ASC',
      [id]
    );
    res.json(formatProduct(updated!, imgs));
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/status', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }
    const status = String(req.body?.status || '').trim();
    if (!PRODUCT_STATUSES.includes(status as (typeof PRODUCT_STATUSES)[number])) {
      res.status(400).json({ error: `Status must be one of: ${PRODUCT_STATUSES.join(', ')}` });
      return;
    }
    const db = getDb();
    const resUpd = await db.run(
      'UPDATE products SET status = ?, updated_at = ? WHERE id = ? AND exporter_id = ?',
      [status, new Date().toISOString(), id, req.user!.id]
    );
    if (resUpd.changes === 0) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const updated = await db.get<ProductRow>('SELECT * FROM products WHERE id = ?', [id]);
    const imgs = await db.query<ProductImageRow>(
      'SELECT * FROM product_images WHERE product_id = ? ORDER BY sort_order ASC, id ASC',
      [id]
    );
    res.json(formatProduct(updated!, imgs));
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }
    const db = getDb();
    const product = await db.get<ProductRow>(
      'SELECT * FROM products WHERE id = ? AND exporter_id = ?',
      [id, req.user!.id]
    );
    if (!product) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const imgs = await db.query<ProductImageRow>(
      'SELECT filename FROM product_images WHERE product_id = ?',
      [id]
    );
    await db.run('DELETE FROM products WHERE id = ? AND exporter_id = ?', [id, req.user!.id]);
    for (const img of imgs) unlinkIfExists(img.filename);
    if (product.catalogue_filename) unlinkIfExists(product.catalogue_filename);
    res.json({ deleted: true, id });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/images', uploadImages.array('images', 8), async (req, res, next) => {
  const files = (req.files as Express.Multer.File[] | undefined) || [];
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      for (const f of files) unlinkIfExists(f.filename);
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }
    if (files.length === 0) {
      res.status(400).json({ error: 'Please select at least one image to upload.' });
      return;
    }
    const db = getDb();
    const product = await db.get<ProductRow>(
      'SELECT id FROM products WHERE id = ? AND exporter_id = ?',
      [id, req.user!.id]
    );
    if (!product) {
      for (const f of files) unlinkIfExists(f.filename);
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    const countRow = await db.get<{ c: number }>(
      'SELECT COUNT(*) AS c FROM product_images WHERE product_id = ?',
      [id]
    );
    let existingCount = Number(countRow?.c ?? 0);
    if (existingCount + files.length > 8) {
      for (const f of files) unlinkIfExists(f.filename);
      res.status(400).json({ error: 'A product can have at most 8 images.' });
      return;
    }

    // Validate magic bytes on every uploaded image before accepting
    const validated: Array<{ file: Express.Multer.File; mime: string }> = [];
    for (const file of files) {
      const fullPath = path.join(PRODUCT_UPLOADS_DIR, path.basename(file.filename));
      const detectedMime = detectImageMimeFromMagicBytes(fullPath);
      if (!detectedMime) {
        for (const f of files) unlinkIfExists(f.filename);
        res.status(400).json({
          error: `File "${file.originalname}" is not a valid PNG, JPEG, or WebP image.`,
        });
        return;
      }
      validated.push({ file, mime: detectedMime });
    }

    const now = new Date().toISOString();
    for (const { file, mime } of validated) {
      await db.run(
        `INSERT INTO product_images (product_id, filename, original_name, mime_type, size, sort_order, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          path.basename(file.filename),
          path.basename(file.originalname || 'image').slice(0, 200),
          mime,
          file.size,
          existingCount++,
          now,
        ]
      );
    }
    await db.run('UPDATE products SET updated_at = ? WHERE id = ?', [now, id]);

    const imgs = await db.query<ProductImageRow>(
      'SELECT * FROM product_images WHERE product_id = ? ORDER BY sort_order ASC, id ASC',
      [id]
    );
    res.status(201).json({
      images: imgs.map((img) => ({
        id: Number(img.id),
        original_name: img.original_name,
        mime_type: img.mime_type,
        size: Number(img.size),
        url: `/api/marketplace/products/${id}/images/${img.id}`,
      })),
    });
  } catch (err) {
    for (const f of files) unlinkIfExists(f.filename);
    next(err);
  }
});

const reorderImagesSchema = z.object({
  imageIds: z.array(z.coerce.number().int().positive()).min(1, 'imageIds must contain at least one image ID.').max(20),
});

router.put('/:id/images/reorder', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }
    const parsed = reorderImagesSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid image order payload.' });
      return;
    }
    const db = getDb();
    const product = await db.get<ProductRow>(
      'SELECT id FROM products WHERE id = ? AND exporter_id = ?',
      [id, req.user!.id]
    );
    if (!product) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const existing = await db.query<{ id: number }>(
      'SELECT id FROM product_images WHERE product_id = ? ORDER BY sort_order ASC, id ASC',
      [id]
    );
    const existingIds = new Set(existing.map((r) => Number(r.id)));
    const uniqueRequested = Array.from(new Set(parsed.data.imageIds));
    for (const imgId of uniqueRequested) {
      if (!existingIds.has(imgId)) {
        res.status(400).json({ error: `Image ID ${imgId} does not belong to this product.` });
        return;
      }
    }
    // Keep any omitted images after the explicitly ordered ones so nothing is lost
    const finalOrder = [
      ...uniqueRequested,
      ...existing.map((r) => Number(r.id)).filter((eid) => !uniqueRequested.includes(eid)),
    ];
    for (let idx = 0; idx < finalOrder.length; idx += 1) {
      await db.run(
        'UPDATE product_images SET sort_order = ? WHERE id = ? AND product_id = ?',
        [idx, finalOrder[idx], id]
      );
    }
    await db.run('UPDATE products SET updated_at = ? WHERE id = ?', [new Date().toISOString(), id]);

    const imgs = await db.query<ProductImageRow>(
      'SELECT * FROM product_images WHERE product_id = ? ORDER BY sort_order ASC, id ASC',
      [id]
    );
    res.json({
      images: imgs.map((img) => ({
        id: Number(img.id),
        original_name: img.original_name,
        mime_type: img.mime_type,
        size: Number(img.size),
        url: `/api/marketplace/products/${id}/images/${img.id}`,
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id/images/:imageId', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const imageId = Number(req.params.imageId);
    if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(imageId) || imageId <= 0) {
      res.status(400).json({ error: 'Invalid product or image ID.' });
      return;
    }
    const db = getDb();
    const product = await db.get<ProductRow>(
      'SELECT id FROM products WHERE id = ? AND exporter_id = ?',
      [id, req.user!.id]
    );
    if (!product) {
      res.status(404).json({ error: 'Product not found.' });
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
    await db.run('DELETE FROM product_images WHERE id = ? AND product_id = ?', [imageId, id]);
    unlinkIfExists(img.filename);
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/catalogue', uploadCatalogue.single('file'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      if (req.file) unlinkIfExists(req.file.filename);
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'Please select a PDF catalogue file.' });
      return;
    }
    const fullPath = path.join(PRODUCT_UPLOADS_DIR, path.basename(req.file.filename));
    if (!hasPdfMagicBytes(fullPath)) {
      unlinkIfExists(req.file.filename);
      res.status(400).json({ error: 'Uploaded file is not a valid PDF (missing %PDF- header).' });
      return;
    }
    const db = getDb();
    const product = await db.get<ProductRow>(
      'SELECT * FROM products WHERE id = ? AND exporter_id = ?',
      [id, req.user!.id]
    );
    if (!product) {
      unlinkIfExists(req.file.filename);
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    if (product.catalogue_filename) unlinkIfExists(product.catalogue_filename);

    const safeName = path.basename(req.file.originalname || 'catalogue.pdf').slice(0, 200);
    await db.run(
      `UPDATE products
       SET catalogue_filename = ?, catalogue_original_name = ?, catalogue_size = ?, updated_at = ?
       WHERE id = ? AND exporter_id = ?`,
      [path.basename(req.file.filename), safeName, req.file.size, new Date().toISOString(), id, req.user!.id]
    );
    res.status(201).json({
      catalogue_original_name: safeName,
      catalogue_size: req.file.size,
      catalogue_url: `/api/marketplace/products/${id}/catalogue`,
    });
  } catch (err) {
    if (req.file) unlinkIfExists(req.file.filename);
    next(err);
  }
});

router.delete('/:id/catalogue', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }
    const db = getDb();
    const product = await db.get<ProductRow>(
      'SELECT * FROM products WHERE id = ? AND exporter_id = ?',
      [id, req.user!.id]
    );
    if (!product) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    if (product.catalogue_filename) unlinkIfExists(product.catalogue_filename);
    await db.run(
      `UPDATE products
       SET catalogue_filename = '', catalogue_original_name = '', catalogue_size = 0, updated_at = ?
       WHERE id = ? AND exporter_id = ?`,
      [new Date().toISOString(), id, req.user!.id]
    );
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

export default router;
