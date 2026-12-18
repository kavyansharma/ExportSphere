import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import multer from 'multer';
import { CLIENT_DIST_DIR, config, isGeminiConfigured, isGmailConfigured, isVercel } from './config.js';
import { attachUser, requireAuth, requireRole } from './middleware/auth.middleware.js';
import { redactSecrets } from './utils/helpers.js';
import authRoutes from './routes/auth.routes.js';
import exporterRoutes from './routes/exporter.routes.js';
import buyerRoutes from './routes/buyer.routes.js';
import productsRoutes from './routes/products.routes.js';
import marketplaceRoutes from './routes/marketplace.routes.js';
import { buyerRfqRoutes, exporterRfqRoutes } from './routes/rfqs.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import leadsRoutes from './routes/leads.routes.js';
import discoveryRoutes from './routes/discovery.routes.js';
import researchRoutes from './routes/research.routes.js';
import tradeRoutes from './routes/trade.routes.js';
import classificationRoutes from './routes/classification.routes.js';
import verificationRoutes from './routes/verification.routes.js';
import outreachRoutes from './routes/outreach.routes.js';
import campaignsRoutes from './routes/campaigns.routes.js';
import settingsRoutes from './routes/settings.routes.js';
import notificationsRoutes from './routes/notifications.routes.js';

export function createApp(options?: { ensureReady?: () => Promise<void> }) {
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) {
    app.set('trust proxy', 1);
  }

  // Basic security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  const allowedOrigins = config.clientOrigin
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  if (config.nodeEnv !== 'production' && !allowedOrigins.includes('http://127.0.0.1:5173')) {
    allowedOrigins.push('http://127.0.0.1:5173');
  }
  for (const host of [
    process.env.VERCEL_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
  ]) {
    const clean = (host || '').trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
    if (clean) {
      const origin = `https://${clean}`;
      if (!allowedOrigins.includes(origin)) allowedOrigins.push(origin);
    }
  }

  app.use(
    cors({
      origin: (origin, cb) => {
        // Allow same-origin / server-to-server / curl requests (no Origin header)
        if (!origin) return cb(null, true);
        if (allowedOrigins.includes(origin)) return cb(null, true);
        return cb(null, false);
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '5mb' }));
  if (options?.ensureReady) {
    const ensureReady = options.ensureReady;
    app.use((_req, _res, next) => {
      ensureReady()
        .then(() => next())
        .catch(next);
    });
  }
  // Check the session cookie on every request and attach req.user if logged in.
  app.use(attachUser);

  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      service: 'ExportSphere API',
      integrations:
        req.user?.role === 'EXPORTER'
          ? {
              geminiConfigured: isGeminiConfigured(),
              gmailConfigured: isGmailConfigured(),
            }
          : undefined,
      timestamp: new Date().toISOString(),
    });
  });

  // Public authentication endpoints
  app.use('/api/auth', authRoutes);

  // Shared authenticated user endpoints (strictly scoped to req.user.id)
  app.use('/api/notifications', requireAuth, notificationsRoutes);

  // Exporter-only routes (existing CRM/lead modules + exporter profile)
  const exporterOnly = requireRole('EXPORTER');
  app.use('/api/dashboard', exporterOnly, dashboardRoutes);
  app.use('/api/leads', exporterOnly, leadsRoutes);
  app.use('/api/discovery', exporterOnly, discoveryRoutes);
  app.use('/api/research', exporterOnly, researchRoutes);
  app.use('/api/trade', exporterOnly, tradeRoutes);
  app.use('/api/classification', exporterOnly, classificationRoutes);
  app.use('/api/verification', exporterOnly, verificationRoutes);
  app.use('/api/outreach', exporterOnly, outreachRoutes);
  app.use('/api/campaigns', exporterOnly, campaignsRoutes);
  app.use('/api/settings', exporterOnly, settingsRoutes);
  app.use('/api/exporter/products', exporterOnly, productsRoutes);
  app.use('/api/exporter/rfqs', exporterOnly, exporterRfqRoutes);
  app.use('/api/exporter', exporterOnly, exporterRoutes);

  // Buyer-only routes
  const buyerOnly = requireRole('BUYER');
  app.use('/api/buyer/rfqs', buyerOnly, buyerRfqRoutes);
  app.use('/api/buyer', buyerOnly, buyerRoutes);

  // Marketplace routes (internally guarded: buyer-only browse/favourites, owner/buyer-published media)
  app.use('/api/marketplace', marketplaceRoutes);

  // Serve built React client locally or in single-server mode (on Vercel, the client service serves static files)
  const indexHtmlPath = path.join(CLIENT_DIST_DIR, 'index.html');
  if (!isVercel && fs.existsSync(indexHtmlPath)) {
    // Hashed assets (/assets/*) can be cached safely; disable auto-index so index.html is never stale-cached
    app.use(
      '/assets',
      express.static(path.join(CLIENT_DIST_DIR, 'assets'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use(express.static(CLIENT_DIST_DIR, { index: false }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.sendFile(indexHtmlPath);
    });
  }

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  app.use(
    (
      err: Error & { statusCode?: number; status?: number; code?: string },
      _req: Request,
      res: Response,
      _next: NextFunction
    ) => {
      let status = err.statusCode || err.status || 500;
      let message = err.message || 'Internal server error';

      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          status = 413;
          message = 'Uploaded file exceeds the maximum allowed size (5 MB for images, 15 MB for PDFs).';
        } else {
          status = 400;
        }
      }

      if (status < 400 || status > 599) status = 500;
      // Redact any query-string API key from unexpected network errors
      message = redactSecrets(message);

      console.error('[server error]', status, message);
      res.status(status).json(err.code ? { error: message, code: err.code } : { error: message });
    }
  );

  return app;
}
