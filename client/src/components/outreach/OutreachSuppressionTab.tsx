import { useMemo, useState } from 'react';
import { Ban, Info, Search, Trash2 } from 'lucide-react';
import type { SuppressedEmail } from '../../types';
import { api } from '../../lib/api';
import { formatDateTime } from '../../lib/utils';
import { Badge } from '../ui/Badge';
import { EmptyState } from '../ui/States';

const QUICK_REASONS = [
  'Unsubscribed / Do not contact',
  'Hard bounce',
  'Requested removal',
  'Competitor / Irrelevant',
];

export function OutreachSuppressionTab({
  suppressed,
  onRefresh,
  onToast,
}: {
  suppressed: SuppressedEmail[];
  onRefresh: () => Promise<void>;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
}) {
  const [email, setEmail] = useState('');
  const [reason, setReason] = useState(QUICK_REASONS[0]);
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSaving(true);
    try {
      await api.post('/api/outreach/suppression', { email: email.trim(), reason: reason.trim() });
      setEmail('');
      onToast('success', 'Added email to suppression list.');
      await onRefresh();
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Failed to add suppression entry.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async (item: SuppressedEmail) => {
    if (!window.confirm(`Remove "${item.email}" from your suppression list?`)) return;
    try {
      await api.delete(`/api/outreach/suppression/${item.id}`);
      onToast('info', 'Removed email from suppression list.');
      await onRefresh();
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Failed to remove suppression entry.');
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return suppressed;
    return suppressed.filter(
      (s) => s.email.toLowerCase().includes(q) || s.reason.toLowerCase().includes(q)
    );
  }, [suppressed, query]);

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 text-xs text-slate-700">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
        <p className="leading-relaxed">
          Contacts listed here are automatically <strong>excluded from selectable buyers</strong> in
          the composer and skipped on the server if included in any request. Use this to honor
          unsubscribe requests, hard bounces, and do-not-contact preferences.
        </p>
      </div>

      <form
        onSubmit={handleAdd}
        className="space-y-3 rounded-xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
      >
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[220px] flex-1">
            <label className="text-xs font-semibold text-slate-700">Email Address to Exclude *</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="optout@company.com"
              className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div className="min-w-[220px] flex-1">
            <label className="text-xs font-semibold text-slate-700">Exclusion Reason *</label>
            <input
              type="text"
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-rose-600 px-4 text-xs font-semibold text-white shadow-sm hover:bg-rose-700 disabled:opacity-60"
          >
            <Ban className="h-3.5 w-3.5" />
            {saving ? 'Adding...' : 'Add to Suppression List'}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-slate-500">Quick reasons:</span>
          {QUICK_REASONS.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setReason(r)}
              className={`rounded-full border px-2.5 py-0.5 text-[11px] transition ${
                reason === r
                  ? 'border-rose-300 bg-rose-50 font-medium text-rose-700'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </form>

      {suppressed.length > 0 && (
        <div className="relative max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter suppressed emails or reasons..."
            className="h-9 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-8 text-xs focus:border-indigo-500 focus:outline-none"
          />
        </div>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Ban className="h-6 w-6" />}
          title={suppressed.length === 0 ? 'Suppression list is empty' : 'No matching entries'}
          description={
            suppressed.length === 0
              ? 'No email addresses are currently suppressed. Add unsubscribed or bounced contacts above.'
              : 'Try clearing your search filter.'
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <table className="w-full min-w-[600px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-2.5">Email Address</th>
                <th className="px-4 py-2.5">Why Excluded</th>
                <th className="px-4 py-2.5">Added</th>
                <th className="px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-mono text-slate-800">{s.email}</td>
                  <td className="px-4 py-3">
                    <Badge variant="red">{s.reason || 'Do not contact'}</Badge>
                  </td>
                  <td className="px-4 py-3 text-slate-400">{formatDateTime(s.created_at)}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleRemove(s)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Trash2 className="h-3 w-3" /> Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
