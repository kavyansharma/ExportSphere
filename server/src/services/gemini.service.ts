import { config, isGeminiConfigured } from '../config.js';
import type { AiClassification, LeadRow } from '../types.js';
import { createHttpError, redactSecrets } from '../utils/helpers.js';

export const ALLOWED_CLASSIFICATIONS: Exclude<
  AiClassification,
  'Unclassified' | 'B2B Company' | 'Individual Buyer'
>[] = [
  'Importer',
  'Wholesaler',
  'Distributor',
  'Retailer',
  'Manufacturer',
  'Individual Consumer',
  'Supplier',
  'Irrelevant Prospect',
];

export interface ClassificationOutput {
  classification: Exclude<AiClassification, 'Unclassified'>;
  confidence: number | null;
  reasoning: string;
  nextAction: string;
  provider: 'gemini' | 'local-rule-preview';
}

const FREE_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'yahoo.com',
  'outlook.com',
  'hotmail.com',
  'icloud.com',
  'aol.com',
]);

/**
 * Deterministic keyword-based preview clearly labeled as `local-rule-preview`.
 * Used ONLY when the user explicitly requests a local rule preview while Gemini is disconnected.
 */
export function runLocalRulePreview(lead: Pick<LeadRow, 'company_name' | 'designation' | 'email' | 'notes' | 'website' | 'product_interest'>): ClassificationOutput {
  const text = `${lead.company_name} ${lead.designation} ${lead.notes}`.toLowerCase();
  const domain = (lead.email.split('@')[1] || '').toLowerCase();

  // Rule preview is deterministic keyword matching — never fabricate an AI confidence score.
  if (/\b(import|importer|importers|imports|global trade|trade house|trading co)\b/.test(text)) {
    return {
      classification: 'Importer',
      confidence: null,
      reasoning: 'Local rule preview: matched importer/import-trade keywords in company or title.',
      nextAction: 'Send export catalogue with FOB/CIF pricing and MOQ.',
      provider: 'local-rule-preview',
    };
  }
  if (/\b(wholesale|wholesaler|mart|bulk|cash & carry)\b/.test(text)) {
    return {
      classification: 'Wholesaler',
      confidence: null,
      reasoning: 'Local rule preview: matched wholesale/bulk keywords in profile.',
      nextAction: 'Share tiered wholesale price list and carton packing details.',
      provider: 'local-rule-preview',
    };
  }
  if (/\b(distribut|supply chain|logistics|reseller)\b/.test(text)) {
    return {
      classification: 'Distributor',
      confidence: null,
      reasoning: 'Local rule preview: matched distributor/supply keywords in profile.',
      nextAction: 'Pitch regional distribution terms and sample kit.',
      provider: 'local-rule-preview',
    };
  }
  if (/\b(manufactur|factory|maker|artisan workshop|fabricat)\b/.test(text)) {
    return {
      classification: 'Manufacturer',
      confidence: null,
      reasoning: 'Local rule preview: matched manufacturer/factory keywords in profile.',
      nextAction: 'Check whether they source private-label components or are a competitor.',
      provider: 'local-rule-preview',
    };
  }
  if (/\b(exporter|supplier|vendor|raw material)\b/.test(text)) {
    return {
      classification: 'Supplier',
      confidence: null,
      reasoning: 'Local rule preview: matched supplier/exporter keywords (likely peer seller).',
      nextAction: 'Verify website before outreach; skip if direct competitor.',
      provider: 'local-rule-preview',
    };
  }
  if (/\b(boutique|retail|retailer|shop|store|gallery|showroom|merchandising)\b/.test(text)) {
    return {
      classification: 'Retailer',
      confidence: null,
      reasoning: 'Local rule preview: matched retail/store/showroom keywords in profile.',
      nextAction: 'Introduce best-selling SKUs with low starter MOQ.',
      provider: 'local-rule-preview',
    };
  }
  if (
    (domain && FREE_EMAIL_DOMAINS.has(domain)) ||
    /\b(independent|freelance|personal|studio owner|practitioner|consumer)\b/.test(text)
  ) {
    return {
      classification: 'Individual Consumer',
      confidence: null,
      reasoning: 'Local rule preview: matched individual/personal email or practitioner indicator.',
      nextAction: 'Review whether they buy in wholesale quantity before emailing.',
      provider: 'local-rule-preview',
    };
  }
  if (/\b(agency|consulting|software|real estate|law firm|marketing|recruitment)\b/.test(text)) {
    return {
      classification: 'Irrelevant Prospect',
      confidence: null,
      reasoning: 'Local rule preview: matched non-buyer service industry keywords.',
      nextAction: 'Mark as Not Interested unless they source physical decor.',
      provider: 'local-rule-preview',
    };
  }
  return {
    classification: 'Retailer',
    confidence: null,
    reasoning: 'Local rule preview: no specific keyword matched; defaulted to Retailer for manual review.',
    nextAction: 'Inspect company website and run Gemini AI when configured.',
    provider: 'local-rule-preview',
  };
}

export async function classifyWithGemini(
  lead: Pick<LeadRow, 'buyer_name' | 'company_name' | 'designation' | 'country' | 'state' | 'city' | 'website' | 'email' | 'product_interest' | 'lead_source' | 'notes'>,
  model = config.gemini.defaultModel,
  temperature = 0.2
): Promise<ClassificationOutput> {
  if (!isGeminiConfigured()) {
    throw createHttpError(
      'Gemini API is not configured. Set GEMINI_API_KEY in the server .env file and restart the backend.',
      412,
      'GEMINI_NOT_CONFIGURED'
    );
  }

  const prompt = [
    'You are an international B2B export lead analyst for an Indian handicraft & home decor exporter.',
    `Classify the following buyer into EXACTLY ONE of these categories: ${ALLOWED_CLASSIFICATIONS.join(', ')}.`,
    'Respond strictly with valid JSON matching: {"classification": "<category>", "confidence": <0.0-1.0 or null>, "reasoning": "<one concise sentence>", "next_action": "<one short practical next step for the exporter>"}',
    '',
    `Buyer Name: ${lead.buyer_name}`,
    `Company: ${lead.company_name}`,
    `Designation: ${lead.designation}`,
    `Location: ${[lead.city, lead.state, lead.country].filter(Boolean).join(', ')}`,
    `Website: ${lead.website}`,
    `Email Domain: ${(lead.email.split('@')[1] || '').toLowerCase()}`,
    `Product Interest: ${lead.product_interest}`,
    `Lead Source: ${lead.lead_source}`,
    `Notes: ${lead.notes}`,
  ].join('\n');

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
    const safeMsg = redactSecrets((err as Error)?.message || 'Network error');
    throw createHttpError(`Unable to reach Gemini API: ${safeMsg}`, 502, 'GEMINI_NETWORK_ERROR');
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Gemini API request failed (${res.status}): ${text.slice(0, 200)}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
  const parsed = JSON.parse(rawText) as {
    classification?: string;
    confidence?: number | null;
    reasoning?: string;
    next_action?: string;
  };

  const matched = ALLOWED_CLASSIFICATIONS.find(
    (c) => c.toLowerCase() === String(parsed.classification || '').toLowerCase()
  );
  if (!matched) {
    throw new Error(`Gemini returned unsupported classification: "${parsed.classification}"`);
  }

  const rawConf = parsed.confidence;
  const confidence =
    typeof rawConf === 'number' && Number.isFinite(rawConf)
      ? Math.max(0, Math.min(1, rawConf))
      : null;

  return {
    classification: matched,
    confidence,
    reasoning: String(parsed.reasoning || 'Classified via Gemini API.').slice(0, 300),
    nextAction: String(parsed.next_action || '').slice(0, 240),
    provider: 'gemini',
  };
}

export async function testGeminiConnection(model = config.gemini.defaultModel): Promise<{
  connected: boolean;
  message: string;
}> {
  if (!isGeminiConfigured()) {
    return {
      connected: false,
      message: 'GEMINI_API_KEY is not set in the server environment (.env).',
    };
  }
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}`;
    const res = await fetch(url, {
      headers: { 'x-goog-api-key': config.gemini.apiKey },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      return {
        connected: false,
        message: `Gemini API returned HTTP ${res.status}. Verify GEMINI_API_KEY and model name.`,
      };
    }
    return {
      connected: true,
      message: `Connected successfully to Gemini model "${model}".`,
    };
  } catch (err: unknown) {
    const safeMsg = redactSecrets((err as Error).message);
    return {
      connected: false,
      message: `Unable to reach Gemini API: ${safeMsg}`,
    };
  }
}
