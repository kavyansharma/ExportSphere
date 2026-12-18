import { config, isGooglePlacesConfigured, isHunterConfigured } from '../config.js';
import type { DbClient } from '../db/index.js';
import type { ProvenanceTier } from '../types.js';
import {
  createHttpError,
  redactSecrets,
  type HttpError,
} from '../utils/helpers.js';

// Re-export under the original names so existing imports and tests keep working.
export type ServiceError = HttpError;
export const createServiceError = createHttpError;
export { redactSecrets };

export interface LiveSearchParams {
  query_product: string;
  hs_code?: string;
  country?: string;
  state?: string;
  city?: string;
  industry?: string;
  maxResults?: number;
}

export interface NormalizedDiscoveryCandidate {
  provider: 'google_places';
  external_id: string;
  company_name: string;
  industry: string;
  country: string;
  state: string;
  city: string;
  address: string;
  website: string;
  phone: string;
  email: string;
  email_provenance: string;
  source_url: string;
  business_status: string;
  provenance: ProvenanceTier;
  expires_at: string;
}

interface GooglePlaceAddressComponent {
  longText?: string;
  shortText?: string;
  types?: string[];
}

interface GooglePlaceItem {
  id?: string;
  displayName?: { text?: string; languageCode?: string };
  formattedAddress?: string;
  websiteUri?: string;
  internationalPhoneNumber?: string;
  googleMapsUri?: string;
  primaryTypeDisplayName?: { text?: string };
  businessStatus?: string;
  addressComponents?: GooglePlaceAddressComponent[];
}

interface GooglePlacesResponse {
  places?: GooglePlaceItem[];
  error?: { message?: string; status?: string };
}

const PLACES_FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.websiteUri',
  'places.internationalPhoneNumber',
  'places.googleMapsUri',
  'places.primaryTypeDisplayName',
  'places.businessStatus',
  'places.addressComponents',
].join(',');

// 24-hour TTL for non-ID Google Places fields per Maps Platform caching terms
const PLACES_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Deletes Google Places discovery results whose 24-hour TTL has expired.
 * Ensures stale restricted Google Places content is never served or copied into CRM records.
 */
export async function purgeExpiredGooglePlacesResults(
  db: DbClient,
  ownerId?: number
): Promise<number> {
  const now = new Date().toISOString();
  if (ownerId !== undefined) {
    const res = await db.run(
      "DELETE FROM discovery_results WHERE provider = 'google_places' AND owner_id = ? AND expires_at IS NOT NULL AND expires_at <= ?",
      [ownerId, now]
    );
    return res.changes;
  }
  const res = await db.run(
    "DELETE FROM discovery_results WHERE provider = 'google_places' AND expires_at IS NOT NULL AND expires_at <= ?",
    [now]
  );
  return res.changes;
}

const PLACE_DETAILS_FIELD_MASK = [
  'id',
  'displayName',
  'formattedAddress',
  'websiteUri',
  'internationalPhoneNumber',
  'googleMapsUri',
  'primaryTypeDisplayName',
  'businessStatus',
].join(',');

/**
 * On-demand, ephemeral Google Places Details fetch for a stored place_id.
 * NEVER persisted to the CRM leads table (returned directly to the UI with no-store headers).
 */
export async function getGooglePlaceDetails(placeId: string): Promise<{
  placeId: string;
  companyName: string;
  address: string;
  website: string;
  phone: string;
  googleMapsUri: string;
  industry: string;
  businessStatus: string;
  fetchedAt: string;
  attribution: string;
}> {
  if (!isGooglePlacesConfigured()) {
    throw createServiceError(
      'Google Places API (New) is not configured. Set GOOGLE_PLACES_API_KEY in .env to load live place details.',
      412,
      'GOOGLE_PLACES_NOT_CONFIGURED'
    );
  }
  const cleanId = String(placeId || '').trim();
  if (!cleanId || cleanId.length > 255) {
    throw createServiceError('Invalid Google Place ID.', 400, 'INVALID_PLACE_ID');
  }
  const url = `https://places.googleapis.com/v1/places/${encodeURIComponent(cleanId)}`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'GET',
      headers: {
        'X-Goog-Api-Key': config.googlePlaces.apiKey,
        'X-Goog-FieldMask': PLACE_DETAILS_FIELD_MASK,
      },
      signal: AbortSignal.timeout(10_000),
    });
  } catch (err: unknown) {
    throw createServiceError(
      `Unable to reach Google Places API: ${redactSecrets((err as Error)?.message || 'Network error')}`,
      502,
      'GOOGLE_PLACES_NETWORK_ERROR'
    );
  }
  const rawText = await res.text().catch(() => '');
  let parsed: GooglePlaceItem & { error?: { message?: string } } = {};
  try {
    parsed = rawText ? (JSON.parse(rawText) as GooglePlaceItem & { error?: { message?: string } }) : {};
  } catch {
    throw createServiceError('Google Places API returned malformed JSON.', 502, 'GOOGLE_PLACES_BAD_JSON');
  }
  if (!res.ok) {
    const detail = redactSecrets(parsed.error?.message || rawText.slice(0, 200));
    throw createServiceError(
      `Google Places API error (HTTP ${res.status}): ${detail}`,
      res.status === 429 ? 429 : 502,
      res.status === 429 ? 'GOOGLE_PLACES_RATE_LIMITED' : 'GOOGLE_PLACES_HTTP_ERROR'
    );
  }
  const rawWebsite = String(parsed.websiteUri || '').trim();
  const rawMaps = String(parsed.googleMapsUri || '').trim();
  return {
    placeId: String(parsed.id || cleanId),
    companyName: String(parsed.displayName?.text || '').trim(),
    address: String(parsed.formattedAddress || '').trim(),
    website: /^https?:\/\//i.test(rawWebsite) ? rawWebsite : '',
    phone: String(parsed.internationalPhoneNumber || '').trim(),
    googleMapsUri: /^https?:\/\//i.test(rawMaps) ? rawMaps : '',
    industry: String(parsed.primaryTypeDisplayName?.text || '').trim(),
    businessStatus: String(parsed.businessStatus || '').trim(),
    fetchedAt: new Date().toISOString(),
    attribution: 'Data displayed live from Google Maps (not permanently stored).',
  };
}

function pickAddressComponent(
  components: GooglePlaceAddressComponent[] | undefined,
  types: string[]
): string {
  if (!Array.isArray(components)) return '';
  for (const t of types) {
    const match = components.find((c) => Array.isArray(c.types) && c.types.includes(t));
    if (match?.longText) return match.longText.trim();
  }
  return '';
}

function buildTextQuery(params: LiveSearchParams): string {
  const parts: string[] = [];
  if (params.query_product.trim()) parts.push(params.query_product.trim());
  if (params.industry?.trim()) parts.push(params.industry.trim());
  else parts.push('wholesale importer distributor retailer');
  const location = [params.city, params.state, params.country]
    .map((s) => (s || '').trim())
    .filter(Boolean)
    .join(', ');
  if (location) parts.push(`in ${location}`);
  return parts.join(' ').trim();
}

export function parseGooglePlacesResponse(
  payload: GooglePlacesResponse,
  fallbackLocation: { country?: string; state?: string; city?: string } = {}
): NormalizedDiscoveryCandidate[] {
  const places = Array.isArray(payload?.places) ? payload.places : [];
  const expiresAt = new Date(Date.now() + PLACES_CACHE_TTL_MS).toISOString();
  const seen = new Set<string>();
  const out: NormalizedDiscoveryCandidate[] = [];

  for (const place of places) {
    const name = String(place.displayName?.text || '').trim();
    const id = String(place.id || '').trim();
    if (!name || !id || seen.has(id)) continue;
    seen.add(id);

    const country =
      pickAddressComponent(place.addressComponents, ['country']) ||
      (fallbackLocation.country || '').trim();
    const state =
      pickAddressComponent(place.addressComponents, [
        'administrative_area_level_1',
        'administrative_area_level_2',
      ]) || (fallbackLocation.state || '').trim();
    const city =
      pickAddressComponent(place.addressComponents, [
        'locality',
        'postal_town',
        'sublocality_level_1',
        'administrative_area_level_3',
      ]) || (fallbackLocation.city || '').trim();

    const rawWebsite = String(place.websiteUri || '').trim();
    const website = /^https?:\/\//i.test(rawWebsite) ? rawWebsite : '';
    const rawMaps = String(place.googleMapsUri || '').trim();
    const sourceUrl = /^https?:\/\//i.test(rawMaps) ? rawMaps : '';

    out.push({
      provider: 'google_places',
      external_id: id,
      company_name: name,
      industry: String(place.primaryTypeDisplayName?.text || '').trim(),
      country,
      state,
      city,
      address: String(place.formattedAddress || '').trim(),
      website,
      phone: String(place.internationalPhoneNumber || '').trim(),
      // Google Places API does NOT provide email addresses; never fabricate one.
      email: '',
      email_provenance: '',
      source_url: sourceUrl,
      business_status: String(place.businessStatus || '').trim(),
      provenance: 'unverified_external',
      expires_at: expiresAt,
    });
  }

  return out;
}

export async function searchGooglePlaces(
  params: LiveSearchParams
): Promise<{ textQuery: string; results: NormalizedDiscoveryCandidate[] }> {
  if (!isGooglePlacesConfigured()) {
    throw createServiceError(
      'Google Places API (New) is not configured. Set GOOGLE_PLACES_API_KEY in the server .env file and restart ExportSphere to run live buyer discovery.',
      412,
      'GOOGLE_PLACES_NOT_CONFIGURED'
    );
  }

  const textQuery = buildTextQuery(params);
  if (!textQuery) {
    throw createServiceError('Provide at least a product, industry, or location to search.', 400, 'INVALID_QUERY');
  }

  const pageSize = Math.max(1, Math.min(20, Number(params.maxResults || 15)));
  const url = 'https://places.googleapis.com/v1/places:searchText';

  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': config.googlePlaces.apiKey,
        'X-Goog-FieldMask': PLACES_FIELD_MASK,
      },
      body: JSON.stringify({
        textQuery,
        pageSize,
        languageCode: 'en',
      }),
      signal: AbortSignal.timeout(12_000),
    });
  } catch (err: unknown) {
    const msg = redactSecrets((err as Error)?.message || 'Network request failed');
    throw createServiceError(`Unable to reach Google Places API: ${msg}`, 502, 'GOOGLE_PLACES_NETWORK_ERROR');
  }

  const rawText = await res.text().catch(() => '');
  let parsed: GooglePlacesResponse = {};
  try {
    parsed = rawText ? (JSON.parse(rawText) as GooglePlacesResponse) : {};
  } catch {
    if (!res.ok) {
      throw createServiceError(
        `Google Places API returned HTTP ${res.status}.`,
        res.status === 429 ? 429 : 502,
        'GOOGLE_PLACES_HTTP_ERROR'
      );
    }
    throw createServiceError('Google Places API returned malformed JSON.', 502, 'GOOGLE_PLACES_BAD_JSON');
  }

  if (!res.ok) {
    const detail = redactSecrets(parsed.error?.message || rawText.slice(0, 200));
    if (res.status === 401 || res.status === 403) {
      throw createServiceError(
        `Google Places API authentication failed (HTTP ${res.status}). Check GOOGLE_PLACES_API_KEY and Places API (New) billing/restrictions. ${detail}`,
        502,
        'GOOGLE_PLACES_AUTH_ERROR'
      );
    }
    if (res.status === 429) {
      throw createServiceError(
        'Google Places API rate/quota limit reached. Please retry later.',
        429,
        'GOOGLE_PLACES_RATE_LIMITED'
      );
    }
    throw createServiceError(
      `Google Places API error (HTTP ${res.status}): ${detail}`,
      502,
      'GOOGLE_PLACES_HTTP_ERROR'
    );
  }

  const results = parseGooglePlacesResponse(parsed, {
    country: params.country,
    state: params.state,
    city: params.city,
  });

  return { textQuery, results };
}

export function extractDomainFromUrl(website: string): string {
  const trimmed = String(website || '').trim();
  if (!trimmed) return '';
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const u = new URL(withProto);
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    if (!host || !host.includes('.') || host === 'localhost') return '';
    return host;
  } catch {
    return '';
  }
}

interface HunterEmailEntry {
  value?: string;
  type?: string;
  confidence?: number;
  first_name?: string;
  last_name?: string;
  position?: string;
}

interface HunterResponse {
  data?: {
    domain?: string;
    organization?: string;
    emails?: HunterEmailEntry[];
  };
  errors?: Array<{ id?: string; code?: number; details?: string }>;
}

export interface HunterEnrichResult {
  found: boolean;
  domain: string;
  email: string;
  confidence: number | null;
  type: string;
  position: string;
  message: string;
}

export function parseHunterResponse(payload: HunterResponse, domain: string): HunterEnrichResult {
  const emails = Array.isArray(payload?.data?.emails) ? payload.data!.emails! : [];
  const valid = emails
    .filter((e) => typeof e.value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.value.trim()))
    .sort((a, b) => Number(b.confidence ?? 0) - Number(a.confidence ?? 0));

  if (valid.length === 0) {
    return {
      found: false,
      domain,
      email: '',
      confidence: null,
      type: '',
      position: '',
      message: `Hunter.io returned no public email addresses for ${domain}.`,
    };
  }

  const best = valid[0];
  return {
    found: true,
    domain,
    email: best.value!.trim().toLowerCase(),
    confidence: typeof best.confidence === 'number' ? Math.max(0, Math.min(100, Math.round(best.confidence))) : null,
    type: String(best.type || '').trim(),
    position: String(best.position || '').trim(),
    message: `Found ${best.value!.trim().toLowerCase()} via Hunter.io domain search.`,
  };
}

export async function enrichDomainWithHunter(websiteOrDomain: string): Promise<HunterEnrichResult> {
  if (!isHunterConfigured()) {
    throw createServiceError(
      'Hunter.io is not configured. Set HUNTER_API_KEY in the server .env file and restart ExportSphere to enable opt-in domain email enrichment.',
      412,
      'HUNTER_NOT_CONFIGURED'
    );
  }

  const domain = extractDomainFromUrl(websiteOrDomain);
  if (!domain) {
    throw createServiceError(
      'This company does not have a valid website domain to look up.',
      400,
      'INVALID_DOMAIN'
    );
  }

  const url = `https://api.hunter.io/v2/domain-search?domain=${encodeURIComponent(domain)}&limit=3`;

  let res: Response;
  try {
    res = await fetch(url, {
      headers: { 'X-API-KEY': config.hunter.apiKey },
      signal: AbortSignal.timeout(12_000),
    });
  } catch (err: unknown) {
    const msg = redactSecrets((err as Error)?.message || 'Network request failed');
    throw createServiceError(`Unable to reach Hunter.io API: ${msg}`, 502, 'HUNTER_NETWORK_ERROR');
  }

  const rawText = await res.text().catch(() => '');
  let parsed: HunterResponse = {};
  try {
    parsed = rawText ? (JSON.parse(rawText) as HunterResponse) : {};
  } catch {
    throw createServiceError('Hunter.io API returned malformed JSON.', 502, 'HUNTER_BAD_JSON');
  }

  if (!res.ok) {
    const detail = redactSecrets(parsed.errors?.[0]?.details || rawText.slice(0, 200));
    if (res.status === 401 || res.status === 403) {
      throw createServiceError(
        `Hunter.io authentication failed (HTTP ${res.status}). Check HUNTER_API_KEY.`,
        502,
        'HUNTER_AUTH_ERROR'
      );
    }
    if (res.status === 429) {
      throw createServiceError(
        'Hunter.io monthly credit or rate limit reached.',
        429,
        'HUNTER_RATE_LIMITED'
      );
    }
    throw createServiceError(`Hunter.io API error (HTTP ${res.status}): ${detail}`, 502, 'HUNTER_HTTP_ERROR');
  }

  return parseHunterResponse(parsed, domain);
}

export async function testGooglePlacesConnection(): Promise<{ connected: boolean; message: string }> {
  if (!isGooglePlacesConfigured()) {
    return {
      connected: false,
      message: 'GOOGLE_PLACES_API_KEY is not set in the server environment (.env).',
    };
  }
  try {
    const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': config.googlePlaces.apiKey,
        'X-Goog-FieldMask': 'places.id',
      },
      body: JSON.stringify({ textQuery: 'home decor wholesale Houston', pageSize: 1 }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      return {
        connected: false,
        message: `Google Places API returned HTTP ${res.status}. Verify GOOGLE_PLACES_API_KEY and ensure Places API (New) is enabled.`,
      };
    }
    return { connected: true, message: 'Connected successfully to Google Places API (New).' };
  } catch (err: unknown) {
    return {
      connected: false,
      message: `Unable to reach Google Places API: ${redactSecrets((err as Error).message)}`,
    };
  }
}

export async function testHunterConnection(): Promise<{ connected: boolean; message: string }> {
  if (!isHunterConfigured()) {
    return {
      connected: false,
      message: 'HUNTER_API_KEY is not set in the server environment (.env).',
    };
  }
  try {
    const url = 'https://api.hunter.io/v2/account';
    const res = await fetch(url, {
      headers: { 'X-API-KEY': config.hunter.apiKey },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      return {
        connected: false,
        message: `Hunter.io returned HTTP ${res.status}. Verify HUNTER_API_KEY.`,
      };
    }
    const data = (await res.json().catch(() => ({}))) as {
      data?: {
        calls?: { available?: number; used?: number };
        requests?: { searches?: { available?: number; used?: number } };
        plan_name?: string;
      };
    };
    const plan = data.data?.plan_name || 'Hunter';
    const searchQuota = data.data?.requests?.searches;
    const legacyQuota = data.data?.calls;
    const used = searchQuota?.used ?? legacyQuota?.used;
    const avail = searchQuota?.available ?? legacyQuota?.available;
    const quota =
      typeof used === 'number' && typeof avail === 'number'
        ? ` (${used}/${avail} searches used)`
        : '';
    return { connected: true, message: `Connected to Hunter.io (${plan}${quota}).` };
  } catch (err: unknown) {
    return {
      connected: false,
      message: `Unable to reach Hunter.io API: ${redactSecrets((err as Error).message)}`,
    };
  }
}
