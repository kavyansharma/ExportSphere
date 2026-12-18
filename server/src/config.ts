import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load from repo root .env first, then server/.env as override if present
const rootDir = path.resolve(__dirname, '..', '..');
dotenv.config({ path: path.join(rootDir, '.env') });
dotenv.config({ path: path.resolve(__dirname, '..', '.env'), override: true });

export const isVercel = Boolean(process.env.VERCEL);

// On Vercel, the deployment directory is read-only; use /tmp for writable fallback storage.
// For persistent data on Vercel, set DATABASE_URL to a hosted PostgreSQL database.
export const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : isVercel
    ? path.join(os.tmpdir(), 'exportsphere-data')
    : path.resolve(__dirname, '..', 'data');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
export const PRODUCT_UPLOADS_DIR = path.join(UPLOADS_DIR, 'products');
export const SQLITE_PATH = process.env.SQLITE_PATH
  ? path.resolve(process.env.SQLITE_PATH)
  : path.join(DATA_DIR, 'exportbuyer.db');
export const CLIENT_DIST_DIR = path.join(rootDir, 'client', 'dist');

const vercelPublicHost = (
  process.env.VERCEL_PROJECT_PRODUCTION_URL ||
  process.env.VERCEL_URL ||
  ''
)
  .trim()
  .replace(/^https?:\/\//, '')
  .replace(/\/+$/, '');
const defaultAppBaseUrl = vercelPublicHost
  ? `https://${vercelPublicHost}`
  : `http://localhost:${Number(process.env.PORT || 4000)}`;

export const config = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  appBaseUrl: (process.env.APP_BASE_URL || defaultAppBaseUrl).trim().replace(/\/+$/, ''),
  trustProxy:
    process.env.TRUST_PROXY === 'true' ||
    process.env.TRUST_PROXY === '1' ||
    (isVercel && process.env.TRUST_PROXY !== 'false'),
  databaseUrl: (process.env.DATABASE_URL || '').trim(),
  session: {
    cookieName: 'exportsphere_session',
    ttlHours: Math.max(1, Number(process.env.SESSION_TTL_HOURS || 168)), // 7 days default
    cookieSecure:
      process.env.SESSION_COOKIE_SECURE === 'true' ||
      (process.env.NODE_ENV === 'production' && process.env.SESSION_COOKIE_SECURE !== 'false'),
  },
  gemini: {
    apiKey: (process.env.GEMINI_API_KEY || '').trim(),
    defaultModel: (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim(),
  },
  gmail: {
    clientId: (process.env.GMAIL_CLIENT_ID || '').trim(),
    clientSecret: (process.env.GMAIL_CLIENT_SECRET || '').trim(),
    refreshToken: (process.env.GMAIL_REFRESH_TOKEN || '').trim(),
    senderEmail: (process.env.GMAIL_SENDER_EMAIL || '').trim(),
  },
  googlePlaces: {
    apiKey: (process.env.GOOGLE_PLACES_API_KEY || '').trim(),
  },
  unComtrade: {
    apiKey: (process.env.UN_COMTRADE_API_KEY || '').trim(),
  },
  usCensus: {
    apiKey: (process.env.US_CENSUS_API_KEY || '').trim(),
  },
  hunter: {
    apiKey: (process.env.HUNTER_API_KEY || '').trim(),
  },
};

export function isGeminiConfigured(): boolean {
  return config.gemini.apiKey.length > 0;
}

export function isGmailConfigured(): boolean {
  return Boolean(
    config.gmail.clientId &&
      config.gmail.clientSecret &&
      config.gmail.refreshToken &&
      config.gmail.senderEmail
  );
}

export function isGooglePlacesConfigured(): boolean {
  return config.googlePlaces.apiKey.length > 0;
}

export function isUnComtradeConfigured(): boolean {
  return config.unComtrade.apiKey.length > 0;
}

export function isUsCensusConfigured(): boolean {
  return config.usCensus.apiKey.length > 0;
}

export function isHunterConfigured(): boolean {
  return config.hunter.apiKey.length > 0;
}

export function getExternalProviderStatus() {
  return {
    google_places: {
      configured: isGooglePlacesConfigured(),
      label: 'Google Places API (New)',
      envVar: 'GOOGLE_PLACES_API_KEY',
      capability:
        'Real buyer company discovery (Text Search Enterprise SKU: ~1,000 free calls/mo, billing required). Does not return emails; restricted fields are cached max 24h and never permanently stored in CRM (place_id only).',
    },
    hunter: {
      configured: isHunterConfigured(),
      label: 'Hunter.io (Optional)',
      envVar: 'HUNTER_API_KEY',
      capability: 'Opt-in single-company domain email enrichment (50 free credits/mo)',
    },
    un_comtrade: {
      configured: isUnComtradeConfigured(),
      label: 'UN Comtrade API v1',
      envVar: 'UN_COMTRADE_API_KEY',
      capability: 'Official global country-wise trade flows by HS code (500 calls/day free key; 500-row anonymous preview available)',
      previewAvailable: true,
    },
    us_census: {
      configured: isUsCensusConfigured(),
      label: 'U.S. Census International Trade API',
      envVar: 'US_CENSUS_API_KEY',
      capability: 'Official monthly U.S. imports by HS code (free key)',
    },
    gemini: {
      configured: isGeminiConfigured(),
      label: 'Google Gemini AI',
      envVar: 'GEMINI_API_KEY',
      capability: 'HS code suggestions, AI product-to-buyer matching, relevance scoring & trade summaries',
    },
  };
}
