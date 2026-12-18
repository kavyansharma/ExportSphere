import path from 'node:path';
import fs from 'node:fs';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { isGmailConfigured, PRODUCT_UPLOADS_DIR, UPLOADS_DIR } from '../config.js';
import { getDb } from '../db/index.js';
import { combinedRateLimit } from '../middleware/auth.middleware.js';
import { logLeadActivity } from '../services/activity.helper.js';
import { getGmailStatusDetails, sendViaGmail } from '../services/gmail.service.js';
import { getAllSettings } from '../services/settings.helper.js';
import type { EmailTemplateRow, LeadRow, OutreachEmailRow, SuppressedEmailRow } from '../types.js';

const router = Router();

const outreachSendLimiter = combinedRateLimit('outreach_send', {
  userMax: 25,
  ipMax: 50,
  windowMs: 60 * 60 * 1000,
});

function rateLimitSendsOnly(req: Request, res: Response, next: NextFunction) {
  if (req.body && req.body.action === 'send') {
    return outreachSendLimiter(req, res, next);
  }
  return next();
}

const composeSchema = z.object({
  leadIds: z.array(z.number().int().positive()).min(1, 'Select at least one buyer').max(200),
  campaignId: z.number().int().positive().nullable().optional(),
  productId: z.number().int().positive().nullable().optional(),
  subject: z.string().trim().min(1, 'Subject is required').max(300),
  body: z.string().trim().min(1, 'Email body is required').max(15000),
  attachPdf: z.boolean().optional().default(false),
  skipDuplicates: z.boolean().optional().default(true),
  appendSignature: z.boolean().optional().default(true),
  approved: z.boolean().optional().default(false),
  followUpAt: z
    .string()
    .trim()
    .max(30)
    .refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}/.test(v), {
      message: 'Follow-up date must be in YYYY-MM-DD format',
    })
    .nullable()
    .optional()
    .transform((v) => (v && v.trim() ? v.trim().slice(0, 10) : null)),
  action: z.enum(['draft', 'send']).optional().default('draft'),
});

const templateSchema = z.object({
  name: z.string().trim().min(1, 'Template name is required').max(120),
  subject: z.string().trim().min(1, 'Subject is required').max(300),
  body: z.string().trim().min(1, 'Body is required').max(15000),
  product_id: z.number().int().positive().nullable().optional().default(null),
  attach_product_pdf: z.boolean().optional().default(false),
});

const suppressionSchema = z.object({
  email: z.string().trim().email('Valid email address is required').max(200),
  reason: z.string().trim().max(240).optional().default('Unsubscribed / Do not contact'),
});

function renderTemplate(template: string, lead: LeadRow, senderCompany: string): string {
  return template
    .replace(/\{\{\s*buyer_name\s*\}\}/gi, lead.buyer_name || '')
    .replace(/\{\{\s*first_name\s*\}\}/gi, (lead.buyer_name || '').split(' ')[0] || '')
    .replace(/\{\{\s*company_name\s*\}\}/gi, lead.company_name || '')
    .replace(/\{\{\s*product_interest\s*\}\}/gi, lead.product_interest || '')
    .replace(/\{\{\s*city\s*\}\}/gi, lead.city || '')
    .replace(/\{\{\s*state\s*\}\}/gi, lead.state || '')
    .replace(/\{\{\s*country\s*\}\}/gi, lead.country || '')
    .replace(/\{\{\s*sender_company\s*\}\}/gi, senderCompany || '');
}

router.get('/status', async (_req, res) => {
  res.json(getGmailStatusDetails());
});

// ── Saved Email Templates ──────────────────────────────────────────────
router.get('/templates', async (req, res, next) => {
  try {
    const db = getDb();
    const items = await db.query<EmailTemplateRow & { product_name?: string | null }>(
      `SELECT t.*, p.name AS product_name
       FROM email_templates t
       LEFT JOIN products p ON p.id = t.product_id AND p.exporter_id = t.owner_id
       WHERE t.owner_id = ?
       ORDER BY t.updated_at DESC, t.id DESC`,
      [req.user!.id]
    );
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

router.post('/templates', async (req, res, next) => {
  try {
    const parsed = templateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Validation failed' });
      return;
    }
    const db = getDb();
    const ownerId = req.user!.id;
    const d = parsed.data;
    let validProductId: number | null = null;
    if (d.product_id) {
      const p = await db.get<{ id: number }>(
        'SELECT id FROM products WHERE id = ? AND exporter_id = ?',
        [d.product_id, ownerId]
      );
      if (p) validProductId = p.id;
    }
    const now = new Date().toISOString();
    const ins = await db.run(
      `INSERT INTO email_templates (owner_id, product_id, name, subject, body, attach_product_pdf, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [ownerId, validProductId, d.name, d.subject, d.body, d.attach_product_pdf ? 1 : 0, now, now]
    );
    const created = await db.get<EmailTemplateRow>(
      'SELECT * FROM email_templates WHERE id = ? AND owner_id = ?',
      [ins.lastInsertRowid, ownerId]
    );
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.put('/templates/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid template ID.' });
      return;
    }
    const parsed = templateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Validation failed' });
      return;
    }
    const db = getDb();
    const ownerId = req.user!.id;
    const existing = await db.get<EmailTemplateRow>(
      'SELECT * FROM email_templates WHERE id = ? AND owner_id = ?',
      [id, ownerId]
    );
    if (!existing) {
      res.status(404).json({ error: 'Template not found.' });
      return;
    }
    const d = parsed.data;
    let validProductId: number | null = null;
    if (d.product_id) {
      const p = await db.get<{ id: number }>(
        'SELECT id FROM products WHERE id = ? AND exporter_id = ?',
        [d.product_id, ownerId]
      );
      if (p) validProductId = p.id;
    }
    const now = new Date().toISOString();
    await db.run(
      `UPDATE email_templates
       SET product_id = ?, name = ?, subject = ?, body = ?, attach_product_pdf = ?, updated_at = ?
       WHERE id = ? AND owner_id = ?`,
      [validProductId, d.name, d.subject, d.body, d.attach_product_pdf ? 1 : 0, now, id, ownerId]
    );
    const updated = await db.get<EmailTemplateRow>(
      'SELECT * FROM email_templates WHERE id = ? AND owner_id = ?',
      [id, ownerId]
    );
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.delete('/templates/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid template ID.' });
      return;
    }
    const db = getDb();
    const del = await db.run('DELETE FROM email_templates WHERE id = ? AND owner_id = ?', [
      id,
      req.user!.id,
    ]);
    if (del.changes === 0) {
      res.status(404).json({ error: 'Template not found.' });
      return;
    }
    res.json({ deleted: true, id });
  } catch (err) {
    next(err);
  }
});

// ── Unsubscribe / Suppression List ─────────────────────────────────────
router.get('/suppression', async (req, res, next) => {
  try {
    const db = getDb();
    const items = await db.query<SuppressedEmailRow>(
      'SELECT * FROM suppressed_emails WHERE owner_id = ? ORDER BY created_at DESC, id DESC',
      [req.user!.id]
    );
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

router.post('/suppression', async (req, res, next) => {
  try {
    const parsed = suppressionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Validation failed' });
      return;
    }
    const db = getDb();
    const ownerId = req.user!.id;
    const email = parsed.data.email.toLowerCase();
    const existing = await db.get<{ id: number }>(
      'SELECT id FROM suppressed_emails WHERE owner_id = ? AND LOWER(email) = ?',
      [ownerId, email]
    );
    if (existing) {
      res.status(409).json({ error: `"${email}" is already on your suppression list.` });
      return;
    }
    const now = new Date().toISOString();
    const ins = await db.run(
      'INSERT INTO suppressed_emails (owner_id, email, reason, created_at) VALUES (?, ?, ?, ?)',
      [ownerId, email, parsed.data.reason, now]
    );
    const created = await db.get<SuppressedEmailRow>(
      'SELECT * FROM suppressed_emails WHERE id = ? AND owner_id = ?',
      [ins.lastInsertRowid, ownerId]
    );
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.delete('/suppression/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid suppression record ID.' });
      return;
    }
    const db = getDb();
    const del = await db.run('DELETE FROM suppressed_emails WHERE id = ? AND owner_id = ?', [
      id,
      req.user!.id,
    ]);
    if (del.changes === 0) {
      res.status(404).json({ error: 'Suppression entry not found.' });
      return;
    }
    res.json({ deleted: true, id });
  } catch (err) {
    next(err);
  }
});

router.get('/history', async (req, res, next) => {
  try {
    const db = getDb();
    const status = String(req.query.status || '').trim();
    const campaignId = req.query.campaign_id ? Number(req.query.campaign_id) : null;
    const q = String(req.query.q || '').trim().toLowerCase();

    const where: string[] = ['oe.owner_id = ?'];
    const params: unknown[] = [req.user!.id];

    if (status) {
      where.push('oe.status = ?');
      params.push(status);
    }
    if (campaignId && Number.isInteger(campaignId)) {
      where.push('oe.campaign_id = ?');
      params.push(campaignId);
    }
    if (q) {
      where.push(
        '(LOWER(oe.recipient_name) LIKE ? OR LOWER(oe.recipient_email) LIKE ? OR LOWER(oe.company_name) LIKE ? OR LOWER(oe.subject) LIKE ?)'
      );
      const like = `%${q}%`;
      params.push(like, like, like, like);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const items = await db.query(
      `SELECT oe.*, c.name AS campaign_name
       FROM outreach_emails oe
       LEFT JOIN campaigns c ON c.id = oe.campaign_id
       ${whereSql}
       ORDER BY oe.created_at DESC, oe.id DESC`,
      params
    );

    res.json({ items });
  } catch (err) {
    next(err);
  }
});

router.post('/check-duplicates', async (req, res, next) => {
  try {
    const leadIds = Array.isArray(req.body?.leadIds)
      ? req.body.leadIds.map(Number).filter((n: number) => Number.isInteger(n))
      : [];
    const campaignId = req.body?.campaignId ? Number(req.body.campaignId) : null;

    if (leadIds.length === 0) {
      res.json({ duplicates: [] });
      return;
    }

    const db = getDb();
    const ownerId = req.user!.id;
    const placeholders = leadIds.map(() => '?').join(',');
    const params: unknown[] = [ownerId, ...leadIds];
    let campaignFilter = '';
    if (campaignId && Number.isInteger(campaignId)) {
      campaignFilter = "AND (campaign_id = ? OR status IN ('sent', 'replied'))";
      params.push(campaignId);
    } else {
      campaignFilter = "AND status IN ('sent', 'replied', 'queued')";
    }

    const rows = await db.query<{
      lead_id: number;
      recipient_email: string;
      company_name: string;
      status: string;
      sent_at: string | null;
      subject: string;
    }>(
      `SELECT lead_id, recipient_email, company_name, status, sent_at, subject
       FROM outreach_emails
       WHERE owner_id = ? AND lead_id IN (${placeholders}) ${campaignFilter}
       ORDER BY created_at DESC`,
      params
    );

    const seen = new Set<number>();
    const duplicates = [];
    for (const r of rows) {
      if (!seen.has(Number(r.lead_id))) {
        seen.add(Number(r.lead_id));
        duplicates.push(r);
      }
    }

    res.json({ duplicates });
  } catch (err) {
    next(err);
  }
});

router.post('/compose', rateLimitSendsOnly, async (req, res, next) => {
  try {
    const parsed = composeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Validation failed' });
      return;
    }

    const {
      leadIds,
      campaignId,
      productId,
      subject,
      body,
      attachPdf,
      skipDuplicates,
      appendSignature,
      approved,
      followUpAt,
      action,
    } = parsed.data;

    if (action === 'send' && !approved) {
      res.status(400).json({
        code: 'APPROVAL_REQUIRED',
        error: 'Please review the preview and tick the approval checkbox before sending emails.',
      });
      return;
    }

    // Never simulate successful Gmail delivery when Gmail is not connected!
    if (action === 'send' && !isGmailConfigured()) {
      const status = getGmailStatusDetails();
      res.status(412).json({
        code: 'GMAIL_NOT_CONFIGURED',
        error: `Gmail is not connected (missing: ${status.missing.join(
          ', '
        )}). No emails were sent. Configure Gmail OAuth credentials in .env or click "Save as Draft".`,
        missing: status.missing,
      });
      return;
    }

    const db = getDb();
    const ownerId = req.user!.id;
    if (campaignId) {
      const camp = await db.get<{ id: number }>(
        'SELECT id FROM campaigns WHERE id = ? AND owner_id = ?',
        [campaignId, ownerId]
      );
      if (!camp) {
        res.status(404).json({ error: 'Selected campaign was not found.' });
        return;
      }
    }
    const settings = await getAllSettings(db, ownerId);
    const senderCompany = settings.company_name || 'Your Export Company';
    const signature = appendSignature && settings.company_signature ? `\n\n${settings.company_signature}` : '';

    let attachmentName: string | null = null;
    let attachmentPath: string | null = null;
    let validProductId: number | null = null;
    if (productId) {
      const prod = await db.get<{
        id: number;
        catalogue_filename: string;
        catalogue_original_name: string;
      }>(
        'SELECT id, catalogue_filename, catalogue_original_name FROM products WHERE id = ? AND exporter_id = ?',
        [productId, ownerId]
      );
      if (prod) {
        validProductId = prod.id;
        if (attachPdf && prod.catalogue_filename) {
          const candidate = path.join(PRODUCT_UPLOADS_DIR, path.basename(prod.catalogue_filename));
          if (fs.existsSync(candidate)) {
            attachmentPath = candidate;
            attachmentName = prod.catalogue_original_name || prod.catalogue_filename;
          }
        }
      }
    }
    if (attachPdf && !attachmentPath && settings.presentation_pdf_filename) {
      const candidate = path.join(UPLOADS_DIR, path.basename(settings.presentation_pdf_filename));
      if (fs.existsSync(candidate)) {
        attachmentPath = candidate;
        attachmentName =
          settings.presentation_pdf_original_name || settings.presentation_pdf_filename;
      }
    }

    const suppressedRows = await db.query<{ email: string }>(
      'SELECT LOWER(email) AS email FROM suppressed_emails WHERE owner_id = ?',
      [ownerId]
    );
    const suppressedSet = new Set(suppressedRows.map((r) => r.email));

    const placeholders = leadIds.map(() => '?').join(',');
    const leads = await db.query<LeadRow>(
      `SELECT * FROM leads WHERE owner_id = ? AND id IN (${placeholders})`,
      [ownerId, ...leadIds]
    );
    if (leads.length === 0) {
      res.status(404).json({ error: 'None of the selected buyer leads were found.' });
      return;
    }

    const now = new Date().toISOString();
    const results: Array<{
      leadId: number;
      email: string;
      status: string;
      reason?: string;
    }> = [];

    for (const lead of leads) {
      if (!lead.email || !lead.email.trim()) {
        results.push({
          leadId: lead.id,
          email: '',
          status: 'skipped_no_email',
          reason: `No email address on file for ${lead.company_name}.`,
        });
        continue;
      }
      if (suppressedSet.has(lead.email.trim().toLowerCase())) {
        results.push({
          leadId: lead.id,
          email: lead.email,
          status: 'skipped_suppressed',
          reason: `${lead.email} is on your unsubscribe/suppression list.`,
        });
        continue;
      }
      if (skipDuplicates) {
        const dupSql = campaignId
          ? `SELECT id, status FROM outreach_emails
             WHERE owner_id = ? AND lead_id = ? AND (status IN ('sent', 'replied', 'queued') OR (campaign_id = ? AND status != 'failed'))
             LIMIT 1`
          : `SELECT id, status FROM outreach_emails
             WHERE owner_id = ? AND lead_id = ? AND status IN ('sent', 'replied', 'queued')
             LIMIT 1`;
        const dup = await db.get<{ id: number; status: string }>(
          dupSql,
          campaignId ? [ownerId, lead.id, campaignId] : [ownerId, lead.id]
        );
        if (dup) {
          results.push({
            leadId: lead.id,
            email: lead.email,
            status: 'skipped_duplicate',
            reason: `Duplicate outreach skipped (existing status: ${dup.status}).`,
          });
          continue;
        }
      }

      const renderedSubject = renderTemplate(subject, lead, senderCompany);
      const renderedBody = renderTemplate(body, lead, senderCompany) + signature;

      const approvedAt = approved ? now : null;

      if (action === 'draft') {
        await db.run(
          `INSERT INTO outreach_emails (
            owner_id, campaign_id, lead_id, product_id, recipient_name, recipient_email, company_name,
            subject, body, attachment_name, status, provider, error_message,
            follow_up_at, approved_at, is_sample, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', 'none', '', ?, ?, 0, ?, ?)`,
          [
            ownerId,
            campaignId ?? null,
            lead.id,
            validProductId,
            lead.buyer_name,
            lead.email,
            lead.company_name,
            renderedSubject,
            renderedBody,
            attachmentName,
            followUpAt ?? null,
            approvedAt,
            now,
            now,
          ]
        );
        if (lead.outreach_status === 'New') {
          await db.run(
            'UPDATE leads SET outreach_status = ?, updated_at = ? WHERE id = ? AND owner_id = ?',
            ['Drafted', now, lead.id, ownerId]
          );
        }
        if (followUpAt) {
          await db.run(
            'UPDATE leads SET follow_up_date = ?, updated_at = ? WHERE id = ? AND owner_id = ?',
            [followUpAt, now, lead.id, ownerId]
          );
        }
        if (campaignId) {
          await db.run(
            `INSERT INTO campaign_recipients (owner_id, campaign_id, lead_id, status, added_at)
             VALUES (?, ?, ?, 'Draft', ?)
             ON CONFLICT(campaign_id, lead_id) DO NOTHING`,
            [ownerId, campaignId, lead.id, now]
          );
        }
        await logLeadActivity(db, ownerId, lead.id, 'email_drafted', `Saved email draft: "${renderedSubject}".`);
        results.push({ leadId: lead.id, email: lead.email, status: 'draft' });
      } else {
        // Live Gmail send (only reachable when approved === true && isGmailConfigured() === true)
        try {
          const sent = await sendViaGmail({
            to: lead.email,
            subject: renderedSubject,
            body: renderedBody,
            attachmentPath,
            attachmentName,
          });
          await db.run(
            `INSERT INTO outreach_emails (
              owner_id, campaign_id, lead_id, product_id, recipient_name, recipient_email, company_name,
              subject, body, attachment_name, status, provider, provider_message_id,
              error_message, sent_at, follow_up_at, approved_at, is_sample, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'sent', ?, ?, '', ?, ?, ?, 0, ?, ?)`,
            [
              ownerId,
              campaignId ?? null,
              lead.id,
              validProductId,
              lead.buyer_name,
              lead.email,
              lead.company_name,
              renderedSubject,
              renderedBody,
              attachmentName,
              sent.provider,
              sent.messageId,
              now,
              followUpAt ?? null,
              approvedAt,
              now,
              now,
            ]
          );
          await db.run(
            'UPDATE leads SET outreach_status = ?, follow_up_date = COALESCE(?, follow_up_date), updated_at = ? WHERE id = ? AND owner_id = ?',
            ['Contacted', followUpAt ?? null, now, lead.id, ownerId]
          );
          if (campaignId) {
            await db.run(
              `INSERT INTO campaign_recipients (owner_id, campaign_id, lead_id, status, added_at)
               VALUES (?, ?, ?, 'Sent', ?)
               ON CONFLICT(campaign_id, lead_id) DO UPDATE SET status = 'Sent'`,
              [ownerId, campaignId, lead.id, now]
            );
          }
          await logLeadActivity(db, ownerId, lead.id, 'email_sent', `Sent email via Gmail: "${renderedSubject}".`);
          results.push({ leadId: lead.id, email: lead.email, status: 'sent' });
        } catch (err: unknown) {
          const msg = (err as Error).message;
          await db.run(
            `INSERT INTO outreach_emails (
              owner_id, campaign_id, lead_id, recipient_name, recipient_email, company_name,
              subject, body, attachment_name, status, provider, error_message,
              is_sample, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'failed', 'gmail', ?, 0, ?, ?)`,
            [
              ownerId,
              campaignId ?? null,
              lead.id,
              lead.buyer_name,
              lead.email,
              lead.company_name,
              renderedSubject,
              renderedBody,
              attachmentName,
              msg,
              now,
              now,
            ]
          );
          results.push({ leadId: lead.id, email: lead.email, status: 'failed', reason: msg });
        }
      }
    }

    res.status(201).json({
      action,
      summary: {
        drafted: results.filter((r) => r.status === 'draft').length,
        sent: results.filter((r) => r.status === 'sent').length,
        failed: results.filter((r) => r.status === 'failed').length,
        skippedDuplicates: results.filter((r) => r.status === 'skipped_duplicate').length,
        skippedSuppressed: results.filter((r) => r.status === 'skipped_suppressed').length,
        skippedNoEmail: results.filter((r) => r.status === 'skipped_no_email').length,
      },
      results,
    });
  } catch (err) {
    next(err);
  }
});

const updateDraftSchema = z.object({
  subject: z.string().trim().min(1, 'Subject is required').max(300),
  body: z.string().trim().min(1, 'Email body is required').max(15000),
  campaignId: z.number().int().positive().nullable().optional(),
  productId: z.number().int().positive().nullable().optional(),
  attachmentName: z.string().trim().max(300).nullable().optional(),
  followUpAt: z
    .string()
    .trim()
    .max(30)
    .refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}/.test(v), {
      message: 'Follow-up date must be in YYYY-MM-DD format',
    })
    .nullable()
    .optional()
    .transform((v) => (v && v.trim() ? v.trim().slice(0, 10) : null)),
});

router.put('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid email record ID.' });
      return;
    }
    const parsed = updateDraftSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Validation failed' });
      return;
    }
    const db = getDb();
    const ownerId = req.user!.id;
    const existing = await db.get<OutreachEmailRow>(
      'SELECT * FROM outreach_emails WHERE id = ? AND owner_id = ?',
      [id, ownerId]
    );
    if (!existing) {
      res.status(404).json({ error: 'Draft not found.' });
      return;
    }
    if (existing.status !== 'draft') {
      res.status(400).json({ error: 'Only saved drafts can be edited.' });
      return;
    }
    const d = parsed.data;
    const now = new Date().toISOString();
    let validCampaignId: number | null = existing.campaign_id;
    if (d.campaignId !== undefined) {
      if (d.campaignId === null) {
        validCampaignId = null;
      } else {
        const c = await db.get<{ id: number }>(
          'SELECT id FROM campaigns WHERE id = ? AND owner_id = ?',
          [d.campaignId, ownerId]
        );
        validCampaignId = c ? c.id : null;
      }
    }
    let validProductId: number | null = existing.product_id ?? null;
    if (d.productId !== undefined) {
      if (d.productId === null) {
        validProductId = null;
      } else {
        const p = await db.get<{ id: number }>(
          'SELECT id FROM products WHERE id = ? AND exporter_id = ?',
          [d.productId, ownerId]
        );
        validProductId = p ? p.id : null;
      }
    }
    await db.run(
      `UPDATE outreach_emails
       SET subject = ?, body = ?, campaign_id = ?, product_id = ?,
           attachment_name = ?, follow_up_at = ?, updated_at = ?
       WHERE id = ? AND owner_id = ?`,
      [
        d.subject,
        d.body,
        validCampaignId,
        validProductId,
        d.attachmentName !== undefined ? d.attachmentName : existing.attachment_name,
        d.followUpAt !== undefined ? d.followUpAt : (existing.follow_up_at ?? null),
        now,
        id,
        ownerId,
      ]
    );
    const updated = await db.get<OutreachEmailRow>(
      'SELECT * FROM outreach_emails WHERE id = ? AND owner_id = ?',
      [id, ownerId]
    );
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/status', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid email record ID.' });
      return;
    }
    const status = String(req.body?.status || '').trim();
    const allowed = ['replied', 'bounced'];
    if (!allowed.includes(status)) {
      res.status(400).json({
        error: `Status update must be one of: ${allowed.join(', ')} (cannot manually mark unsent messages as delivered via Gmail).`,
      });
      return;
    }

    const db = getDb();
    const ownerId = req.user!.id;
    const existing = await db.get<OutreachEmailRow>(
      'SELECT * FROM outreach_emails WHERE id = ? AND owner_id = ?',
      [id, ownerId]
    );
    if (!existing) {
      res.status(404).json({ error: 'Email record not found' });
      return;
    }
    if (!['sent', 'replied', 'bounced'].includes(existing.status)) {
      res.status(400).json({
        error: `Cannot mark a "${existing.status}" email as "${status}". Only sent emails can be marked replied or bounced.`,
      });
      return;
    }

    const now = new Date().toISOString();
    const repliedAt = status === 'replied' ? now : existing.replied_at;
    await db.run(
      'UPDATE outreach_emails SET status = ?, replied_at = ?, updated_at = ? WHERE id = ? AND owner_id = ?',
      [status, repliedAt, now, id, ownerId]
    );

    if (status === 'replied') {
      await db.run(
        'UPDATE leads SET outreach_status = ?, updated_at = ? WHERE id = ? AND owner_id = ?',
        ['Replied', now, existing.lead_id, ownerId]
      );
      if (existing.campaign_id) {
        await db.run(
          'UPDATE campaign_recipients SET status = ? WHERE campaign_id = ? AND lead_id = ? AND owner_id = ?',
          ['Replied', existing.campaign_id, existing.lead_id, ownerId]
        );
      }
    } else if (status === 'bounced') {
      await db.run(
        'UPDATE leads SET outreach_status = ?, updated_at = ? WHERE id = ? AND owner_id = ?',
        ['Bounced', now, existing.lead_id, ownerId]
      );
    }

    const updated = await db.get<OutreachEmailRow>(
      'SELECT * FROM outreach_emails WHERE id = ? AND owner_id = ?',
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
      res.status(400).json({ error: 'Invalid email record ID.' });
      return;
    }
    const db = getDb();
    const resDel = await db.run('DELETE FROM outreach_emails WHERE id = ? AND owner_id = ?', [
      id,
      req.user!.id,
    ]);
    if (resDel.changes === 0) {
      res.status(404).json({ error: 'Email record not found' });
      return;
    }
    res.json({ deleted: true, id });
  } catch (err) {
    next(err);
  }
});

export default router;
