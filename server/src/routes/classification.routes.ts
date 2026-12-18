import { Router } from 'express';
import { z } from 'zod';
import { isGeminiConfigured } from '../config.js';
import { getDb } from '../db/index.js';
import { combinedRateLimit } from '../middleware/auth.middleware.js';
import { redactSecrets } from '../services/discoveryProviders.service.js';
import {
  ALLOWED_CLASSIFICATIONS,
  classifyWithGemini,
  runLocalRulePreview,
  type ClassificationOutput,
} from '../services/gemini.service.js';
import { getGeminiModel, getSetting } from '../services/settings.helper.js';
import { logLeadActivity } from '../services/activity.helper.js';
import type { LeadRow } from '../types.js';

const router = Router();

router.get('/summary', async (req, res, next) => {
  try {
    const db = getDb();
    const ownerId = req.user!.id;
    const distribution = await db.query<{ classification: string; count: number }>(`
      SELECT ai_classification AS classification, COUNT(*) AS count
      FROM leads
      WHERE owner_id = ?
      GROUP BY ai_classification
      ORDER BY count DESC
    `, [ownerId]);
    const model = await getGeminiModel(db, ownerId);
    res.json({
      geminiConfigured: isGeminiConfigured(),
      model,
      allowedCategories: ALLOWED_CLASSIFICATIONS,
      distribution: distribution.map((r) => ({
        classification: r.classification,
        count: Number(r.count),
      })),
    });
  } catch (err) {
    next(err);
  }
});

const runClassificationSchema = z.object({
  leadIds: z
    .array(z.number().int().positive())
    .min(1, 'Select at least one lead to classify.')
    .max(200, 'You can classify at most 200 leads per request.'),
  mode: z.enum(['gemini', 'local-preview']).optional().default('gemini'),
});

router.post(
  '/run',
  combinedRateLimit('classification_run', { userMax: 30, ipMax: 60, windowMs: 60 * 60 * 1000 }),
  async (req, res, next) => {
  try {
    const parsed = runClassificationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid classification request.' });
      return;
    }
    const { leadIds, mode } = parsed.data;

    if (mode === 'gemini' && !isGeminiConfigured()) {
      res.status(412).json({
        code: 'GEMINI_NOT_CONFIGURED',
        error:
          'Gemini AI is not connected. Set GEMINI_API_KEY in the server .env file and restart the server, or use "Local Rule Preview" for a transparent keyword-based suggestion.',
      });
      return;
    }

    const db = getDb();
    const ownerId = req.user!.id;
    const placeholders = leadIds.map(() => '?').join(',');
    const leads = await db.query<LeadRow>(
      `SELECT * FROM leads WHERE owner_id = ? AND id IN (${placeholders})`,
      [ownerId, ...leadIds]
    );
    if (leads.length === 0) {
      res.status(404).json({ error: 'None of the selected leads were found.' });
      return;
    }

    const model = await getGeminiModel(db, ownerId);
    const temp = Number(await getSetting(db, ownerId, 'gemini_temperature', '0.2')) || 0.2;
    const now = new Date().toISOString();

    const results: Array<{
      leadId: number;
      company_name: string;
      result?: ClassificationOutput;
      error?: string;
    }> = [];

    for (const lead of leads) {
      try {
        const output =
          mode === 'gemini'
            ? await classifyWithGemini(lead, model, temp)
            : runLocalRulePreview(lead);

        await db.run(
          `UPDATE leads
           SET ai_classification = ?, ai_confidence = ?, ai_reasoning = ?,
               ai_next_action = ?, ai_provider = ?, ai_classified_at = ?, updated_at = ?
           WHERE id = ? AND owner_id = ?`,
          [
            output.classification,
            output.confidence,
            output.reasoning,
            output.nextAction || '',
            output.provider,
            now,
            now,
            lead.id,
            ownerId,
          ]
        );
        await logLeadActivity(
          db,
          ownerId,
          lead.id,
          'classified',
          `Classified as ${output.classification} via ${output.provider === 'gemini' ? 'Gemini AI' : 'Local Rule Preview'}.`
        );
        results.push({ leadId: lead.id, company_name: lead.company_name, result: output });
      } catch (err: unknown) {
        results.push({
          leadId: lead.id,
          company_name: lead.company_name,
          error: redactSecrets((err as Error).message),
        });
      }
    }

    res.json({
      mode,
      processed: results.filter((r) => r.result).length,
      failed: results.filter((r) => r.error).length,
      results,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
