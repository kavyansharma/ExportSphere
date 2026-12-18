import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { getDb } from '../db/index.js';
import { combinedRateLimit } from '../middleware/auth.middleware.js';
import { summarizeTradeIntelWithGemini } from '../services/aiMatching.service.js';
import { getAllSettings } from '../services/settings.helper.js';
import {
  getCountryDemand,
  getUsCensusMonthlyImports,
  searchOfficialHsCodes,
} from '../services/tradeIntel.service.js';

const router = Router();

const summarizeSchema = z.object({
  hsCode: z.string().trim().regex(/^\d{2,6}$/, 'HS code must be 2 to 6 digits.'),
  year: z.string().trim().regex(/^\d{4}$/, 'Year must be 4 digits.'),
  totalReportedUsd: z.number().nonnegative(),
  topCountries: z
    .array(
      z.object({
        reporterCode: z.string(),
        countryName: z.string(),
        importValueUsd: z.number(),
        sharePct: z.number(),
        indiaExportUsd: z.number().nullable().default(null),
        indiaSharePct: z.number().nullable().default(null),
        netWeightKg: z.number().nullable().default(null),
      })
    )
    .min(1)
    .max(30),
});

router.get(
  '/hs-search',
  combinedRateLimit('trade_hs_search', { userMax: 60, ipMax: 120, windowMs: 60 * 60 * 1000 }),
  async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    const limit = Number(req.query.limit || 15);
    const db = getDb();
    const result = await searchOfficialHsCodes(db, q, limit);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get(
  '/country-demand',
  combinedRateLimit('trade_country_demand', { userMax: 60, ipMax: 120, windowMs: 60 * 60 * 1000 }),
  async (req, res, next) => {
    try {
      const hsCode = String(req.query.hs || req.query.hsCode || '').trim();
      const year = req.query.year ? String(req.query.year).trim() : undefined;
      const partner = req.query.partner === 'india' ? 'india' : 'world';
      const flow = String(req.query.flow || 'M').toUpperCase() === 'X' ? 'X' : 'M';
      const includeIndiaShare = req.query.includeIndia === '1' || req.query.includeIndia === 'true';
      const db = getDb();
      const data = await getCountryDemand(db, { hsCode, year, partner, flow, includeIndiaShare });
      res.json(data);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/us-monthly',
  combinedRateLimit('trade_us_monthly', { userMax: 60, ipMax: 120, windowMs: 60 * 60 * 1000 }),
  async (req, res, next) => {
    try {
      const hsCode = String(req.query.hs || req.query.hsCode || '').trim();
      const year = req.query.year ? String(req.query.year).trim() : undefined;
      const db = getDb();
      const data = await getUsCensusMonthlyImports(db, { hsCode, year });
      res.json(data);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/summarize',
  combinedRateLimit('trade_summarize', { userMax: 30, ipMax: 60, windowMs: 60 * 60 * 1000 }),
  async (req, res, next) => {
  try {
    const parsed = summarizeSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid trade data payload.' });
      return;
    }
    const db = getDb();
    const s = await getAllSettings(db, req.user!.id);
    const out = await summarizeTradeIntelWithGemini({
      ...parsed.data,
      model: s.gemini_model || config.gemini.defaultModel,
    });
    res.json(out);
  } catch (err) {
    next(err);
  }
});

export default router;
