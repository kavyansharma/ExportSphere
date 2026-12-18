import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/index.js';
import type { CampaignRow } from '../types.js';

const router = Router();

const campaignSchema = z.object({
  name: z.string().trim().min(1, 'Campaign name is required').max(200),
  description: z.string().trim().max(1000).optional().default(''),
  product_focus: z.string().trim().max(120).optional().default('Singing Bowls'),
  target_region: z.string().trim().max(200).optional().default('United States'),
  status: z.enum(['Draft', 'Active', 'Paused', 'Completed']).optional().default('Draft'),
  subject_template: z.string().trim().max(300).optional().default(''),
  body_template: z.string().trim().max(15000).optional().default(''),
  attach_pdf: z.boolean().optional().default(true),
});

router.get('/', async (req, res, next) => {
  try {
    const db = getDb();
    const ownerId = req.user!.id;
    const campaigns = await db.query<CampaignRow>(
      'SELECT * FROM campaigns WHERE owner_id = ? ORDER BY created_at DESC, id DESC',
      [ownerId]
    );

    const enriched = await Promise.all(
      campaigns.map(async (c) => {
        const recStats = await db.get<{
          recipients: number;
          interested: number;
        }>(
          `SELECT
             COUNT(*) AS recipients,
             SUM(CASE WHEN cr.status = 'Interested' OR l.outreach_status = 'Interested' THEN 1 ELSE 0 END) AS interested
           FROM campaign_recipients cr
           JOIN leads l ON l.id = cr.lead_id
           WHERE cr.campaign_id = ?`,
          [c.id]
        );
        const emailStats = await db.get<{
          sent: number;
          replied: number;
          drafts: number;
          bounced: number;
        }>(
          `SELECT
             SUM(CASE WHEN status IN ('sent', 'replied', 'bounced') THEN 1 ELSE 0 END) AS sent,
             SUM(CASE WHEN status = 'replied' THEN 1 ELSE 0 END) AS replied,
             SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) AS drafts,
             SUM(CASE WHEN status = 'bounced' THEN 1 ELSE 0 END) AS bounced
           FROM outreach_emails
           WHERE campaign_id = ?`,
          [c.id]
        );
        return {
          ...c,
          stats: {
            recipients: Number(recStats?.recipients ?? 0),
            sent: Number(emailStats?.sent ?? 0),
            replied: Number(emailStats?.replied ?? 0),
            drafts: Number(emailStats?.drafts ?? 0),
            bounced: Number(emailStats?.bounced ?? 0),
            interested: Number(recStats?.interested ?? 0),
          },
        };
      })
    );

    res.json({ items: enriched });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid campaign ID.' });
      return;
    }
    const db = getDb();
    const ownerId = req.user!.id;
    const campaign = await db.get<CampaignRow>(
      'SELECT * FROM campaigns WHERE id = ? AND owner_id = ?',
      [id, ownerId]
    );
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found' });
      return;
    }
    const recipients = await db.query(
      `SELECT cr.id AS recipient_row_id, cr.status AS campaign_status, cr.added_at,
              l.id AS lead_id, l.buyer_name, l.company_name, l.email, l.city, l.state,
              l.country, l.product_interest, l.email_verification_status,
              l.ai_classification, l.outreach_status, l.is_sample
       FROM campaign_recipients cr
       JOIN leads l ON l.id = cr.lead_id
       WHERE cr.campaign_id = ?
       ORDER BY cr.added_at DESC`,
      [id]
    );
    const emails = await db.query<{ status: string }>(
      'SELECT * FROM outreach_emails WHERE campaign_id = ? ORDER BY created_at DESC',
      [id]
    );
    const stats = {
      recipients: recipients.length,
      sent: emails.filter((e) => ['sent', 'replied', 'bounced'].includes(e.status)).length,
      replied: emails.filter((e) => e.status === 'replied').length,
      drafts: emails.filter((e) => e.status === 'draft').length,
      bounced: emails.filter((e) => e.status === 'bounced').length,
      interested: recipients.filter((r) => {
        const row = r as { campaign_status?: string; outreach_status?: string };
        return row.campaign_status === 'Interested' || row.outreach_status === 'Interested';
      }).length,
    };
    res.json({ ...campaign, stats, recipients, emails });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const parsed = campaignSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Validation failed' });
      return;
    }
    const d = parsed.data;
    const db = getDb();
    const ownerId = req.user!.id;
    const now = new Date().toISOString();
    const resIns = await db.run(
      `INSERT INTO campaigns (
        owner_id, name, description, product_focus, target_region, status,
        subject_template, body_template, attach_pdf, is_sample, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      [
        ownerId,
        d.name,
        d.description,
        d.product_focus,
        d.target_region,
        d.status,
        d.subject_template,
        d.body_template,
        d.attach_pdf ? 1 : 0,
        now,
        now,
      ]
    );
    const created = await db.get<CampaignRow>('SELECT * FROM campaigns WHERE id = ?', [
      resIns.lastInsertRowid,
    ]);
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid campaign ID.' });
      return;
    }
    const parsed = campaignSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Validation failed' });
      return;
    }
    const db = getDb();
    const ownerId = req.user!.id;
    const existing = await db.get<CampaignRow>(
      'SELECT * FROM campaigns WHERE id = ? AND owner_id = ?',
      [id, ownerId]
    );
    if (!existing) {
      res.status(404).json({ error: 'Campaign not found' });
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
    if (d.description !== undefined) assign('description', d.description);
    if (d.product_focus !== undefined) assign('product_focus', d.product_focus);
    if (d.target_region !== undefined) assign('target_region', d.target_region);
    if (d.status !== undefined) assign('status', d.status);
    if (d.subject_template !== undefined) assign('subject_template', d.subject_template);
    if (d.body_template !== undefined) assign('body_template', d.body_template);
    if (d.attach_pdf !== undefined) assign('attach_pdf', d.attach_pdf ? 1 : 0);
    assign('updated_at', new Date().toISOString());
    vals.push(id, ownerId);

    await db.run(`UPDATE campaigns SET ${fields.join(', ')} WHERE id = ? AND owner_id = ?`, vals);
    const updated = await db.get<CampaignRow>(
      'SELECT * FROM campaigns WHERE id = ? AND owner_id = ?',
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
      res.status(400).json({ error: 'Invalid campaign ID.' });
      return;
    }
    const db = getDb();
    const resDel = await db.run('DELETE FROM campaigns WHERE id = ? AND owner_id = ?', [
      id,
      req.user!.id,
    ]);
    if (resDel.changes === 0) {
      res.status(404).json({ error: 'Campaign not found' });
      return;
    }
    res.json({ deleted: true, id });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/recipients', async (req, res, next) => {
  try {
    const campaignId = Number(req.params.id);
    if (!Number.isInteger(campaignId) || campaignId <= 0) {
      res.status(400).json({ error: 'Invalid campaign ID.' });
      return;
    }
    const leadIds = Array.isArray(req.body?.leadIds)
      ? req.body.leadIds.map(Number).filter((n: number) => Number.isInteger(n) && n > 0)
      : [];
    if (leadIds.length === 0 || leadIds.length > 500) {
      res.status(400).json({ error: 'Select between 1 and 500 leads to add.' });
      return;
    }
    const db = getDb();
    const ownerId = req.user!.id;
    const camp = await db.get<{ id: number }>(
      'SELECT id FROM campaigns WHERE id = ? AND owner_id = ?',
      [campaignId, ownerId]
    );
    if (!camp) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    const placeholders = leadIds.map(() => '?').join(',');
    const existingLeads = await db.query<{ id: number }>(
      `SELECT id FROM leads WHERE owner_id = ? AND id IN (${placeholders})`,
      [ownerId, ...leadIds]
    );
    const validIds = existingLeads.map((l) => Number(l.id));
    if (validIds.length === 0) {
      res.status(404).json({ error: 'None of the selected leads exist.' });
      return;
    }
    const now = new Date().toISOString();
    let added = 0;
    for (const lid of validIds) {
      const resIns = await db.run(
        `INSERT INTO campaign_recipients (owner_id, campaign_id, lead_id, status, added_at)
         VALUES (?, ?, ?, 'Pending', ?)
         ON CONFLICT(campaign_id, lead_id) DO NOTHING`,
        [ownerId, campaignId, lid, now]
      );
      if (resIns.changes > 0) added += 1;
    }
    res.json({ added, skippedMissing: leadIds.length - validIds.length });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id/recipients/:leadId', async (req, res, next) => {
  try {
    const campaignId = Number(req.params.id);
    const leadId = Number(req.params.leadId);
    if (!Number.isInteger(campaignId) || campaignId <= 0 || !Number.isInteger(leadId) || leadId <= 0) {
      res.status(400).json({ error: 'Invalid campaign or lead ID.' });
      return;
    }
    const db = getDb();
    const camp = await db.get<{ id: number }>(
      'SELECT id FROM campaigns WHERE id = ? AND owner_id = ?',
      [campaignId, req.user!.id]
    );
    if (!camp) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    await db.run('DELETE FROM campaign_recipients WHERE campaign_id = ? AND lead_id = ?', [
      campaignId,
      leadId,
    ]);
    res.json({ removed: true });
  } catch (err) {
    next(err);
  }
});

export default router;
