import { Router } from 'express';
import { getDb } from '../db/index.js';
import { verifyEmailAddress } from '../services/emailVerifier.service.js';
import { logLeadActivity } from '../services/activity.helper.js';
import type { LeadRow } from '../types.js';

const router = Router();

router.get('/summary', async (req, res, next) => {
  try {
    const db = getDb();
    const rows = await db.query<{ status: string; is_sample: number; count: number }>(`
      SELECT email_verification_status AS status, is_sample, COUNT(*) AS count
      FROM leads
      WHERE owner_id = ?
      GROUP BY email_verification_status, is_sample
    `, [req.user!.id]);
    const counts: Record<string, number> = {
      Verified: 0,
      Invalid: 0,
      Pending: 0,
      Unknown: 0,
    };
    const realCounts: Record<string, number> = {
      Verified: 0,
      Invalid: 0,
      Pending: 0,
      Unknown: 0,
    };
    const sampleCounts: Record<string, number> = {
      Verified: 0,
      Invalid: 0,
      Pending: 0,
      Unknown: 0,
    };
    for (const r of rows) {
      const c = Number(r.count);
      counts[r.status] = (counts[r.status] || 0) + c;
      if (Number(r.is_sample) === 1) {
        sampleCounts[r.status] = (sampleCounts[r.status] || 0) + c;
      } else {
        realCounts[r.status] = (realCounts[r.status] || 0) + c;
      }
    }
    res.json({
      counts,
      realCounts,
      sampleCounts,
      method:
        'RFC syntax validation, disposable provider check, and live DNS MX lookup (SMTP mailbox handshake is not enabled; reserved .example sample domains are never counted as real verified emails).',
    });
  } catch (err) {
    next(err);
  }
});

router.post('/verify', async (req, res, next) => {
  try {
    const leadIds = Array.isArray(req.body?.leadIds)
      ? req.body.leadIds.map(Number).filter((n: number) => Number.isInteger(n) && n > 0)
      : [];

    if (leadIds.length === 0 || leadIds.length > 200) {
      res.status(400).json({ error: 'Select between 1 and 200 leads to verify.' });
      return;
    }

    const db = getDb();
    const ownerId = req.user!.id;
    const placeholders = leadIds.map(() => '?').join(',');
    const leads = await db.query<LeadRow>(
      `SELECT id, buyer_name, company_name, email FROM leads WHERE owner_id = ? AND id IN (${placeholders})`,
      [ownerId, ...leadIds]
    );
    if (leads.length === 0) {
      res.status(404).json({ error: 'None of the selected leads were found.' });
      return;
    }

    const results = [];
    for (const lead of leads) {
      if (!lead.email || !lead.email.trim()) {
        const checkedAt = new Date().toISOString();
        const reason = 'No email address on file for this lead.';
        await db.run(
          `UPDATE leads
           SET email_verification_status = 'Unknown', email_verification_reason = ?,
               email_verified_at = ?, updated_at = ?
           WHERE id = ? AND owner_id = ?`,
          [reason, checkedAt, checkedAt, lead.id, ownerId]
        );
        results.push({
          leadId: lead.id,
          email: '',
          company_name: lead.company_name,
          status: 'Unknown' as const,
          reason,
          checkedAt,
          checks: { syntax: false, disposable: false, sampleDomain: false, mxFound: null },
        });
        continue;
      }
      const result = await verifyEmailAddress(lead.email);
      await db.run(
        `UPDATE leads
         SET email_verification_status = ?, email_verification_reason = ?,
             email_verified_at = ?, updated_at = ?
         WHERE id = ? AND owner_id = ?`,
        [result.status, result.reason, result.checkedAt, result.checkedAt, lead.id, ownerId]
      );
      await logLeadActivity(
        db,
        ownerId,
        lead.id,
        'verified',
        `Email check result: ${result.status === 'Verified' ? 'Domain MX Verified' : result.status}.`
      );
      results.push({
        leadId: lead.id,
        email: lead.email,
        company_name: lead.company_name,
        ...result,
      });
    }

    res.json({ verifiedCount: results.length, results });
  } catch (err) {
    next(err);
  }
});

router.post('/check-address', async (req, res, next) => {
  try {
    const email = String(req.body?.email || '').trim();
    if (!email) {
      res.status(400).json({ error: 'Please enter an email address to check.' });
      return;
    }
    const result = await verifyEmailAddress(email);
    res.json({ email, ...result });
  } catch (err) {
    next(err);
  }
});

export default router;
