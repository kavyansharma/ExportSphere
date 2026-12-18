import { Router } from 'express';
import { getExternalProviderStatus } from '../config.js';
import { getDb } from '../db/index.js';
import { getGmailStatusDetails } from '../services/gmail.service.js';

const router = Router();

router.get('/', async (req, res, next) => {
  try {
    const db = getDb();
    const ownerId = req.user!.id;

    const today = new Date().toISOString().slice(0, 10);

    const kpiRow = await db.get<{
      total_buyers: number;
      verified_emails: number;
      verified_emails_real: number;
      verified_emails_sample: number;
      b2b_companies: number;
      interested_buyers: number;
      pending_followups: number;
      sample_buyers: number;
      real_buyers: number;
    }>(`
      SELECT
        COUNT(*) AS total_buyers,
        SUM(CASE WHEN email_verification_status = 'Verified' THEN 1 ELSE 0 END) AS verified_emails,
        SUM(CASE WHEN email_verification_status = 'Verified' AND is_sample = 0 THEN 1 ELSE 0 END) AS verified_emails_real,
        SUM(CASE WHEN email_verification_status = 'Verified' AND is_sample = 1 THEN 1 ELSE 0 END) AS verified_emails_sample,
        SUM(CASE WHEN ai_classification IN ('B2B Company', 'Distributor', 'Wholesaler', 'Importer', 'Retailer', 'Manufacturer') THEN 1 ELSE 0 END) AS b2b_companies,
        SUM(CASE WHEN outreach_status IN ('Interested', 'Responded', 'Replied', 'Negotiation', 'Converted') THEN 1 ELSE 0 END) AS interested_buyers,
        SUM(CASE WHEN outreach_status = 'Follow-up Pending' OR (follow_up_date IS NOT NULL AND follow_up_date != '' AND follow_up_date <= ?) THEN 1 ELSE 0 END) AS pending_followups,
        SUM(CASE WHEN is_sample = 1 THEN 1 ELSE 0 END) AS sample_buyers,
        SUM(CASE WHEN is_sample = 0 THEN 1 ELSE 0 END) AS real_buyers
      FROM leads
      WHERE owner_id = ?
    `, [today, ownerId]);

    const campaignRow = await db.get<{ active_campaigns: number }>(
      `SELECT COUNT(*) AS active_campaigns FROM campaigns WHERE owner_id = ? AND status = 'Active'`,
      [ownerId]
    );
    const rfqRow = await db.get<{ rfqs_received: number; rfqs_pending: number }>(
      `SELECT
        COUNT(*) AS rfqs_received,
        SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END) AS rfqs_pending
       FROM rfqs WHERE exporter_id = ?`,
      [ownerId]
    );

    const emailRow = await db.get<{
      emails_sent: number;
      emails_sent_sample: number;
      emails_sent_real: number;
      emails_replied: number;
      emails_draft: number;
    }>(`
      SELECT
        SUM(CASE WHEN status IN ('sent', 'replied', 'bounced') THEN 1 ELSE 0 END) AS emails_sent,
        SUM(CASE WHEN status IN ('sent', 'replied', 'bounced') AND is_sample = 1 THEN 1 ELSE 0 END) AS emails_sent_sample,
        SUM(CASE WHEN status IN ('sent', 'replied', 'bounced') AND is_sample = 0 THEN 1 ELSE 0 END) AS emails_sent_real,
        SUM(CASE WHEN status = 'replied' THEN 1 ELSE 0 END) AS emails_replied,
        SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) AS emails_draft
      FROM outreach_emails
      WHERE owner_id = ?
    `, [ownerId]);

    const byCountry = await db.query<{ name: string; value: number }>(`
      SELECT country AS name, COUNT(*) AS value
      FROM leads
      WHERE owner_id = ?
      GROUP BY country
      ORDER BY value DESC
    `, [ownerId]);

    const byCategory = await db.query<{ name: string; value: number }>(`
      SELECT product_interest AS name, COUNT(*) AS value
      FROM leads
      WHERE owner_id = ?
      GROUP BY product_interest
      ORDER BY value DESC
    `, [ownerId]);

    const bySource = await db.query<{ name: string; value: number }>(`
      SELECT lead_source AS name, COUNT(*) AS value
      FROM leads
      WHERE owner_id = ?
      GROUP BY lead_source
      ORDER BY value DESC
    `, [ownerId]);

    const byVerification = await db.query<{ name: string; value: number }>(`
      SELECT
        CASE
          WHEN email_verification_status = 'Verified' AND is_sample = 1 THEN 'Demo (Unverified)'
          ELSE email_verification_status
        END AS name,
        COUNT(*) AS value
      FROM leads
      WHERE owner_id = ?
      GROUP BY name
    `, [ownerId]);

    const byClassification = await db.query<{ name: string; value: number }>(`
      SELECT ai_classification AS name, COUNT(*) AS value
      FROM leads
      WHERE owner_id = ?
      GROUP BY ai_classification
      ORDER BY value DESC
    `, [ownerId]);

    // Outreach performance grouped into last 4 weeks from outreach_emails
    const allEmails = await db.query<{
      status: string;
      sent_at: string | null;
      replied_at: string | null;
      created_at: string;
    }>(`SELECT status, sent_at, replied_at, created_at FROM outreach_emails WHERE owner_id = ?`, [ownerId]);

    const now = Date.now();
    const weekBuckets = [
      { label: '4 Weeks Ago', start: now - 28 * 86_400_000, end: now - 21 * 86_400_000, sent: 0, replied: 0, bounced: 0, leads: 0 },
      { label: '3 Weeks Ago', start: now - 21 * 86_400_000, end: now - 14 * 86_400_000, sent: 0, replied: 0, bounced: 0, leads: 0 },
      { label: '2 Weeks Ago', start: now - 14 * 86_400_000, end: now - 7 * 86_400_000, sent: 0, replied: 0, bounced: 0, leads: 0 },
      { label: 'This Week', start: now - 7 * 86_400_000, end: now + 86_400_000, sent: 0, replied: 0, bounced: 0, leads: 0 },
    ];

    for (const em of allEmails) {
      if (em.status === 'sent' || em.status === 'replied' || em.status === 'bounced') {
        const ts = Date.parse(em.sent_at || em.created_at);
        const bucket = weekBuckets.find((b) => ts >= b.start && ts < b.end);
        if (bucket) {
          bucket.sent += 1;
          if (em.status === 'replied') bucket.replied += 1;
          if (em.status === 'bounced') bucket.bounced += 1;
        }
      }
    }

    const leadDates = await db.query<{ created_at: string }>(
      'SELECT created_at FROM leads WHERE owner_id = ?',
      [ownerId]
    );
    for (const l of leadDates) {
      const ts = Date.parse(l.created_at);
      const bucket = weekBuckets.find((b) => ts >= b.start && ts < b.end);
      if (bucket) bucket.leads += 1;
    }

    const upcomingFollowups = await db.query(
      `SELECT id, buyer_name, company_name, country, outreach_status, follow_up_date, product_interest
       FROM leads
       WHERE owner_id = ?
         AND ((follow_up_date IS NOT NULL AND follow_up_date != '') OR outreach_status = 'Follow-up Pending')
       ORDER BY CASE WHEN follow_up_date IS NULL OR follow_up_date = '' THEN 1 ELSE 0 END, follow_up_date ASC
       LIMIT 6`,
      [ownerId]
    );

    const recentLeads = await db.query(
      `SELECT id, buyer_name, company_name, city, state, country, product_interest,
              email_verification_status, ai_classification, outreach_status, is_sample, created_at
       FROM leads
       WHERE owner_id = ?
       ORDER BY created_at DESC, id DESC
       LIMIT 6`,
      [ownerId]
    );

    const recentOutreach = await db.query(
      `SELECT id, recipient_name, company_name, subject, status, is_sample, sent_at, created_at
       FROM outreach_emails
       WHERE owner_id = ?
       ORDER BY created_at DESC, id DESC
       LIMIT 5`,
      [ownerId]
    );

    const toNum = (v: unknown) => Number(v ?? 0);
    const providers = getExternalProviderStatus();
    const gmail = getGmailStatusDetails();

    res.json({
      kpis: {
        totalBuyers: toNum(kpiRow?.total_buyers),
        verifiedEmails: toNum(kpiRow?.verified_emails_real),
        verifiedEmailsReal: toNum(kpiRow?.verified_emails_real),
        verifiedEmailsSample: toNum(kpiRow?.verified_emails_sample),
        b2bCompanies: toNum(kpiRow?.b2b_companies),
        qualifiedB2bBuyers: toNum(kpiRow?.b2b_companies),
        emailsSent: toNum(emailRow?.emails_sent),
        emailsSentSample: toNum(emailRow?.emails_sent_sample),
        emailsSentReal: toNum(emailRow?.emails_sent_real),
        interestedBuyers: toNum(kpiRow?.interested_buyers),
        buyerResponses: toNum(emailRow?.emails_replied),
        pendingFollowups: toNum(kpiRow?.pending_followups),
        followupsDue: toNum(kpiRow?.pending_followups),
        activeCampaigns: toNum(campaignRow?.active_campaigns),
        rfqsReceived: toNum(rfqRow?.rfqs_received),
        rfqsPending: toNum(rfqRow?.rfqs_pending),
        emailsReplied: toNum(emailRow?.emails_replied),
        emailsDraft: toNum(emailRow?.emails_draft),
        sampleBuyers: toNum(kpiRow?.sample_buyers),
        realBuyers: toNum(kpiRow?.real_buyers),
      },
      charts: {
        byCountry: byCountry.map((r) => ({ name: r.name, value: toNum(r.value) })),
        byCategory: byCategory.map((r) => ({ name: r.name, value: toNum(r.value) })),
        bySource: bySource.map((r) => ({ name: r.name, value: toNum(r.value) })),
        byVerification: byVerification.map((r) => ({ name: r.name, value: toNum(r.value) })),
        byClassification: byClassification.map((r) => ({ name: r.name, value: toNum(r.value) })),
        leadAcquisition: weekBuckets.map(({ label, leads }) => ({ period: label, leads })),
        outreachPerformance: weekBuckets.map(({ label, sent, replied, bounced }) => ({
          period: label,
          sent,
          replied,
          bounced,
        })),
      },
      recentLeads,
      recentOutreach,
      upcomingFollowups,
      integrations: {
        gmail: { label: 'Gmail Outreach', configured: gmail.configured },
        gemini: { label: 'Gemini AI', configured: providers.gemini.configured },
        google_places: { label: 'Google Places', configured: providers.google_places.configured },
        hunter: { label: 'Hunter.io', configured: providers.hunter.configured },
        un_comtrade: { label: 'UN Comtrade', configured: providers.un_comtrade.configured, previewAvailable: true },
        us_census: { label: 'U.S. Census', configured: providers.us_census.configured },
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
