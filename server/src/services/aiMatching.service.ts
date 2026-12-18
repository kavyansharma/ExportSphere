import { z } from 'zod';
import { config, isGeminiConfigured } from '../config.js';
import type { DiscoveryResultRow, ProductRow } from '../types.js';
import type { TradeCountryRow } from './tradeIntel.service.js';
import { createServiceError, redactSecrets } from './discoveryProviders.service.js';

export interface HsCodeSuggestion {
  hsCode: string;
  description: string;
  rationale: string;
  provenance: 'ai_recommendation';
}

export interface BuyerMatchScore {
  resultId: number;
  score: number;
  explanation: string;
  provider: 'gemini' | 'rule-preview';
}

const hsSuggestionSchema = z.array(
  z.object({
    hsCode: z.string().regex(/^\d{2,6}$/),
    description: z.string().min(1).max(200),
    rationale: z.string().min(1).max(280),
  })
).max(5);

const matchScoreSchema = z.array(
  z.object({
    resultId: z.number().int().positive(),
    score: z.number().min(0).max(100),
    explanation: z.string().min(1).max(320),
  })
);

async function callGeminiJson<T>(
  prompt: string,
  model = config.gemini.defaultModel,
  temperature = 0.2
): Promise<T> {
  if (!isGeminiConfigured()) {
    throw createServiceError(
      'Gemini API is not configured. Set GEMINI_API_KEY in the server .env file and restart ExportSphere.',
      412,
      'GEMINI_NOT_CONFIGURED'
    );
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': config.gemini.apiKey,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature,
          responseMimeType: 'application/json',
        },
      }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (err: unknown) {
    throw createServiceError(
      `Unable to reach Gemini API: ${redactSecrets((err as Error)?.message || 'Network error')}`,
      502,
      'GEMINI_NETWORK_ERROR'
    );
  }

  const rawText = await res.text().catch(() => '');
  if (!res.ok) {
    throw createServiceError(
      `Gemini API error (HTTP ${res.status}): ${redactSecrets(rawText.slice(0, 200))}`,
      res.status === 429 ? 429 : 502,
      'GEMINI_HTTP_ERROR'
    );
  }

  let wrapper: { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  try {
    wrapper = JSON.parse(rawText);
  } catch {
    throw createServiceError('Gemini API returned malformed response JSON.', 502, 'GEMINI_BAD_JSON');
  }

  const contentText = wrapper.candidates?.[0]?.content?.parts?.[0]?.text || '';
  if (!contentText.trim()) {
    throw createServiceError('Gemini API returned an empty response.', 502, 'GEMINI_EMPTY');
  }

  try {
    return JSON.parse(contentText) as T;
  } catch {
    throw createServiceError('Gemini API returned non-JSON content.', 502, 'GEMINI_BAD_CONTENT');
  }
}

export async function suggestHsCodesWithGemini(input: {
  name: string;
  category?: string;
  description?: string;
  model?: string;
}): Promise<{ suggestions: HsCodeSuggestion[]; disclaimer: string; provider: 'gemini' }> {
  const prompt = [
    'You are an international customs & HS classification assistant.',
    'Given the export product below, suggest 1 to 3 candidate 4-digit or 6-digit Harmonized System (HS) codes.',
    'Respond strictly with a JSON array of objects: [{"hsCode": "830610", "description": "<short official-style heading>", "rationale": "<one concise sentence>"}]',
    'Rules: hsCode must be digits only (2-6 digits, no dots). Do not invent trade statistics or buyer names.',
    '',
    `Product Name: ${input.name}`,
    `Category: ${input.category || 'Unspecified'}`,
    `Description: ${(input.description || '').slice(0, 500)}`,
  ].join('\n');

  const raw = await callGeminiJson<unknown>(prompt, input.model, 0.15);
  const parsed = hsSuggestionSchema.safeParse(raw);
  if (!parsed.success) {
    throw createServiceError(
      'Gemini returned HS suggestions in an unexpected format.',
      502,
      'GEMINI_SCHEMA_ERROR'
    );
  }

  return {
    suggestions: parsed.data.map((s) => ({
      ...s,
      provenance: 'ai_recommendation',
    })),
    disclaimer:
      'AI-generated suggestion only — always verify the final HS code with your customs broker or the official UN Comtrade / DGFT tariff schedule before filing.',
    provider: 'gemini',
  };
}

function tokenize(text: string): Set<string> {
  return new Set(
    String(text || '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 3 && !STOP_WORDS.has(t))
  );
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'your', 'our', 'are', 'inc', 'llc', 'ltd', 'corp', 'co', 'company',
]);

const B2B_KEYWORDS = ['wholesale', 'wholesaler', 'importer', 'import', 'distributor', 'supply', 'trade', 'trading', 'mart', 'store', 'boutique', 'gallery', 'showroom', 'retail', 'home', 'decor', 'gift', 'craft', 'lighting', 'lamp', 'wellness', 'yoga'];

export function runRulePreviewMatch(
  product: Pick<ProductRow, 'name' | 'category' | 'description' | 'hs_code'>,
  candidates: Array<Pick<DiscoveryResultRow, 'id' | 'company_name' | 'industry' | 'country' | 'website' | 'phone' | 'business_status'>>
): BuyerMatchScore[] {
  const prodTokens = tokenize(`${product.name} ${product.category} ${product.description}`);

  return candidates.map((c) => {
    let score = 25;
    const reasons: string[] = [];

    const candText = `${c.company_name} ${c.industry}`.toLowerCase();
    const candTokens = tokenize(candText);

    const overlap: string[] = [];
    for (const t of prodTokens) {
      if (candTokens.has(t)) overlap.push(t);
    }
    if (overlap.length > 0) {
      const bonus = Math.min(30, overlap.length * 12);
      score += bonus;
      reasons.push(`keyword overlap (${overlap.slice(0, 3).join(', ')})`);
    }

    const b2bHits = B2B_KEYWORDS.filter((kw) => candText.includes(kw));
    if (b2bHits.length > 0) {
      score += Math.min(20, b2bHits.length * 7);
      reasons.push(`buyer-type signal (${b2bHits.slice(0, 2).join(', ')})`);
    }

    if (c.website) {
      score += 10;
      reasons.push('has website');
    }
    if (c.phone) {
      score += 5;
    }
    if (c.business_status === 'OPERATIONAL') {
      score += 10;
      reasons.push('operational status');
    } else if (c.business_status && c.business_status.includes('CLOSED')) {
      score -= 20;
      reasons.push(`flagged ${c.business_status}`);
    }

    const clamped = Math.max(0, Math.min(100, Math.round(score)));
    const detail = reasons.length > 0 ? reasons.join('; ') : 'no direct keyword overlap found';
    return {
      resultId: c.id,
      score: clamped,
      explanation: `Rule preview (non-AI): ${detail}.`,
      provider: 'rule-preview',
    };
  });
}

export async function matchProductToBuyers(input: {
  product: Pick<ProductRow, 'id' | 'name' | 'category' | 'description' | 'hs_code' | 'moq' | 'moq_unit' | 'price' | 'currency' | 'country_of_origin'>;
  candidates: Array<Pick<DiscoveryResultRow, 'id' | 'company_name' | 'industry' | 'country' | 'state' | 'city' | 'website' | 'phone' | 'business_status'>>;
  mode: 'gemini' | 'rule-preview';
  model?: string;
  temperature?: number;
}): Promise<BuyerMatchScore[]> {
  if (input.candidates.length === 0) return [];

  if (input.mode === 'rule-preview') {
    return runRulePreviewMatch(input.product, input.candidates);
  }

  const batch = input.candidates.slice(0, 25);
  const prompt = [
    'You are an international B2B export matching analyst.',
    'Score each candidate buyer company (0 to 100) on how likely it is to be a relevant B2B buyer for the exporter product below.',
    'CRITICAL RULES:',
    '- Base your score and explanation strictly on the provided company attributes.',
    '- NEVER invent emails, phone numbers, buyer names, or unverified claims.',
    '- Return a JSON array with one object per candidate: [{"resultId": <int>, "score": <0-100>, "explanation": "<one concise grounded sentence>"}]',
    '',
    'EXPORTER PRODUCT:',
    JSON.stringify({
      name: input.product.name,
      category: input.product.category,
      hs_code: input.product.hs_code || '',
      description: (input.product.description || '').slice(0, 350),
      moq: `${input.product.moq} ${input.product.moq_unit}`,
      unit_price: `${input.product.price} ${input.product.currency}`,
      origin: input.product.country_of_origin,
    }),
    '',
    'CANDIDATE COMPANIES:',
    JSON.stringify(
      batch.map((c) => ({
        resultId: c.id,
        company_name: c.company_name,
        industry: c.industry,
        location: [c.city, c.state, c.country].filter(Boolean).join(', '),
        has_website: Boolean(c.website),
        business_status: c.business_status || 'UNKNOWN',
      }))
    ),
  ].join('\n');

  const raw = await callGeminiJson<unknown>(prompt, input.model, input.temperature ?? 0.2);
  const parsed = matchScoreSchema.safeParse(raw);
  if (!parsed.success) {
    throw createServiceError(
      'Gemini returned buyer match scores in an unexpected format.',
      502,
      'GEMINI_SCHEMA_ERROR'
    );
  }

  const validIds = new Set(batch.map((c) => c.id));
  const out: BuyerMatchScore[] = [];
  const seen = new Set<number>();
  for (const item of parsed.data) {
    if (!validIds.has(item.resultId) || seen.has(item.resultId)) continue;
    seen.add(item.resultId);
    out.push({
      resultId: item.resultId,
      score: Math.max(0, Math.min(100, Math.round(item.score))),
      explanation: item.explanation.trim().slice(0, 300),
      provider: 'gemini',
    });
  }
  return out;
}

const summarySchema = z.object({
  summary: z.string().min(1).max(900),
  keyTakeaways: z.array(z.string().min(1).max(240)).max(5),
});

export async function summarizeTradeIntelWithGemini(input: {
  hsCode: string;
  year: string;
  totalReportedUsd: number;
  topCountries: TradeCountryRow[];
  model?: string;
}): Promise<{ summary: string; keyTakeaways: string[]; provenance: 'ai_recommendation'; disclaimer: string }> {
  if (input.topCountries.length === 0) {
    throw createServiceError('No country trade rows available to summarize.', 400, 'EMPTY_TRADE_DATA');
  }

  const prompt = [
    'You are an international trade analyst assisting an exporter.',
    'Summarize the official UN Comtrade import statistics below in plain business English.',
    'CRITICAL RULES:',
    '- Use ONLY the numbers provided below. Do NOT invent growth rates, tariffs, or company names.',
    '- Respond strictly with JSON: {"summary": "<2-3 concise sentences>", "keyTakeaways": ["<bullet 1>", "<bullet 2>", "<bullet 3>"]}',
    '',
    `HS Code: ${input.hsCode}`,
    `Year: ${input.year}`,
    `Total Reported Imports (USD): ${input.totalReportedUsd}`,
    'Top Importing Countries:',
    JSON.stringify(
      input.topCountries.slice(0, 10).map((c) => ({
        country: c.countryName,
        importValueUsd: c.importValueUsd,
        sharePct: c.sharePct,
        indiaExportUsd: c.indiaExportUsd,
        indiaSharePct: c.indiaSharePct,
      }))
    ),
  ].join('\n');

  const raw = await callGeminiJson<unknown>(prompt, input.model, 0.2);
  const parsed = summarySchema.safeParse(raw);
  if (!parsed.success) {
    throw createServiceError(
      'Gemini returned trade summary in an unexpected format.',
      502,
      'GEMINI_SCHEMA_ERROR'
    );
  }

  return {
    summary: parsed.data.summary.trim(),
    keyTakeaways: parsed.data.keyTakeaways.map((k) => k.trim()),
    provenance: 'ai_recommendation',
    disclaimer:
      'AI-generated summary grounded solely in the UN Comtrade figures shown above. Always verify before making commercial commitments.',
  };
}
