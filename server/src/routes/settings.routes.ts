import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import {
  config,
  getExternalProviderStatus,
  isGeminiConfigured,
  isGmailConfigured,
  SQLITE_PATH,
  UPLOADS_DIR,
} from '../config.js';
import { getDb } from '../db/index.js';
import { combinedRateLimit } from '../middleware/auth.middleware.js';
import { clearSampleData, resetSampleData } from '../db/seed.js';
import {
  testGooglePlacesConnection,
  testHunterConnection,
} from '../services/discoveryProviders.service.js';
import { hasPdfMagicBytes } from '../services/fileValidation.service.js';
import { testGeminiConnection } from '../services/gemini.service.js';
import { getGmailStatusDetails, testGmailConnection } from '../services/gmail.service.js';
import { getAllSettings, setSetting } from '../services/settings.helper.js';
import {
  testUnComtradeConnection,
  testUsCensusConnection,
} from '../services/tradeIntel.service.js';

const router = Router();

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, _file, cb) =>
    cb(
      null,
      `export-presentation-${req.user?.id ?? 'u'}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.pdf`
    ),
});

const ALLOWED_GEMINI_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-pro',
  'gemini-2.0-flash',
  'gemini-2.0-flash-lite',
] as const;

const companySettingsSchema = z.object({
  name: z.string().trim().max(200).optional().default(''),
  contactName: z.string().trim().max(150).optional().default(''),
  email: z
    .string()
    .trim()
    .max(200)
    .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), {
      message: 'Company email must be a valid email address.',
    })
    .optional()
    .default(''),
  phone: z.string().trim().max(60).optional().default(''),
  website: z
    .string()
    .trim()
    .max(300)
    .refine((v) => v === '' || /^https?:\/\/.+/i.test(v), {
      message: 'Company website must start with http:// or https://.',
    })
    .optional()
    .default(''),
  address: z.string().trim().max(500).optional().default(''),
  iecCode: z.string().trim().max(100).optional().default(''),
  signature: z.string().max(2000).optional().default(''),
});

const geminiSettingsSchema = z.object({
  model: z.enum(ALLOWED_GEMINI_MODELS, {
    errorMap: () => ({
      message: `Model must be one of: ${ALLOWED_GEMINI_MODELS.join(', ')}`,
    }),
  }),
  temperature: z.number().min(0).max(1),
});

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 }, // 15 MB
  fileFilter: (_req, file, cb) => {
    const isPdf =
      file.mimetype === 'application/pdf' && file.originalname.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      const err = new Error('Only PDF files (.pdf) are allowed for the export presentation.') as Error & {
        statusCode?: number;
      };
      err.statusCode = 400;
      cb(err);
      return;
    }
    cb(null, true);
  },
});

function maskDatabaseUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.password) parsed.password = '****';
    return parsed.toString();
  } catch {
    return 'Configured (DATABASE_URL)';
  }
}

router.get('/', async (req, res, next) => {
  try {
    const db = getDb();
    const ownerId = req.user!.id;
    const s = await getAllSettings(db, ownerId);

    const [leadsCnt, sampleLeadsCnt, discoveryCnt, campaignsCnt, emailsCnt] = await Promise.all([
      db.get<{ c: number }>('SELECT COUNT(*) AS c FROM leads WHERE owner_id = ?', [ownerId]),
      db.get<{ c: number }>('SELECT COUNT(*) AS c FROM leads WHERE owner_id = ? AND is_sample = 1', [ownerId]),
      db.get<{ c: number }>('SELECT COUNT(*) AS c FROM discovery_catalog'),
      db.get<{ c: number }>('SELECT COUNT(*) AS c FROM campaigns WHERE owner_id = ?', [ownerId]),
      db.get<{ c: number }>('SELECT COUNT(*) AS c FROM outreach_emails WHERE owner_id = ?', [ownerId]),
    ]);

    const pdfFilename = s.presentation_pdf_filename ? path.basename(s.presentation_pdf_filename) : '';
    const pdfExists = Boolean(pdfFilename && fs.existsSync(path.join(UPLOADS_DIR, pdfFilename)));

    res.json({
      company: {
        name: s.company_name || '',
        contactName: s.company_contact_name || '',
        email: s.company_email || '',
        phone: s.company_phone || '',
        website: s.company_website || '',
        address: s.company_address || '',
        iecCode: s.company_iec_code || '',
        signature: s.company_signature || '',
      },
      gemini: {
        configured: isGeminiConfigured(),
        model: s.gemini_model || config.gemini.defaultModel,
        temperature: Number(s.gemini_temperature || '0.2'),
        envVar: 'GEMINI_API_KEY',
      },
      gmail: {
        ...getGmailStatusDetails(),
        configured: isGmailConfigured(),
        envVars: [
          'GMAIL_CLIENT_ID',
          'GMAIL_CLIENT_SECRET',
          'GMAIL_REFRESH_TOKEN',
          'GMAIL_SENDER_EMAIL',
        ],
      },
      providers: getExternalProviderStatus(),
      database: {
        dialect: db.dialect,
        label:
          db.dialect === 'postgres'
            ? 'PostgreSQL'
            : 'SQLite (Local Development Fallback)',
        location:
          db.dialect === 'postgres' ? maskDatabaseUrl(config.databaseUrl) : SQLITE_PATH,
        counts: {
          leads: Number(leadsCnt?.c ?? 0),
          sampleLeads: Number(sampleLeadsCnt?.c ?? 0),
          realLeads: Number(leadsCnt?.c ?? 0) - Number(sampleLeadsCnt?.c ?? 0),
          discoveryCatalog: Number(discoveryCnt?.c ?? 0),
          campaigns: Number(campaignsCnt?.c ?? 0),
          outreachEmails: Number(emailsCnt?.c ?? 0),
        },
      },
      presentationPdf: pdfExists
        ? {
            filename: pdfFilename,
            originalName: s.presentation_pdf_original_name || pdfFilename,
            size: Number(s.presentation_pdf_size || 0),
            uploadedAt: s.presentation_pdf_uploaded_at || null,
            url: '/api/settings/presentation-pdf/file',
          }
        : null,
    });
  } catch (err) {
    next(err);
  }
});

router.put('/company', async (req, res, next) => {
  try {
    const parsed = companySettingsSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid company settings.' });
      return;
    }
    const db = getDb();
    const ownerId = req.user!.id;
    const b = parsed.data;
    await Promise.all([
      setSetting(db, ownerId, 'company_name', b.name),
      setSetting(db, ownerId, 'company_contact_name', b.contactName),
      setSetting(db, ownerId, 'company_email', b.email),
      setSetting(db, ownerId, 'company_phone', b.phone),
      setSetting(db, ownerId, 'company_website', b.website),
      setSetting(db, ownerId, 'company_address', b.address),
      setSetting(db, ownerId, 'company_iec_code', b.iecCode),
      setSetting(db, ownerId, 'company_signature', b.signature),
    ]);
    res.json({ saved: true });
  } catch (err) {
    next(err);
  }
});

router.put('/gemini', async (req, res, next) => {
  try {
    const parsed = geminiSettingsSchema.safeParse({
      model: req.body?.model,
      temperature: Number(req.body?.temperature ?? 0.2),
    });
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid Gemini settings.' });
      return;
    }
    const db = getDb();
    const ownerId = req.user!.id;
    const { model, temperature } = parsed.data;
    // Intentionally NEVER accepts or stores GEMINI_API_KEY via HTTP — env var only.
    await setSetting(db, ownerId, 'gemini_model', model);
    await setSetting(db, ownerId, 'gemini_temperature', String(temperature));
    res.json({ saved: true, model, temperature });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/test-gemini',
  combinedRateLimit('settings_test_gemini', { userMax: 15, ipMax: 30, windowMs: 60 * 60 * 1000 }),
  async (req, res, next) => {
  try {
    const db = getDb();
    const s = await getAllSettings(db, req.user!.id);
    const requestedModel = String(req.body?.model || s.gemini_model || config.gemini.defaultModel);
    if (!ALLOWED_GEMINI_MODELS.includes(requestedModel as (typeof ALLOWED_GEMINI_MODELS)[number])) {
      res.status(400).json({ error: `Unsupported Gemini model: ${requestedModel}` });
      return;
    }
    const result = await testGeminiConnection(requestedModel);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/test-gmail',
  combinedRateLimit('settings_test_gmail', { userMax: 15, ipMax: 30, windowMs: 60 * 60 * 1000 }),
  async (_req, res, next) => {
  try {
    const result = await testGmailConnection();
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/test-provider',
  combinedRateLimit('settings_test_provider', { userMax: 20, ipMax: 40, windowMs: 60 * 60 * 1000 }),
  async (req, res, next) => {
  try {
    const provider = String(req.body?.provider || '').trim();
    if (provider === 'google_places') {
      res.json(await testGooglePlacesConnection());
      return;
    }
    if (provider === 'hunter') {
      res.json(await testHunterConnection());
      return;
    }
    if (provider === 'un_comtrade') {
      res.json(await testUnComtradeConnection());
      return;
    }
    if (provider === 'us_census') {
      res.json(await testUsCensusConnection());
      return;
    }
    res.status(400).json({
      error: 'Unsupported provider. Expected one of: google_places, hunter, un_comtrade, us_census.',
    });
  } catch (err) {
    next(err);
  }
});

router.post('/presentation-pdf', upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'Please select a PDF file to upload.' });
      return;
    }
    const uploadedPath = path.join(UPLOADS_DIR, path.basename(req.file.filename));
    if (!hasPdfMagicBytes(uploadedPath)) {
      if (fs.existsSync(uploadedPath)) fs.unlinkSync(uploadedPath);
      res.status(400).json({
        error: 'Uploaded file is not a valid PDF document (missing %PDF- header).',
      });
      return;
    }
    const safeOriginalName = path.basename(req.file.originalname || 'presentation.pdf').slice(0, 200);
    const db = getDb();
    const ownerId = req.user!.id;
    const prev = await db.get<{ value: string }>(
      "SELECT value FROM exporter_settings WHERE owner_id = ? AND key = 'presentation_pdf_filename'",
      [ownerId]
    );
    if (prev?.value && prev.value !== 'sample-export-presentation.pdf') {
      const oldPath = path.join(UPLOADS_DIR, path.basename(prev.value));
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    }

    const now = new Date().toISOString();
    await Promise.all([
      setSetting(db, ownerId, 'presentation_pdf_filename', req.file.filename),
      setSetting(db, ownerId, 'presentation_pdf_original_name', safeOriginalName),
      setSetting(db, ownerId, 'presentation_pdf_size', String(req.file.size)),
      setSetting(db, ownerId, 'presentation_pdf_uploaded_at', now),
    ]);

    res.status(201).json({
      filename: req.file.filename,
      originalName: safeOriginalName,
      size: req.file.size,
      uploadedAt: now,
      url: '/api/settings/presentation-pdf/file',
    });
  } catch (err) {
    next(err);
  }
});

router.get('/presentation-pdf/file', async (req, res, next) => {
  try {
    const db = getDb();
    const s = await getAllSettings(db, req.user!.id);
    const filename = s.presentation_pdf_filename ? path.basename(s.presentation_pdf_filename) : '';
    if (!filename) {
      res.status(404).json({ error: 'No presentation PDF uploaded.' });
      return;
    }
    const fullPath = path.join(UPLOADS_DIR, filename);
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'Presentation PDF file not found on disk.' });
      return;
    }
    const downloadName = (s.presentation_pdf_original_name || filename).replace(/["\r\n]/g, '');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `inline; filename="${downloadName}"`);
    res.sendFile(fullPath);
  } catch (err) {
    next(err);
  }
});

router.delete('/presentation-pdf', async (req, res, next) => {
  try {
    const db = getDb();
    const ownerId = req.user!.id;
    const s = await getAllSettings(db, ownerId);
    if (s.presentation_pdf_filename && s.presentation_pdf_filename !== 'sample-export-presentation.pdf') {
      const fullPath = path.join(UPLOADS_DIR, path.basename(s.presentation_pdf_filename));
      if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
    }
    await Promise.all([
      setSetting(db, ownerId, 'presentation_pdf_filename', ''),
      setSetting(db, ownerId, 'presentation_pdf_original_name', ''),
      setSetting(db, ownerId, 'presentation_pdf_size', '0'),
      setSetting(db, ownerId, 'presentation_pdf_uploaded_at', ''),
    ]);
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

router.post('/database/reset-sample', async (req, res, next) => {
  try {
    const db = getDb();
    await resetSampleData(db, req.user!.id);
    res.json({ ok: true, message: 'Sample demo data has been loaded into your workspace.' });
  } catch (err) {
    next(err);
  }
});

router.post('/database/clear-sample', async (req, res, next) => {
  try {
    const db = getDb();
    await clearSampleData(db, req.user!.id);
    res.json({ ok: true, message: 'Sample leads, campaigns, and outreach records cleared from your workspace.' });
  } catch (err) {
    next(err);
  }
});

export default router;
