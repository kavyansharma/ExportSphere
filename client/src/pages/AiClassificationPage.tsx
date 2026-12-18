import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Settings, Sparkles, Wand2 } from 'lucide-react';
import {
  AI_CLASSIFICATIONS,
  type AiClassification,
  type Lead,
  type NavPage,
} from '../types';
import { api, ApiError } from '../lib/api';
import { Badge, RecordTypeBadge, classificationVariant } from '../components/ui/Badge';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States';

interface Summary {
  geminiConfigured: boolean;
  model: string;
  allowedCategories: string[];
  distribution: Array<{ classification: string; count: number }>;
}

export function AiClassificationPage({
  onNavigate,
  onToast,
  onDataChanged,
  refreshKey,
}: {
  onNavigate: (page: NavPage) => void;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
  onDataChanged: () => void;
  refreshKey: number;
}) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [filterCls, setFilterCls] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [runningMode, setRunningMode] = useState<'gemini' | 'local-preview' | null>(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [sumRes, leadsRes] = await Promise.all([
        api.get<Summary>('/api/classification/summary'),
        api.get<{ items: Lead[] }>('/api/leads?limit=200&sortBy=updated_at&sortDir=desc'),
      ]);
      setSummary(sumRes);
      setLeads(leadsRes.items);
      setSelectedIds([]);
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to load AI classification module.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshKey]);

  const runClassification = async (mode: 'gemini' | 'local-preview', ids: number[]) => {
    if (ids.length === 0) {
      onToast('warning', 'Select at least one lead first.');
      return;
    }
    setRunningMode(mode);
    try {
      const res = await api.post<{ processed: number; failed: number }>('/api/classification/run', {
        leadIds: ids,
        mode,
      });
      if (res.processed > 0) {
        onToast(
          mode === 'gemini' ? 'success' : 'info',
          mode === 'gemini'
            ? `Classified ${res.processed} lead${res.processed === 1 ? '' : 's'} using Gemini AI.`
            : `Applied transparent Local Rule Preview to ${res.processed} lead${
                res.processed === 1 ? '' : 's'
              } (not Gemini AI).`
        );
      }
      if (res.failed > 0) {
        onToast('warning', `${res.failed} lead${res.failed === 1 ? '' : 's'} failed to classify.`);
      }
      await load();
      onDataChanged();
    } catch (err: unknown) {
      if (err instanceof ApiError && err.code === 'GEMINI_NOT_CONFIGURED') {
        onToast('warning', err.message);
      } else {
        onToast('error', (err as Error).message || 'Classification failed.');
      }
    } finally {
      setRunningMode(null);
    }
  };

  const handleManualOverride = async (leadId: number, value: AiClassification) => {
    try {
      await api.put(`/api/leads/${leadId}`, { ai_classification: value });
      setLeads((prev) =>
        prev.map((l) =>
          l.id === leadId ? { ...l, ai_classification: value, ai_provider: 'manual' } : l
        )
      );
      onToast('success', `Updated classification to ${value}.`);
      onDataChanged();
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Update failed.');
    }
  };

  if (loading) return <LoadingState message="Loading AI classification workspace..." />;
  if (error || !summary) return <ErrorState message={error} onRetry={load} />;

  const filtered = filterCls ? leads.filter((l) => l.ai_classification === filterCls) : leads;
  const unclassifiedIds = leads
    .filter((l) => l.ai_classification === 'Unclassified')
    .map((l) => l.id);

  return (
    <div className="space-y-5">
      {/* Gemini Status Banner */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 ${
          summary.geminiConfigured
            ? 'border-emerald-200 bg-emerald-50/70'
            : 'border-amber-200 bg-amber-50/70'
        }`}
      >
        <div className="flex items-start gap-3">
          {summary.geminiConfigured ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
          ) : (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          )}
          <div className="text-sm">
            <div className="font-semibold text-slate-900">
              {summary.geminiConfigured
                ? `Gemini AI Connected (model: ${summary.model})`
                : 'Gemini AI Not Connected'}
            </div>
            <p className="mt-0.5 text-xs text-slate-600">
              {summary.geminiConfigured
                ? 'API key is loaded securely from the server environment. No credentials are exposed to the browser.'
                : 'Set GEMINI_API_KEY in your server .env file and restart the backend to enable live Gemini AI classification. Meanwhile, you can use manual overrides or the clearly labeled Local Rule Preview.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('settings')}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50"
        >
          <Settings className="h-3.5 w-3.5" />
          Gemini Settings
        </button>
      </div>

      {/* Category Distribution */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {AI_CLASSIFICATIONS.map((cat) => {
          const count = summary.distribution.find((d) => d.classification === cat)?.count || 0;
          const active = filterCls === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setFilterCls(active ? '' : cat)}
              className={`rounded-xl border p-3.5 text-left transition ${
                active
                  ? 'border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-500/15'
                  : 'border-slate-200/80 bg-white hover:border-slate-300'
              }`}
            >
              <div className="truncate text-[11px] font-medium text-slate-500">{cat}</div>
              <div className="mt-1.5 text-xl font-bold text-slate-900 tabular-nums">{count}</div>
            </button>
          );
        })}
      </div>

      {/* Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-medium text-slate-700">
            Selected: <strong className="tabular-nums">{selectedIds.length}</strong>
          </span>
          {unclassifiedIds.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedIds(unclassifiedIds)}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
            >
              Select Unclassified ({unclassifiedIds.length})
            </button>
          )}
          {filterCls && (
            <button
              type="button"
              onClick={() => setFilterCls('')}
              className="text-indigo-600 hover:underline"
            >
              Clear category filter ({filterCls})
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={runningMode !== null || selectedIds.length === 0}
            onClick={() => runClassification('local-preview', selectedIds)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Wand2 className="h-3.5 w-3.5 text-slate-500" />
            {runningMode === 'local-preview'
              ? 'Running Preview...'
              : 'Local Rule Preview (Non-AI)'}
          </button>
          <button
            type="button"
            disabled={runningMode !== null || selectedIds.length === 0}
            onClick={() => runClassification('gemini', selectedIds)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {runningMode === 'gemini' ? 'Classifying...' : 'Classify with Gemini AI'}
          </button>
        </div>
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<Sparkles className="h-6 w-6" />}
          title="No leads in this category"
          description="Select a different category card above or add new buyer leads."
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] border-collapse text-left text-xs">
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
                  <th className="px-3 py-3">Company &amp; Buyer</th>
                  <th className="px-3 py-3">Product</th>
                  <th className="px-3 py-3">Current Category</th>
                  <th className="px-3 py-3">Provider / Confidence</th>
                  <th className="px-3 py-3">Reasoning</th>
                  <th className="px-4 py-3 text-right">Manual Override</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((lead) => (
                  <tr key={lead.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(lead.id)}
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
                      <div className="text-[11px] text-slate-500">
                        {lead.buyer_name} · {lead.designation || '—'}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-slate-700">{lead.product_interest}</td>
                    <td className="px-3 py-3">
                      <Badge variant={classificationVariant(lead.ai_classification)}>
                        {lead.ai_classification}
                      </Badge>
                    </td>
                    <td className="px-3 py-3 text-slate-600">
                      <div>
                        {lead.ai_provider === 'gemini' ? (
                          <Badge variant="indigo">Gemini AI</Badge>
                        ) : lead.ai_provider === 'local-rule-preview' ? (
                          <Badge variant="amber">Rule Preview (Non-AI)</Badge>
                        ) : lead.ai_provider === 'manual' ? (
                          <Badge variant="slate">Manual</Badge>
                        ) : lead.ai_provider === 'sample-seed' ? (
                          <Badge variant="amber">Sample Seed</Badge>
                        ) : (
                          <span className="text-slate-400">Not run</span>
                        )}
                      </div>
                      {lead.ai_confidence !== null ? (
                        <div className="mt-1 text-[11px] text-slate-400 tabular-nums">
                          {Math.round(lead.ai_confidence * 100)}% confidence
                        </div>
                      ) : lead.ai_provider === 'local-rule-preview' ? (
                        <div className="mt-1 text-[11px] text-slate-400">
                          No AI confidence
                        </div>
                      ) : null}
                    </td>
                    <td className="max-w-xs px-3 py-3 text-slate-600">
                      <p className="line-clamp-2">{lead.ai_reasoning || '—'}</p>
                      {lead.ai_next_action && (
                        <p className="mt-1 text-[11px] font-medium text-indigo-700">
                          Next: <span className="font-normal text-slate-600">{lead.ai_next_action}</span>
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <select
                        value={lead.ai_classification}
                        onChange={(e) =>
                          handleManualOverride(lead.id, e.target.value as AiClassification)
                        }
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
                      >
                        {AI_CLASSIFICATIONS.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
