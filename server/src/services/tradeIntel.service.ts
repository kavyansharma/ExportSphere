import { config, isUnComtradeConfigured, isUsCensusConfigured } from '../config.js';
import type { DbClient } from '../db/index.js';
import { createServiceError, redactSecrets } from './discoveryProviders.service.js';

const TRADE_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const HS_REF_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const COMTRADE_MIN_INTERVAL_MS = 1100; // UN Comtrade free tier: 1 req/sec

let comtradeQueue: Promise<void> = Promise.resolve();
let lastComtradeCallAt = 0;

/**
 * Concurrency-safe serialized throttle enforcing UN Comtrade's 1 req/sec rate limit.
 * Concurrent callers await their turn in FIFO order rather than racing on a shared timestamp.
 */
export function throttleComtrade(minIntervalMs = COMTRADE_MIN_INTERVAL_MS): Promise<void> {
  const slot = comtradeQueue.then(async () => {
    const wait = minIntervalMs - (Date.now() - lastComtradeCallAt);
    if (wait > 0) {
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
    lastComtradeCallAt = Date.now();
  });
  comtradeQueue = slot.catch(() => {});
  return slot;
}

export function normalizeHsCode(raw: string): string {
  const digits = String(raw || '').replace(/[^0-9]/g, '').trim();
  if (digits.length < 2 || digits.length > 6) {
    throw createServiceError(
      'HS code must contain 2 to 6 digits (e.g., 8306, 830610, 940529).',
      400,
      'INVALID_HS_CODE'
    );
  }
  return digits;
}

export function normalizeYear(raw: unknown): string {
  const currentYear = new Date().getUTCFullYear();
  const fallback = String(currentYear - 1);
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const s = String(raw).trim();
  if (!/^\d{4}$/.test(s)) {
    throw createServiceError('Year must be a 4-digit year (e.g., 2024).', 400, 'INVALID_YEAR');
  }
  const n = Number(s);
  if (n < 2000 || n > currentYear) {
    throw createServiceError(`Year must be between 2000 and ${currentYear}.`, 400, 'INVALID_YEAR');
  }
  return s;
}

async function getCached<T>(db: DbClient, cacheKey: string): Promise<{ data: T; fetchedAt: string; expiresAt: string } | null> {
  const row = await db.get<{ payload_json: string; fetched_at: string; expires_at: string }>(
    'SELECT payload_json, fetched_at, expires_at FROM trade_intel_cache WHERE cache_key = ?',
    [cacheKey]
  );
  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    return null;
  }
  try {
    return {
      data: JSON.parse(row.payload_json) as T,
      fetchedAt: row.fetched_at,
      expiresAt: row.expires_at,
    };
  } catch {
    return null;
  }
}

async function setCached(
  db: DbClient,
  meta: {
    provider: string;
    cacheKey: string;
    hsCode?: string;
    reporterCode?: string;
    partnerCode?: string;
    period?: string;
    flow?: string;
    ttlMs?: number;
  },
  payload: unknown
): Promise<{ fetchedAt: string; expiresAt: string }> {
  const fetchedAt = new Date().toISOString();
  const expiresAt = new Date(Date.now() + (meta.ttlMs ?? TRADE_CACHE_TTL_MS)).toISOString();
  const json = JSON.stringify(payload);
  await db.run(
    `INSERT INTO trade_intel_cache (
      provider, cache_key, hs_code, reporter_code, partner_code, period, flow, payload_json, fetched_at, expires_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(cache_key) DO UPDATE SET
      payload_json = excluded.payload_json,
      fetched_at = excluded.fetched_at,
      expires_at = excluded.expires_at`,
    [
      meta.provider,
      meta.cacheKey,
      meta.hsCode || '',
      meta.reporterCode || '',
      meta.partnerCode || '',
      meta.period || '',
      meta.flow || 'M',
      json,
      fetchedAt,
      expiresAt,
    ]
  );
  // Best-effort opportunistic pruning of expired cache entries
  await db.run('DELETE FROM trade_intel_cache WHERE expires_at <= ?', [fetchedAt]).catch(() => {});
  return { fetchedAt, expiresAt };
}

export interface TradeCountryRow {
  reporterCode: string;
  countryName: string;
  importValueUsd: number;
  sharePct: number;
  indiaExportUsd: number | null;
  indiaSharePct: number | null;
  netWeightKg: number | null;
}

export interface TradeDemandResponse {
  provider: 'un_comtrade';
  mode: 'subscription' | 'preview';
  provenance: 'verified_official';
  hsCode: string;
  year: string;
  partner: 'world' | 'india';
  flow: 'M' | 'X';
  totalReportedUsd: number;
  countries: TradeCountryRow[];
  cached: boolean;
  fetchedAt: string;
  sourceLabel: string;
  sourceUrl: string;
  notice: string;
}

interface ComtradeRecord {
  reporterCode?: number | string;
  reporterDesc?: string;
  reporterISO?: string;
  partnerCode?: number | string;
  partner2Code?: number | string;
  customsCode?: string;
  motCode?: number | string;
  primaryValue?: number;
  netWgt?: number | null;
  cmdCode?: string;
  cmdDesc?: string;
}

interface ComtradeApiResponse {
  data?: ComtradeRecord[];
  count?: number;
  error?: string;
  message?: string;
}

// Aggregates UN Comtrade rows by importing country.
// We skip World (0/W00) and breakdown rows (partner2/customs/transport != default) so we
// never accidentally double-count the same shipment in a country's total.
export function parseComtradeCountryRows(
  worldRecords: ComtradeRecord[],
  indiaRecords: ComtradeRecord[] = []
): { totalReportedUsd: number; countries: TradeCountryRow[] } {
  const byReporter = new Map<
    string,
    { code: string; name: string; usd: number; weight: number | null }
  >();

  for (const r of worldRecords) {
    const code = String(r.reporterCode ?? '').trim();
    if (!code || code === '0' || r.reporterISO === 'W00') continue;
    // Avoid double-counting across partner2 / customs / mode of transport breakdowns when present
    if (r.partner2Code !== undefined && String(r.partner2Code) !== '0') continue;
    if (r.customsCode !== undefined && String(r.customsCode) !== 'C00') continue;
    if (r.motCode !== undefined && String(r.motCode) !== '0') continue;

    const val = Number(r.primaryValue ?? 0);
    if (!Number.isFinite(val) || val <= 0) continue;

    const name = String(r.reporterDesc || r.reporterISO || `Code ${code}`).trim();
    const prev = byReporter.get(code);
    const wgt = typeof r.netWgt === 'number' && Number.isFinite(r.netWgt) ? r.netWgt : null;
    if (!prev) {
      byReporter.set(code, { code, name, usd: val, weight: wgt });
    } else if (val > prev.usd) {
      // Some reporter entries repeat totals; keep the highest single aggregate row rather than double-summing
      prev.usd = val;
      if (wgt !== null) prev.weight = wgt;
    }
  }

  const indiaByReporter = new Map<string, number>();
  for (const r of indiaRecords) {
    const code = String(r.reporterCode ?? '').trim();
    if (!code || code === '0' || r.reporterISO === 'W00') continue;
    if (r.partner2Code !== undefined && String(r.partner2Code) !== '0') continue;
    if (r.customsCode !== undefined && String(r.customsCode) !== 'C00') continue;
    if (r.motCode !== undefined && String(r.motCode) !== '0') continue;
    const val = Number(r.primaryValue ?? 0);
    if (!Number.isFinite(val) || val <= 0) continue;
    const prev = indiaByReporter.get(code) ?? 0;
    if (val > prev) indiaByReporter.set(code, val);
  }

  const sorted = Array.from(byReporter.values()).sort((a, b) => b.usd - a.usd);
  const totalReportedUsd = sorted.reduce((acc, row) => acc + row.usd, 0);

  const countries: TradeCountryRow[] = sorted.slice(0, 30).map((row) => {
    const indiaUsd = indiaByReporter.has(row.code) ? indiaByReporter.get(row.code)! : null;
    return {
      reporterCode: row.code,
      countryName: row.name,
      importValueUsd: Math.round(row.usd),
      sharePct: totalReportedUsd > 0 ? Number(((row.usd / totalReportedUsd) * 100).toFixed(2)) : 0,
      indiaExportUsd: indiaUsd !== null ? Math.round(indiaUsd) : null,
      indiaSharePct:
        indiaUsd !== null && row.usd > 0 ? Number(((indiaUsd / row.usd) * 100).toFixed(2)) : null,
      netWeightKg: row.weight !== null ? Math.round(row.weight) : null,
    };
  });

  return { totalReportedUsd: Math.round(totalReportedUsd), countries };
}

async function fetchComtradeEndpoint(params: {
  hsCode: string;
  year: string;
  partnerCode: string;
  flowCode: 'M' | 'X';
  hasKey: boolean;
}): Promise<ComtradeRecord[]> {
  await throttleComtrade();
  const base = params.hasKey
    ? 'https://comtradeapi.un.org/data/v1/get/C/A/HS'
    : 'https://comtradeapi.un.org/public/v1/preview/C/A/HS';

  const qs = new URLSearchParams({
    period: params.year,
    cmdCode: params.hsCode,
    flowCode: params.flowCode,
    partnerCode: params.partnerCode,
    partner2Code: '0',
    customsCode: 'C00',
    motCode: '0',
    maxRecords: params.hasKey ? '1000' : '500',
    format: 'JSON',
    breakdownMode: 'classic',
    includeDesc: 'true',
  });

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (params.hasKey) {
    headers['Ocp-Apim-Subscription-Key'] = config.unComtrade.apiKey;
  }

  let res: Response;
  try {
    res = await fetch(`${base}?${qs.toString()}`, {
      headers,
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err: unknown) {
    const msg = redactSecrets((err as Error)?.message || 'Network error');
    throw createServiceError(`Unable to reach UN Comtrade API: ${msg}`, 502, 'COMTRADE_NETWORK_ERROR');
  }

  const rawText = await res.text().catch(() => '');
  let parsed: ComtradeApiResponse = {};
  try {
    parsed = rawText ? (JSON.parse(rawText) as ComtradeApiResponse) : {};
  } catch {
    throw createServiceError('UN Comtrade API returned malformed JSON.', 502, 'COMTRADE_BAD_JSON');
  }

  if (!res.ok) {
    const detail = redactSecrets(parsed.error || parsed.message || rawText.slice(0, 200));
    if (res.status === 401 || res.status === 403) {
      throw createServiceError(
        `UN Comtrade API authentication failed (HTTP ${res.status}). Check UN_COMTRADE_API_KEY.`,
        502,
        'COMTRADE_AUTH_ERROR'
      );
    }
    if (res.status === 429) {
      throw createServiceError(
        'UN Comtrade API rate/daily limit reached. Try again later or inspect cached HS codes.',
        429,
        'COMTRADE_RATE_LIMITED'
      );
    }
    throw createServiceError(
      `UN Comtrade API error (HTTP ${res.status}): ${detail}`,
      502,
      'COMTRADE_HTTP_ERROR'
    );
  }

  return Array.isArray(parsed.data) ? parsed.data : [];
}

export async function getCountryDemand(
  db: DbClient,
  input: {
    hsCode: string;
    year?: string;
    partner?: 'world' | 'india';
    flow?: 'M' | 'X';
    includeIndiaShare?: boolean;
  }
): Promise<TradeDemandResponse> {
  const hsCode = normalizeHsCode(input.hsCode);
  const year = normalizeYear(input.year);
  const partner: 'world' | 'india' = input.partner === 'india' ? 'india' : 'world';
  const flow: 'M' | 'X' = input.flow === 'X' ? 'X' : 'M';
  const hasKey = isUnComtradeConfigured();
  const mode: 'subscription' | 'preview' = hasKey ? 'subscription' : 'preview';
  const includeIndia = flow === 'M' && partner === 'world' && Boolean(input.includeIndiaShare);
  const cacheKey = `comtrade:v1:${mode}:hs=${hsCode}:y=${year}:f=${flow}:p=${partner}:in=${includeIndia ? 1 : 0}`;

  const cached = await getCached<{ totalReportedUsd: number; countries: TradeCountryRow[] }>(db, cacheKey);
  if (cached) {
    return buildDemandResponse({
      hsCode,
      year,
      partner,
      flow,
      mode,
      totalReportedUsd: cached.data.totalReportedUsd,
      countries: cached.data.countries,
      cached: true,
      fetchedAt: cached.fetchedAt,
    });
  }

  const partnerCode = partner === 'india' ? '699' : '0';
  const primaryRecords = await fetchComtradeEndpoint({ hsCode, year, partnerCode, flowCode: flow, hasKey });

  let indiaRecords: ComtradeRecord[] = [];
  if (includeIndia) {
    try {
      indiaRecords = await fetchComtradeEndpoint({ hsCode, year, partnerCode: '699', flowCode: flow, hasKey });
    } catch {
      // Optional enrichment — keep primary official world totals even if second request fails
      indiaRecords = [];
    }
  }

  const aggregated = parseComtradeCountryRows(primaryRecords, indiaRecords);
  const saved = await setCached(
    db,
    {
      provider: 'un_comtrade',
      cacheKey,
      hsCode,
      partnerCode,
      period: year,
      flow,
    },
    aggregated
  );

  return buildDemandResponse({
    hsCode,
    year,
    partner,
    flow,
    mode,
    totalReportedUsd: aggregated.totalReportedUsd,
    countries: aggregated.countries,
    cached: false,
    fetchedAt: saved.fetchedAt,
  });
}

function buildDemandResponse(args: {
  hsCode: string;
  year: string;
  partner: 'world' | 'india';
  flow: 'M' | 'X';
  mode: 'subscription' | 'preview';
  totalReportedUsd: number;
  countries: TradeCountryRow[];
  cached: boolean;
  fetchedAt: string;
}): TradeDemandResponse {
  const flowWord = args.flow === 'X' ? 'exports' : 'imports';
  return {
    provider: 'un_comtrade',
    mode: args.mode,
    provenance: 'verified_official',
    hsCode: args.hsCode,
    year: args.year,
    partner: args.partner,
    flow: args.flow,
    totalReportedUsd: args.totalReportedUsd,
    countries: args.countries,
    cached: args.cached,
    fetchedAt: args.fetchedAt,
    sourceLabel:
      args.mode === 'subscription'
        ? 'UN Comtrade API v1 (Subscription Key)'
        : 'UN Comtrade API v1 (Public Preview — 500-row cap)',
    sourceUrl: 'https://comtradeplus.un.org/',
    notice:
      args.mode === 'preview'
        ? `Showing official UN Comtrade public preview ${flowWord} data (capped at 500 rows/request). Set UN_COMTRADE_API_KEY in .env for the free 500-calls/day subscription endpoint.`
        : `Official UN Comtrade API v1 merchandise trade statistics. Values are macro country-level ${flowWord} (not company-level buyers).`,
  };
}

export interface UsCensusMonthlyRow {
  month: string;
  generalImportUsd: number;
  consumptionImportUsd: number;
}

export interface UsCensusResponse {
  provider: 'us_census';
  provenance: 'verified_official';
  hsCode: string;
  year: string;
  rows: UsCensusMonthlyRow[];
  cached: boolean;
  fetchedAt: string;
  sourceLabel: string;
  sourceUrl: string;
}

export function parseUsCensusRows(payload: unknown): UsCensusMonthlyRow[] {
  if (!Array.isArray(payload) || payload.length < 2) return [];
  const header = payload[0];
  if (!Array.isArray(header)) return [];
  const idxTime = header.indexOf('time');
  const idxGen = header.indexOf('GEN_VAL_MO');
  const idxCon = header.indexOf('CON_VAL_MO');
  if (idxTime < 0 || idxGen < 0) return [];

  const rows: UsCensusMonthlyRow[] = [];
  for (let i = 1; i < payload.length; i++) {
    const line = payload[i];
    if (!Array.isArray(line)) continue;
    const month = String(line[idxTime] || '').trim();
    const gen = Number(line[idxGen] ?? 0);
    const con = idxCon >= 0 ? Number(line[idxCon] ?? 0) : 0;
    if (!month || !Number.isFinite(gen)) continue;
    rows.push({
      month,
      generalImportUsd: Math.round(gen),
      consumptionImportUsd: Number.isFinite(con) ? Math.round(con) : 0,
    });
  }
  return rows.sort((a, b) => a.month.localeCompare(b.month));
}

export async function getUsCensusMonthlyImports(
  db: DbClient,
  input: { hsCode: string; year?: string }
): Promise<UsCensusResponse> {
  if (!isUsCensusConfigured()) {
    throw createServiceError(
      'U.S. Census International Trade API is not configured. Set US_CENSUS_API_KEY in .env (free key from api.census.gov) and restart ExportSphere.',
      412,
      'US_CENSUS_NOT_CONFIGURED'
    );
  }

  const hsCode = normalizeHsCode(input.hsCode);
  const year = normalizeYear(input.year);
  const cacheKey = `uscensus:v1:hs=${hsCode}:y=${year}`;

  const cached = await getCached<UsCensusMonthlyRow[]>(db, cacheKey);
  if (cached) {
    return {
      provider: 'us_census',
      provenance: 'verified_official',
      hsCode,
      year,
      rows: cached.data,
      cached: true,
      fetchedAt: cached.fetchedAt,
      sourceLabel: 'U.S. Census Bureau International Trade API',
      sourceUrl: 'https://www.census.gov/foreign-trade/index.html',
    };
  }

  const qs = new URLSearchParams({
    get: 'GEN_VAL_MO,CON_VAL_MO',
    I_COMMODITY: hsCode,
    CTY_CODE: '-',
    time: `from ${year}-01 to ${year}-12`,
    key: config.usCensus.apiKey,
  });

  let res: Response;
  try {
    res = await fetch(`https://api.census.gov/data/timeseries/intltrade/imports/hs?${qs.toString()}`, {
      signal: AbortSignal.timeout(12_000),
    });
  } catch (err: unknown) {
    const msg = redactSecrets((err as Error)?.message || 'Network error');
    throw createServiceError(`Unable to reach U.S. Census API: ${msg}`, 502, 'US_CENSUS_NETWORK_ERROR');
  }

  if (res.status === 204) {
    const saved = await setCached(
      db,
      { provider: 'us_census', cacheKey, hsCode, reporterCode: 'USA', period: year, flow: 'M' },
      []
    );
    return {
      provider: 'us_census',
      provenance: 'verified_official',
      hsCode,
      year,
      rows: [],
      cached: false,
      fetchedAt: saved.fetchedAt,
      sourceLabel: 'U.S. Census Bureau International Trade API',
      sourceUrl: 'https://www.census.gov/foreign-trade/index.html',
    };
  }

  const rawText = await res.text().catch(() => '');
  if (!res.ok) {
    throw createServiceError(
      `U.S. Census API error (HTTP ${res.status}): ${redactSecrets(rawText.slice(0, 200))}`,
      res.status === 429 ? 429 : 502,
      'US_CENSUS_HTTP_ERROR'
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw createServiceError('U.S. Census API returned malformed JSON.', 502, 'US_CENSUS_BAD_JSON');
  }

  const rows = parseUsCensusRows(parsed);
  const saved = await setCached(
    db,
    { provider: 'us_census', cacheKey, hsCode, reporterCode: 'USA', period: year, flow: 'M' },
    rows
  );

  return {
    provider: 'us_census',
    provenance: 'verified_official',
    hsCode,
    year,
    rows,
    cached: false,
    fetchedAt: saved.fetchedAt,
    sourceLabel: 'U.S. Census Bureau International Trade API',
    sourceUrl: 'https://www.census.gov/foreign-trade/index.html',
  };
}

export interface HsReferenceItem {
  code: string;
  description: string;
}

let inMemoryHsRef: HsReferenceItem[] | null = null;
let hsRefInFlight: Promise<HsReferenceItem[]> | null = null;

async function downloadAndCacheHsRef(db: DbClient): Promise<HsReferenceItem[]> {
  let res: Response;
  try {
    res = await fetch('https://comtradeapi.un.org/files/v1/app/reference/HS.json', {
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err: unknown) {
    throw createServiceError(
      `Unable to download official UN Comtrade HS reference table: ${redactSecrets(
        (err as Error)?.message || 'Network error'
      )}`,
      502,
      'HS_REF_UNAVAILABLE'
    );
  }
  if (!res.ok) {
    throw createServiceError(
      `UN Comtrade HS reference returned HTTP ${res.status}.`,
      502,
      'HS_REF_HTTP_ERROR'
    );
  }
  const data = (await res.json().catch(() => ({}))) as {
    results?: Array<{ id?: string; text?: string; aggrLevel?: number }>;
  };
  const items: HsReferenceItem[] = (data.results || [])
    .filter((r) => typeof r.id === 'string' && /^\d{2,6}$/.test(r.id) && r.text)
    .map((r) => ({
      code: r.id!,
      description: String(r.text).replace(/^\d+\s*-\s*/, '').trim(),
    }));
  inMemoryHsRef = items;
  await setCached(
    db,
    { provider: 'un_comtrade', cacheKey: 'comtrade:ref:HS', ttlMs: HS_REF_CACHE_TTL_MS },
    items
  );
  return items;
}

export async function searchOfficialHsCodes(
  db: DbClient,
  query: string,
  limit = 15
): Promise<{ items: HsReferenceItem[]; source: string; cached: boolean }> {
  const q = String(query || '').trim().toLowerCase();
  if (q.length < 2) {
    return { items: [], source: 'UN Comtrade Official HS Reference', cached: false };
  }

  let cached = false;
  if (!inMemoryHsRef) {
    const dbCached = await getCached<HsReferenceItem[]>(db, 'comtrade:ref:HS');
    if (dbCached) {
      inMemoryHsRef = dbCached.data;
      cached = true;
    } else {
      if (!hsRefInFlight) {
        hsRefInFlight = downloadAndCacheHsRef(db).finally(() => {
          hsRefInFlight = null;
        });
      }
      await hsRefInFlight;
    }
  } else {
    cached = true;
  }

  const max = Math.max(1, Math.min(30, limit));
  const ref = inMemoryHsRef || [];
  const matches = ref
    .filter((item) => item.code.startsWith(q) || item.description.toLowerCase().includes(q))
    .slice(0, max);

  return {
    items: matches,
    source: 'UN Comtrade Official HS Reference',
    cached,
  };
}

export async function testUnComtradeConnection(): Promise<{ connected: boolean; message: string }> {
  const hasKey = isUnComtradeConfigured();
  const base = hasKey
    ? 'https://comtradeapi.un.org/data/v1/get/C/A/HS'
    : 'https://comtradeapi.un.org/public/v1/preview/C/A/HS';
  const qs = new URLSearchParams({
    period: '2023',
    cmdCode: '8306',
    flowCode: 'M',
    reporterCode: '842',
    partnerCode: '0',
    partner2Code: '0',
    customsCode: 'C00',
    motCode: '0',
    maxRecords: '1',
    format: 'JSON',
  });
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (hasKey) headers['Ocp-Apim-Subscription-Key'] = config.unComtrade.apiKey;

  try {
    await throttleComtrade();
    const res = await fetch(`${base}?${qs.toString()}`, { headers, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) {
      return {
        connected: false,
        message: `UN Comtrade returned HTTP ${res.status}.${hasKey ? ' Verify UN_COMTRADE_API_KEY.' : ''}`,
      };
    }
    return {
      connected: true,
      message: hasKey
        ? 'Connected to UN Comtrade API v1 (subscription key).'
        : 'Connected to UN Comtrade API v1 public preview (no key configured; 500-row cap).',
    };
  } catch (err: unknown) {
    return {
      connected: false,
      message: `Unable to reach UN Comtrade API: ${redactSecrets((err as Error).message)}`,
    };
  }
}

export async function testUsCensusConnection(): Promise<{ connected: boolean; message: string }> {
  if (!isUsCensusConfigured()) {
    return {
      connected: false,
      message: 'US_CENSUS_API_KEY is not set in the server environment (.env).',
    };
  }
  try {
    const qs = new URLSearchParams({
      get: 'GEN_VAL_MO',
      I_COMMODITY: '8306',
      CTY_CODE: '-',
      time: '2024-01',
      key: config.usCensus.apiKey,
    });
    const res = await fetch(`https://api.census.gov/data/timeseries/intltrade/imports/hs?${qs.toString()}`, {
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok && res.status !== 204) {
      return {
        connected: false,
        message: `U.S. Census API returned HTTP ${res.status}. Verify US_CENSUS_API_KEY.`,
      };
    }
    return { connected: true, message: 'Connected successfully to U.S. Census International Trade API.' };
  } catch (err: unknown) {
    return {
      connected: false,
      message: `Unable to reach U.S. Census API: ${redactSecrets((err as Error).message)}`,
    };
  }
}
