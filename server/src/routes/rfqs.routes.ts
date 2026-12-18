import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/index.js';
import { createNotification } from '../services/notifications.service.js';
import { CURRENCIES, type ProductRow, type RfqRow } from '../types.js';

const createRfqSchema = z.object({
  product_id: z.coerce.number().int().positive('Select a product.'),
  quantity: z.coerce.number().int().min(1, 'Required quantity must be at least 1.').max(100_000_000),
  destination_country: z.string().trim().min(2, 'Destination country is required.').max(100),
  preferred_currency: z.enum(CURRENCIES).optional().default('USD'),
  message: z.string().trim().min(5, 'Please include an inquiry message.').max(4000),
  expected_delivery_timeline: z.string().trim().max(150).optional().default(''),
});

const respondRfqSchema = z.object({
  status: z.enum(['Responded', 'Quoted', 'Declined', 'Closed']),
  exporter_response: z.string().trim().min(2, 'Response message is required.').max(4000),
  quoted_unit_price: z.coerce.number().min(0).max(10_000_000).nullable().optional(),
  quoted_currency: z.enum(CURRENCIES).optional().default('USD'),
  quoted_price_unit: z.string().trim().max(40).optional().default(''),
  quoted_moq: z.string().trim().max(80).optional().default(''),
  estimated_delivery: z.string().trim().max(120).optional().default(''),
  additional_terms: z.string().trim().max(1500).optional().default(''),
});

async function recordRfqEvent(
  db: ReturnType<typeof getDb>,
  args: {
    rfqId: number;
    actorRole: 'BUYER' | 'EXPORTER';
    eventType: string;
    status: string;
    summary: string;
    responseBody?: string;
    quotedUnitPrice?: number | null;
    quotedCurrency?: string;
    quotedPriceUnit?: string;
  }
) {
  try {
    await db.run(
      `INSERT INTO rfq_events (
        rfq_id, actor_role, event_type, status, summary, response_body,
        quoted_unit_price, quoted_currency, quoted_price_unit, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        args.rfqId,
        args.actorRole,
        args.eventType,
        args.status,
        args.summary.slice(0, 300),
        (args.responseBody || '').slice(0, 4000),
        args.quotedUnitPrice ?? null,
        args.quotedCurrency || '',
        args.quotedPriceUnit || '',
        new Date().toISOString(),
      ]
    );
  } catch {
    // Best-effort event logging; never blocks primary RFQ writes
  }
}

export const buyerRfqRoutes = Router();

buyerRfqRoutes.get('/', async (req, res, next) => {
  try {
    const db = getDb();
    const items = await db.query(
      `SELECT r.*,
              p.name AS product_name,
              p.category AS product_category,
              p.price AS product_price,
              p.currency AS product_currency,
              ep.company_name AS exporter_company_name,
              ep.country AS exporter_country
       FROM rfqs r
       JOIN products p ON p.id = r.product_id
       JOIN exporter_profiles ep ON ep.user_id = r.exporter_id
       WHERE r.buyer_id = ?
       ORDER BY r.created_at DESC, r.id DESC`,
      [req.user!.id]
    );
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

buyerRfqRoutes.post('/', async (req, res, next) => {
  try {
    const parsed = createRfqSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Validation failed.' });
      return;
    }
    const d = parsed.data;
    const db = getDb();
    const product = await db.get<ProductRow>(
      `SELECT p.* FROM products p
       JOIN users u ON u.id = p.exporter_id
       WHERE p.id = ? AND p.status = 'published' AND u.is_active = 1`,
      [d.product_id]
    );
    if (!product) {
      res.status(404).json({ error: 'Published product not found.' });
      return;
    }

    const now = new Date().toISOString();
    const ins = await db.run(
      `INSERT INTO rfqs (
        product_id, buyer_id, exporter_id, quantity, quantity_unit,
        destination_country, preferred_currency, message, expected_delivery_timeline,
        status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?)`,
      [
        product.id,
        req.user!.id,
        product.exporter_id,
        d.quantity,
        product.moq_unit || 'pieces',
        d.destination_country,
        d.preferred_currency,
        d.message,
        d.expected_delivery_timeline,
        now,
        now,
      ]
    );
    const created = await db.get<RfqRow>('SELECT * FROM rfqs WHERE id = ?', [ins.lastInsertRowid]);
    // Notify the exporter about the incoming RFQ (non-fatal if notification insert fails)
    if (created) {
      await recordRfqEvent(db, {
        rfqId: Number(created.id),
        actorRole: 'BUYER',
        eventType: 'created',
        status: 'Pending',
        summary: `Inquiry submitted for ${d.quantity} ${product.moq_unit || 'pieces'} to ${d.destination_country}.`,
      });
      try {
        await createNotification(db, {
          userId: Number(product.exporter_id),
          type: 'rfq_received',
          title: `New RFQ for ${product.name}`,
          message: `${req.user!.full_name} requested ${d.quantity} ${product.moq_unit || 'pieces'} to ${d.destination_country}.`,
          linkPath: '/exporter/rfqs',
          entityType: 'rfq',
          entityId: Number(created.id),
        });
      } catch {
        // Do not block RFQ creation
      }
    }
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

buyerRfqRoutes.patch('/:id/close', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid RFQ ID.' });
      return;
    }
    const db = getDb();
    const resUpd = await db.run(
      "UPDATE rfqs SET status = 'Closed', updated_at = ? WHERE id = ? AND buyer_id = ?",
      [new Date().toISOString(), id, req.user!.id]
    );
    if (resUpd.changes === 0) {
      res.status(404).json({ error: 'RFQ not found.' });
      return;
    }
    const updated = await db.get<RfqRow>('SELECT * FROM rfqs WHERE id = ?', [id]);
    await recordRfqEvent(db, {
      rfqId: id,
      actorRole: 'BUYER',
      eventType: 'closed',
      status: 'Closed',
      summary: 'Buyer marked this inquiry as closed.',
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

export const exporterRfqRoutes = Router();

exporterRfqRoutes.get('/', async (req, res, next) => {
  try {
    const db = getDb();
    const status = String(req.query.status || '').trim();
    const where = ['r.exporter_id = ?'];
    const params: unknown[] = [req.user!.id];
    if (status) {
      where.push('r.status = ?');
      params.push(status);
    }

    const items = await db.query(
      `SELECT r.*,
              p.name AS product_name,
              p.category AS product_category,
              p.price AS product_price,
              p.currency AS product_currency,
              p.moq AS product_moq,
              p.moq_unit AS product_moq_unit,
              p.hs_code AS product_hs_code,
              u.full_name AS buyer_name,
              u.email AS buyer_email,
              bp.company_name AS buyer_company_name,
              bp.buyer_type AS buyer_type,
              bp.country AS buyer_country,
              bp.state AS buyer_state,
              bp.city AS buyer_city,
              bp.phone AS buyer_phone,
              bp.website AS buyer_website
       FROM rfqs r
       JOIN products p ON p.id = r.product_id
       JOIN users u ON u.id = r.buyer_id
       JOIN buyer_profiles bp ON bp.user_id = r.buyer_id
       WHERE ${where.join(' AND ')}
       ORDER BY r.created_at DESC, r.id DESC`,
      params
    );
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

exporterRfqRoutes.get('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid RFQ ID.' });
      return;
    }
    const db = getDb();
    const item = await db.get(
      `SELECT r.*,
              p.name AS product_name,
              p.category AS product_category,
              p.price AS product_price,
              p.currency AS product_currency,
              p.moq AS product_moq,
              p.moq_unit AS product_moq_unit,
              p.hs_code AS product_hs_code,
              u.full_name AS buyer_name,
              u.email AS buyer_email,
              bp.company_name AS buyer_company_name,
              bp.buyer_type AS buyer_type,
              bp.country AS buyer_country,
              bp.state AS buyer_state,
              bp.city AS buyer_city,
              bp.phone AS buyer_phone,
              bp.website AS buyer_website
       FROM rfqs r
       JOIN products p ON p.id = r.product_id
       JOIN users u ON u.id = r.buyer_id
       JOIN buyer_profiles bp ON bp.user_id = r.buyer_id
       WHERE r.id = ? AND r.exporter_id = ?`,
      [id, req.user!.id]
    );
    if (!item) {
      res.status(404).json({ error: 'RFQ not found.' });
      return;
    }
    const events = await db.query(
      `SELECT id, actor_role, event_type, status, summary, response_body,
              quoted_unit_price, quoted_currency, quoted_price_unit, created_at
       FROM rfq_events
       WHERE rfq_id = ?
       ORDER BY created_at DESC, id DESC
       LIMIT 50`,
      [id]
    );
    res.json({ ...(item as Record<string, unknown>), events });
  } catch (err) {
    next(err);
  }
});

exporterRfqRoutes.patch('/:id/read', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid RFQ ID.' });
      return;
    }
    const db = getDb();
    const now = new Date().toISOString();
    const upd = await db.run(
      'UPDATE rfqs SET exporter_read_at = COALESCE(exporter_read_at, ?) WHERE id = ? AND exporter_id = ?',
      [now, id, req.user!.id]
    );
    if (upd.changes === 0) {
      res.status(404).json({ error: 'RFQ not found.' });
      return;
    }
    // Also mark any matching unread rfq_received notification as read
    await db
      .run(
        `UPDATE notifications SET is_read = 1, read_at = COALESCE(read_at, ?)
         WHERE user_id = ? AND entity_type = 'rfq' AND entity_id = ? AND type = 'rfq_received'`,
        [now, req.user!.id, id]
      )
      .catch(() => {});
    const row = await db.get<{ exporter_read_at: string | null }>(
      'SELECT exporter_read_at FROM rfqs WHERE id = ?',
      [id]
    );
    res.json({ id, exporter_read_at: row?.exporter_read_at || now });
  } catch (err) {
    next(err);
  }
});

exporterRfqRoutes.post('/:id/respond', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid RFQ ID.' });
      return;
    }
    const parsed = respondRfqSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Validation failed.' });
      return;
    }
    const db = getDb();
    const existing = await db.get<RfqRow>(
      'SELECT * FROM rfqs WHERE id = ? AND exporter_id = ?',
      [id, req.user!.id]
    );
    if (!existing) {
      res.status(404).json({ error: 'RFQ not found.' });
      return;
    }
    const d = parsed.data;
    if (d.status === 'Quoted' && (d.quoted_unit_price === null || d.quoted_unit_price === undefined)) {
      res.status(400).json({ error: 'Quoted price is required when setting status to Quoted.' });
      return;
    }
    const hasPrice = d.quoted_unit_price !== null && d.quoted_unit_price !== undefined;
    const now = new Date().toISOString();
    await db.run(
      `UPDATE rfqs
       SET status = ?, exporter_response = ?, quoted_unit_price = ?, quoted_currency = ?,
           quoted_price_unit = ?, quoted_moq = ?, estimated_delivery = ?, additional_terms = ?,
           responded_at = ?, exporter_read_at = COALESCE(exporter_read_at, ?), updated_at = ?
       WHERE id = ? AND exporter_id = ?`,
      [
        d.status,
        d.exporter_response,
        hasPrice ? d.quoted_unit_price : null,
        hasPrice ? d.quoted_currency : '',
        hasPrice ? d.quoted_price_unit : '',
        d.quoted_moq,
        d.estimated_delivery,
        d.additional_terms,
        now,
        now,
        now,
        id,
        req.user!.id,
      ]
    );
    const unitLabel = d.quoted_price_unit ? `/${d.quoted_price_unit}` : '/unit';
    const summaryPrice = hasPrice ? ` — ${d.quoted_currency} ${d.quoted_unit_price}${unitLabel}` : '';
    await recordRfqEvent(db, {
      rfqId: id,
      actorRole: 'EXPORTER',
      eventType: d.status === 'Quoted' ? 'quoted' : 'responded',
      status: d.status,
      summary: `Exporter set status to ${d.status}${summaryPrice}.`,
      responseBody: d.exporter_response,
      quotedUnitPrice: hasPrice ? d.quoted_unit_price : null,
      quotedCurrency: hasPrice ? d.quoted_currency : '',
      quotedPriceUnit: hasPrice ? d.quoted_price_unit : '',
    });
    const updated = await db.get<RfqRow>('SELECT * FROM rfqs WHERE id = ?', [id]);
    // Notify the buyer when the exporter responds to their RFQ
    if (updated) {
      try {
        const prod = await db.get<{ name: string }>('SELECT name FROM products WHERE id = ?', [
          existing.product_id,
        ]);
        const priceNote = hasPrice ? ` (${d.quoted_unit_price} ${d.quoted_currency}${unitLabel})` : '';
        await createNotification(db, {
          userId: Number(existing.buyer_id),
          type: 'rfq_responded',
          title: `RFQ update: ${d.status}`,
          message: `The exporter responded to your inquiry for ${prod?.name || 'your product'}${priceNote}.`,
          linkPath: '/buyer/rfqs',
          entityType: 'rfq',
          entityId: id,
        });
      } catch {
        // Do not block RFQ response
      }
    }
    res.json({
      ...(updated as unknown as Record<string, unknown>),
      emailDelivered: false,
    });
  } catch (err) {
    next(err);
  }
});
