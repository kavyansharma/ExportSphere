import type { Lead } from '../types';

// Joins CSS class names together while ignoring false/null/undefined entries.
export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

// Converts a raw byte count into a human-readable string like "12.4 KB" or "2.1 MB".
export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let size = bytes;
  let unitIndex = 0;
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex += 1;
  }
  const decimals = unitIndex === 0 ? 0 : 1;
  return `${size.toFixed(decimals)} ${units[unitIndex]}`;
}

export function formatLocation(city?: string, state?: string, country?: string): string {
  return [city, state, country].filter(Boolean).join(', ') || '—';
}

// Only allows http:// and https:// URLs so javascript: links can never be rendered in <a> tags.
export function safeHttpUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!/^https?:\/\/.+/i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function exportLeadsToCsv(leads: Lead[], filename = 'exportbuyer-leads.csv') {
  const headers = [
    'Buyer Name',
    'Company Name',
    'Designation',
    'Country',
    'State',
    'City',
    'Website',
    'Email',
    'Phone',
    'Product Interest',
    'Lead Source',
    'Email Verification',
    'AI Classification',
    'Outreach Status',
    'Record Type',
    'Notes',
  ];

  const escape = (val: unknown) => {
    let s = String(val ?? '');
    // Neutralize CSV formula injection (Excel/Sheets DDE/formula execution)
    if (/^[=+\-@\t\r]/.test(s)) {
      s = `'${s}`;
    }
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };

  const rows = leads.map((l) => [
    l.buyer_name,
    l.company_name,
    l.designation,
    l.country,
    l.state,
    l.city,
    l.website,
    l.email,
    l.phone,
    l.product_interest,
    l.lead_source,
    l.is_sample && l.email_verification_status === 'Verified'
      ? 'Demo (Unverified)'
      : l.email_verification_status,
    l.ai_classification,
    l.outreach_status,
    l.is_sample ? 'Sample' : 'Real',
    l.notes,
  ]);

  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
