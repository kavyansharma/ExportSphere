import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  HelpCircle,
  Info,
  RefreshCw,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { EMAIL_VERIFICATION_STATUSES, type EmailVerificationStatus, type Lead } from '../types';
import { api } from '../lib/api';
import { formatDateTime } from '../lib/utils';
import { Badge, EmailStatusBadge, RecordTypeBadge, verificationVariant } from '../components/ui/Badge';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States';

interface VerifySummary {
  counts: Record<EmailVerificationStatus, number>;
  realCounts?: Record<EmailVerificationStatus, number>;
  sampleCounts?: Record<EmailVerificationStatus, number>;
  method: string;
}

interface QuickCheckResult {
  email: string;
  status: EmailVerificationStatus;
  reason: string;
}

export function EmailVerificationPage({
  onToast,
  onDataChanged,
  refreshKey,
}: {
  onToast: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
  onDataChanged: () => void;
  refreshKey: number;
}) {
  const [summary, setSummary] = useState<VerifySummary | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [verifyingIds, setVerifyingIds] = useState<number[]>([]);
  const [quickEmail, setQuickEmail] = useState('');
  const [quickLoading, setQuickLoading] = useState(false);
  const [quickResult, setQuickResult] = useState<QuickCheckResult | null>(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [sumRes, leadsRes] = await Promise.all([
        api.get<VerifySummary>('/api/verification/summary'),
        api.get<{ items: Lead[] }>('/api/leads?limit=200&sortBy=updated_at&sortDir=desc'),
      ]);
      setSummary(sumRes);
      setLeads(leadsRes.items);
      setSelectedIds([]);
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to load verification data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshKey]);

  const verifyLeads = async (ids: number[]) => {
    if (ids.length === 0) return;
    setVerifyingIds(ids);
    try {
      const res = await api.post<{ verifiedCount: number }>('/api/verification/verify', {
        leadIds: ids,
      });
      onToast(
        'info',
        `Checked ${res.verifiedCount} email address${res.verifiedCount === 1 ? '' : 'es'}. Note: reserved .example sample domains report Unknown.`
      );
      await load();
      onDataChanged();
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Verification failed.');
    } finally {
      setVerifyingIds([]);
    }
  };

  const handleQuickCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickEmail.trim()) return;
    setQuickLoading(true);
    setQuickResult(null);
    try {
      const res = await api.post<QuickCheckResult>('/api/verification/check-address', {
        email: quickEmail.trim(),
      });
      setQuickResult(res);
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Quick check failed.');
    } finally {
      setQuickLoading(false);
    }
  };

  if (loading) return <LoadingState message="Loading email verification module..." />;
  if (error || !summary) return <ErrorState message={error} onRetry={load} />;

  const filtered = statusFilter
    ? leads.filter((l) => l.email_verification_status === statusFilter)
    : leads;
  const pendingIds = leads
    .filter((l) => l.email_verification_status === 'Pending')
    .map((l) => l.id);

  const statCards: Array<{
    status: EmailVerificationStatus;
    hint: string;
    icon: typeof CheckCircle2;
    color: string;
    bg: string;
  }> = [
    {
      status: 'Verified',
      hint: 'Syntax + DNS MX (no SMTP probe)',
      icon: CheckCircle2,
      color: 'text-emerald-600',
      bg: 'bg-emerald-50',
    },
    {
      status: 'Pending',
      hint: 'Not checked yet',
      icon: Clock,
      color: 'text-amber-600',
      bg: 'bg-amber-50',
    },
    {
      status: 'Invalid',
      hint: 'Bad syntax, disposable, or no MX',
      icon: XCircle,
      color: 'text-rose-600',
      bg: 'bg-rose-50',
    },
    {
      status: 'Unknown',
      hint: 'Sample domain or DNS unavailable',
      icon: HelpCircle,
      color: 'text-slate-600',
      bg: 'bg-slate-100',
    },
  ];

  return (
    <div className="space-y-5">
      {/* Method Info */}
      <div className="space-y-2 rounded-xl border border-blue-200/80 bg-blue-50/60 px-4 py-3 text-xs text-blue-950">
        <div className="flex items-start gap-2.5">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
          <p className="leading-relaxed">{summary.method}</p>
        </div>
        <div className="grid grid-cols-1 gap-2 border-t border-blue-200/60 pt-2 text-[11px] sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <strong className="text-emerald-800">Domain MX Verified:</strong> Valid syntax &amp; live DNS MX records (does not prove mailbox exists).
          </div>
          <div>
            <strong className="text-rose-800">Invalid Domain:</strong> Malformed address, disposable provider, or no MX/A record.
          </div>
          <div>
            <strong className="text-slate-700">Unknown Result:</strong> DNS lookup timed out, unreachable, or reserved <code className="font-mono">.example</code> demo domain.
          </div>
          <div>
            <strong className="text-amber-800">Not Configured / Blank:</strong> SMTP mailbox probing is disabled; leads without an email stay Unknown.
          </div>
        </div>
      </div>

      {/* Status Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {statCards.map(({ status, hint, icon: Icon, color, bg }) => {
          const active = statusFilter === status;
          return (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(active ? '' : status)}
              className={`flex items-center justify-between gap-2 rounded-xl border bg-white p-4 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition sm:p-5 ${
                active ? 'border-indigo-500 ring-2 ring-indigo-500/15' : 'border-slate-200/80 hover:border-slate-300'
              }`}
            >
              <div>
                <div className="text-xs font-medium text-slate-500">
                  {status === 'Verified' ? 'Domain MX Verified (Real)' : status}
                </div>
                <div className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
                  {status === 'Verified' && summary.realCounts
                    ? summary.realCounts.Verified || 0
                    : summary.counts[status] || 0}
                </div>
                <div className="mt-1 text-[11px] text-slate-400">
                  {status === 'Verified' && summary.sampleCounts?.Verified
                    ? `${summary.sampleCounts.Verified} sample demo (unverified) · no SMTP`
                    : hint}
                </div>
              </div>
              <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${bg} ${color}`}>
                <Icon className="h-5 w-5" />
              </div>
            </button>
          );
        })}
      </div>

      {/* Quick Address Checker */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <h2 className="text-sm font-semibold text-slate-900">Quick Single Email Check</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Test any email address without adding it to your database.
        </p>
        <form onSubmit={handleQuickCheck} className="mt-3 flex flex-wrap gap-2.5">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={quickEmail}
              onChange={(e) => setQuickEmail(e.target.value)}
              placeholder="e.g. sourcing@example.org or invalid@"
              className="w-full rounded-lg border border-slate-200 py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={quickLoading || !quickEmail.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
          >
            <ShieldCheck className="h-4 w-4" />
            {quickLoading ? 'Checking...' : 'Check Email'}
          </button>
        </form>
        {quickResult && (
          <div className="mt-3 flex flex-wrap items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
            <Badge variant={verificationVariant(quickResult.status)} dot>
              {quickResult.status}
            </Badge>
            <span className="font-mono text-slate-800">{quickResult.email}</span>
            <span className="text-slate-600">— {quickResult.reason}</span>
          </div>
        )}
      </div>

      {/* Bulk Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-medium text-slate-700">
            Selected: <strong className="tabular-nums">{selectedIds.length}</strong>
          </span>
          {pendingIds.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedIds(pendingIds)}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
            >
              Select Pending ({pendingIds.length})
            </button>
          )}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
          >
            <option value="">All Statuses</option>
            {EMAIL_VERIFICATION_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          disabled={selectedIds.length === 0 || verifyingIds.length > 0}
          onClick={() => verifyLeads(selectedIds)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${verifyingIds.length > 0 ? 'animate-spin' : ''}`} />
          Verify Selected ({selectedIds.length})
        </button>
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck className="h-6 w-6" />}
          title="No emails in this status"
          description="Choose a different filter above to view your leads."
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                  <th className="w-10 px-4 py-3">
                    <input
                      type="checkbox"
                      checked={filtered.length > 0 && filtered.every((l) => selectedIds.includes(l.id))}
                      onChange={(e) =>
                        setSelectedIds(e.target.checked ? filtered.map((l) => l.id) : [])
                      }
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                    />
                  </th>
                  <th className="px-3 py-3">Buyer / Company</th>
                  <th className="px-3 py-3">Email Address</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Diagnostic Details</th>
                  <th className="px-3 py-3">Last Checked</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((lead) => {
                  const busy = verifyingIds.includes(lead.id);
                  const hasEmail = Boolean(lead.email && lead.email.trim());
                  return (
                    <tr key={lead.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          disabled={!hasEmail}
                          checked={hasEmail && selectedIds.includes(lead.id)}
                          onChange={(e) =>
                            setSelectedIds((prev) =>
                              e.target.checked
                                ? [...prev, lead.id]
                                : prev.filter((id) => id !== lead.id)
                            )
                          }
                          className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                        />
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                          {lead.company_name}
                          <RecordTypeBadge isSample={lead.is_sample} />
                        </div>
                        <div className="text-[11px] text-slate-500">{lead.buyer_name}</div>
                      </td>
                      <td className="px-3 py-3 font-mono text-[11px] text-slate-700">
                        {hasEmail ? lead.email : <span className="font-sans italic text-slate-400">No email on file</span>}
                      </td>
                      <td className="px-3 py-3">
                        <EmailStatusBadge
                          status={lead.email_verification_status}
                          isSample={lead.is_sample}
                        />
                      </td>
                      <td className="max-w-xs px-3 py-3 text-slate-600">
                        {lead.email_verification_reason || 'Not verified yet'}
                      </td>
                      <td className="px-3 py-3 text-slate-500">
                        {formatDateTime(lead.email_verified_at)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          disabled={!hasEmail || busy || verifyingIds.length > 0}
                          onClick={() => verifyLeads([lead.id])}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        >
                          <RefreshCw className={`h-3 w-3 ${busy ? 'animate-spin' : ''}`} />
                          {busy ? 'Checking' : 'Verify'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
