import dns from 'node:dns/promises';
import type { EmailVerificationStatus } from '../types.js';

const EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

const DISPOSABLE_DOMAINS = new Set([
  'mailinator.com',
  'guerrillamail.com',
  '10minutemail.com',
  'temp-mail.org',
  'yopmail.com',
  'throwawaymail.com',
  'trashmail.com',
  'sharklasers.com',
]);

const RESERVED_SAMPLE_TLDS = ['.example', '.invalid', '.test', '.localhost'];
const RESERVED_SAMPLE_DOMAINS = new Set(['example.com', 'example.org', 'example.net']);

export interface VerificationResult {
  status: EmailVerificationStatus;
  reason: string;
  checkedAt: string;
  checks: {
    syntax: boolean;
    disposable: boolean;
    sampleDomain: boolean;
    mxFound: boolean | null;
  };
}

function isSampleDomain(domain: string): boolean {
  const lower = domain.toLowerCase();
  if (RESERVED_SAMPLE_DOMAINS.has(lower)) return true;
  return RESERVED_SAMPLE_TLDS.some((tld) => lower.endsWith(tld));
}

async function lookupMxWithTimeout(domain: string, timeoutMs = 4000): Promise<'found' | 'null_mx' | 'not_found' | 'error'> {
  try {
    const records = await Promise.race([
      dns.resolveMx(domain),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('DNS_TIMEOUT')), timeoutMs)),
    ]);
    if (!Array.isArray(records) || records.length === 0) return 'not_found';
    // RFC 7505 null MX (exchange "" or ".") explicitly states the domain does not accept mail
    const valid = records.filter((r) => r.exchange && r.exchange.trim() !== '' && r.exchange.trim() !== '.');
    return valid.length > 0 ? 'found' : 'null_mx';
  } catch (err: unknown) {
    const code = (err as NodeJS.ErrnoException)?.code || '';
    if (code === 'ENOTFOUND' || code === 'ENODATA' || code === 'NXDOMAIN') {
      return 'not_found';
    }
    return 'error';
  }
}

export async function verifyEmailAddress(email: string): Promise<VerificationResult> {
  const checkedAt = new Date().toISOString();
  const trimmed = (email || '').trim().toLowerCase();

  if (!trimmed || !EMAIL_REGEX.test(trimmed)) {
    return {
      status: 'Invalid',
      reason: 'Email format is invalid (failed RFC syntax validation).',
      checkedAt,
      checks: { syntax: false, disposable: false, sampleDomain: false, mxFound: null },
    };
  }

  const domain = trimmed.split('@')[1] || '';

  if (DISPOSABLE_DOMAINS.has(domain)) {
    return {
      status: 'Invalid',
      reason: `Disposable email provider (${domain}) is not recommended for B2B outreach.`,
      checkedAt,
      checks: { syntax: true, disposable: true, sampleDomain: false, mxFound: null },
    };
  }

  if (isSampleDomain(domain)) {
    return {
      status: 'Unknown',
      reason: `Reserved synthetic sample domain (${domain}). Live MX verification cannot run on sample addresses.`,
      checkedAt,
      checks: { syntax: true, disposable: false, sampleDomain: true, mxFound: null },
    };
  }

  const mx = await lookupMxWithTimeout(domain);
  if (mx === 'found') {
    return {
      status: 'Verified',
      reason: 'Valid syntax and active MX mail records detected (SMTP mailbox handshake not enabled).',
      checkedAt,
      checks: { syntax: true, disposable: false, sampleDomain: false, mxFound: true },
    };
  }

  if (mx === 'null_mx') {
    return {
      status: 'Invalid',
      reason: `Domain "${domain}" publishes a null MX record (RFC 7505) and does not accept email.`,
      checkedAt,
      checks: { syntax: true, disposable: false, sampleDomain: false, mxFound: false },
    };
  }

  if (mx === 'not_found') {
    return {
      status: 'Invalid',
      reason: `No MX mail exchange records found for domain "${domain}".`,
      checkedAt,
      checks: { syntax: true, disposable: false, sampleDomain: false, mxFound: false },
    };
  }

  return {
    status: 'Unknown',
    reason: 'Syntax is valid, but live DNS MX lookup could not complete (offline or DNS timeout).',
    checkedAt,
    checks: { syntax: true, disposable: false, sampleDomain: false, mxFound: null },
  };
}
