import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Globe2,
  Loader2,
  Search,
  Settings,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  ExternalProviderStatus,
  HsReferenceItem,
  NavPage,
  TradeDemandResponse,
  UsCensusResponse,
} from '../types';
import { api, ApiError, buildQuery } from '../lib/api';
import { formatDateTime } from '../lib/utils';
import { Badge, ProvenanceBadge } from '../components/ui/Badge';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States';

function formatUsdCompact(n: number): string {
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(0)}K`;
  return `$${n.toLocaleString()}`;
}

function formatUsdFull(n: number): string {
  return `$${Math.round(n).toLocaleString('en-US')}`;
}

const QUICK_HS = [
  { code: '830610', label: '830610 · Bells & gongs (base metal)' },
  { code: '8306', label: '8306 · Statuettes & ornaments' },
  { code: '9405', label: '9405 · Lamps & lighting fittings' },
  { code: '4420', label: '4420 · Wooden decorative articles' },
  { code: '6304', label: '6304 · Textile furnishing articles' },
];

export function TradeIntelligencePage({
  onToast,
  onNavigate,
}: {
  onToast: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
  onNavigate?: (page: NavPage) => void;
}) {
  const defaultYear = String(Math.max(2020, new Date().getUTCFullYear() - 2));
  const [hsInput, setHsInput] = useState('830610');
  const [year, setYear] = useState(defaultYear);
  const [flow, setFlow] = useState<'M' | 'X'>('M');
  const [partner, setPartner] = useState<'world' | 'india'>('world');
  const [includeIndia, setIncludeIndia] = useState(false);

  const [providers, setProviders] = useState<ExternalProviderStatus | null>(null);
  const [demand, setDemand] = useState<TradeDemandResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Official HS reference picker
  const [hsSearch, setHsSearch] = useState('');
  const [hsMatches, setHsMatches] = useState<HsReferenceItem[]>([]);
  const [hsSearching, setHsSearching] = useState(false);
  const [hsSearchErr, setHsSearchErr] = useState('');

  // Optional U.S. Census monthly breakdown
  const [usData, setUsData] = useState<UsCensusResponse | null>(null);
  const [usLoading, setUsLoading] = useState(false);
  const [usError, setUsError] = useState('');

  // Optional AI summary
  const [aiSummary, setAiSummary] = useState<{
    summary: string;
    keyTakeaways: string[];
    disclaimer: string;
  } | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  useEffect(() => {
    api
      .get<{ providers: ExternalProviderStatus }>('/api/discovery/providers')
      .then((res) => setProviders(res.providers))
      .catch(() => {});
  }, []);

  const fetchDemand = async (overrideHs?: string) => {
    const code = (overrideHs ?? hsInput).replace(/[^0-9]/g, '').trim();
    if (code.length < 2 || code.length > 6) {
      onToast('warning', 'Enter an HS code with 2 to 6 digits (e.g. 8306 or 830610).');
      return;
    }
    setLoading(true);
    setError('');
    setAiSummary(null);
    setUsData(null);
    setUsError('');
    try {
      const qs = buildQuery({
        hs: code,
        year,
        flow,
        partner,
        includeIndia: flow === 'M' && partner === 'world' && includeIndia ? '1' : undefined,
      });
      const res = await api.get<TradeDemandResponse>(`/api/trade/country-demand${qs}`);
      setDemand(res);
    } catch (err: unknown) {
      setDemand(null);
      setError((err as Error).message || 'Failed to load trade intelligence.');
    } finally {
      setLoading(false);
    }
  };

  const searchHsRef = async (e: React.FormEvent) => {
    e.preventDefault();
    if (hsSearch.trim().length < 2) return;
    setHsSearching(true);
    setHsSearchErr('');
    try {
      const qs = buildQuery({ q: hsSearch.trim(), limit: 10 });
      const res = await api.get<{ items: HsReferenceItem[] }>(`/api/trade/hs-search${qs}`);
      setHsMatches(res.items);
      if (res.items.length === 0) {
        setHsSearchErr('No matching codes in the official UN Comtrade HS table.');
      }
    } catch (err: unknown) {
      setHsMatches([]);
      setHsSearchErr((err as Error).message || 'Unable to query official HS reference table.');
    } finally {
      setHsSearching(false);
    }
  };

  const loadUsMonthly = async () => {
    const code = (demand?.hsCode || hsInput).replace(/[^0-9]/g, '').trim();
    if (code.length < 2 || code.length > 6) return;
    setUsLoading(true);
    setUsError('');
    try {
      const qs = buildQuery({ hs: code, year: demand?.year || year });
      const res = await api.get<UsCensusResponse>(`/api/trade/us-monthly${qs}`);
      setUsData(res);
    } catch (err: unknown) {
      setUsData(null);
      if (err instanceof ApiError && err.status === 412) {
        setUsError(err.message);
      } else {
        setUsError((err as Error).message || 'Failed to load U.S. Census monthly imports.');
      }
    } finally {
      setUsLoading(false);
    }
  };

  const runAiSummary = async () => {
    if (!demand || demand.countries.length === 0) return;
    setAiLoading(true);
    try {
      const res = await api.post<{
        summary: string;
        keyTakeaways: string[];
        disclaimer: string;
      }>('/api/trade/summarize', {
        hsCode: demand.hsCode,
        year: demand.year,
        totalReportedUsd: demand.totalReportedUsd,
        topCountries: demand.countries.slice(0, 15),
      });
      setAiSummary(res);
    } catch (err: unknown) {
      onToast('warning', (err as Error).message || 'Could not generate AI summary.');
    } finally {
      setAiLoading(false);
    }
  };

  const currentYear = new Date().getUTCFullYear();
  const years = Array.from({ length: 8 }, (_, i) => String(currentYear - i));
  const chartData = (demand?.countries || []).slice(0, 12).map((c) => ({
    country: c.countryName.length > 16 ? `${c.countryName.slice(0, 15)}…` : c.countryName,
    fullName: c.countryName,
    importValueUsd: c.importValueUsd,
    indiaExportUsd: c.indiaExportUsd ?? 0,
  }));

  const inputCls =
    'mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none';

  return (
    <div className="space-y-5">
      {/* Provider status banner */}
      {providers && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
            providers.un_comtrade.configured
              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
              : 'border-blue-200 bg-blue-50/70 text-blue-950'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <ProvenanceBadge provenance="verified_official" />
            <span>
              {providers.un_comtrade.configured
                ? 'UN Comtrade API v1 subscription key is configured (500 calls/day). Results are cached locally for 7 days.'
                : 'UN_COMTRADE_API_KEY is not set — queries will use the official UN Comtrade public preview endpoint (500-row cap) when online, with 7-day caching.'}
            </span>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
            >
              <Settings className="h-3.5 w-3.5" />
              API Settings
            </button>
          )}
        </div>
      )}

      {/* Query Panel */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          fetchDemand();
        }}
        className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
      >
        <div className="mb-3.5 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-medium text-slate-500">Common HS headings:</span>
          {QUICK_HS.map((item) => (
            <button
              key={item.code}
              type="button"
              onClick={() => {
                setHsInput(item.code);
                fetchDemand(item.code);
              }}
              className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-6">
          <div>
            <label className="text-xs font-medium text-slate-700">HS Code (2–6 digits) *</label>
            <input
              type="text"
              value={hsInput}
              onChange={(e) => setHsInput(e.target.value)}
              placeholder="e.g. 830610"
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Year</label>
            <select value={year} onChange={(e) => setYear(e.target.value)} className={inputCls}>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Trade Flow</label>
            <select
              value={flow}
              onChange={(e) => setFlow(e.target.value as 'M' | 'X')}
              className={inputCls}
            >
              <option value="M">Imports (Buyer Demand)</option>
              <option value="X">Exports (Supplying Countries)</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Partner Country</label>
            <select
              value={partner}
              onChange={(e) => setPartner(e.target.value as 'world' | 'india')}
              className={inputCls}
            >
              <option value="world">World (All Partners)</option>
              <option value="india">India Only (Partner 699)</option>
            </select>
          </div>
          <div className="flex items-end pb-1.5">
            {flow === 'M' && partner === 'world' && (
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={includeIndia}
                  onChange={(e) => setIncludeIndia(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                Compare India share (+1 call)
              </label>
            )}
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <TrendingUp className="h-4 w-4" />}
              Load Demand
            </button>
          </div>
        </div>
      </form>

      {/* Official HS Reference Lookup */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <form onSubmit={searchHsRef} className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={hsSearch}
              onChange={(e) => setHsSearch(e.target.value)}
              placeholder="Look up an official HS code from UN Comtrade (e.g. lamps, brass, bells, 9405)..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-9 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={hsSearching || hsSearch.trim().length < 2}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {hsSearching ? 'Searching...' : 'Search HS Table'}
          </button>
        </form>
        {hsSearchErr && <p className="mt-2 text-xs text-amber-700">{hsSearchErr}</p>}
        {hsMatches.length > 0 && (
          <div className="mt-2.5 max-h-48 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 text-xs">
            {hsMatches.map((m) => (
              <button
                key={m.code}
                type="button"
                onClick={() => {
                  setHsInput(m.code);
                  setHsMatches([]);
                  fetchDemand(m.code);
                }}
                className="flex w-full items-start gap-2.5 px-3 py-2 text-left hover:bg-indigo-50"
              >
                <span className="shrink-0 font-mono font-semibold text-indigo-700">{m.code}</span>
                <span className="text-slate-700">{m.description}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Main Results */}
      {loading ? (
        <LoadingState message="Querying official UN Comtrade statistics..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => fetchDemand()} />
      ) : !demand ? (
        <EmptyState
          icon={<Globe2 className="h-6 w-6" />}
          title="Explore global import demand"
          description="Select an HS code and year above to fetch official country-wise merchandise import statistics from UN Comtrade. ExportSphere never displays fabricated trade numbers."
        />
      ) : (
        <div className="space-y-5">
          {/* Header & Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white p-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-slate-900">
                  HS {demand.hsCode} · {demand.year} (
                  {demand.partner === 'india' ? 'Imports from India' : 'World Imports'})
                </h2>
                <ProvenanceBadge provenance="verified_official" />
                {demand.mode === 'preview' && <Badge variant="amber">Public Preview (500-row cap)</Badge>}
                {demand.cached && <Badge variant="slate">Cached</Badge>}
              </div>
              <p className="text-xs text-slate-500">
                Total reported (top 30+):{' '}
                <strong className="font-semibold text-slate-800">
                  {formatUsdFull(demand.totalReportedUsd)}
                </strong>{' '}
                · {demand.countries.length} countries · Fetched {formatDateTime(demand.fetchedAt)} ·{' '}
                <a
                  href={demand.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-0.5 text-indigo-600 hover:underline"
                >
                  {demand.sourceLabel}
                  <ExternalLink className="h-3 w-3" />
                </a>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={usLoading}
                onClick={loadUsMonthly}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {usLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <TrendingUp className="h-3.5 w-3.5" />}
                U.S. Monthly Trend
              </button>
              <button
                type="button"
                disabled={aiLoading || demand.countries.length === 0}
                onClick={runAiSummary}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {aiLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                Generate AI Summary
              </button>
            </div>
          </div>

          <p className="text-xs text-slate-500">{demand.notice}</p>

          {/* AI Summary */}
          {aiSummary && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 text-xs">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-indigo-600" />
                <span className="font-semibold text-indigo-950">AI Trade Summary</span>
                <ProvenanceBadge provenance="ai_recommendation" />
              </div>
              <p className="mt-2 leading-relaxed text-slate-800">{aiSummary.summary}</p>
              {aiSummary.keyTakeaways.length > 0 && (
                <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-700">
                  {aiSummary.keyTakeaways.map((t, idx) => (
                    <li key={idx}>{t}</li>
                  ))}
                </ul>
              )}
              <p className="mt-2.5 text-[11px] text-indigo-900/75">{aiSummary.disclaimer}</p>
            </div>
          )}

          {/* Chart */}
          {demand.countries.length === 0 ? (
            <EmptyState
              icon={<Globe2 className="h-6 w-6" />}
              title="No trade rows returned for this selection"
              description="Try an earlier year (official annual data can lag by 12–18 months) or a broader 4-digit HS heading."
            />
          ) : (
            <>
              <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                <h3 className="mb-3 text-sm font-semibold text-slate-900">
                  Top Importing Countries (USD)
                </h3>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 8, right: 16, left: 8, bottom: 28 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis
                        dataKey="country"
                        tick={{ fontSize: 11, fill: '#475569' }}
                        angle={-20}
                        textAnchor="end"
                        interval={0}
                      />
                      <YAxis
                        tickFormatter={formatUsdCompact}
                        tick={{ fontSize: 11, fill: '#475569' }}
                      />
                      <Tooltip
                        formatter={(val: unknown, name: unknown) => [
                          formatUsdFull(Number(val || 0)),
                          name === 'indiaExportUsd' ? 'From India' : 'Total Imports',
                        ]}
                        labelFormatter={(_label, payload) =>
                          (payload?.[0]?.payload as { fullName?: string })?.fullName || ''
                        }
                      />
                      <Bar dataKey="importValueUsd" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                      {includeIndia && partner === 'world' && (
                        <Bar dataKey="indiaExportUsd" fill="#10b981" radius={[4, 4, 0, 0]} />
                      )}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Optional U.S. Census Monthly Panel */}
              {usError && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <span>{usError}</span>
                </div>
              )}
              {usData && (
                <div className="rounded-xl border border-slate-200/80 bg-white p-5">
                  <div className="mb-3 flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">
                      U.S. Monthly Imports — HS {usData.hsCode} ({usData.year})
                    </h3>
                    <ProvenanceBadge provenance="verified_official" />
                    <Badge variant="slate">{usData.sourceLabel}</Badge>
                  </div>
                  {usData.rows.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      No monthly U.S. Census import rows reported for HS {usData.hsCode} in {usData.year}.
                    </p>
                  ) : (
                    <div className="h-60 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={usData.rows}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#475569' }} />
                          <YAxis tickFormatter={formatUsdCompact} tick={{ fontSize: 11, fill: '#475569' }} />
                          <Tooltip formatter={(val: unknown) => [formatUsdFull(Number(val || 0)), 'General Imports']} />
                          <Bar dataKey="generalImportUsd" fill="#2563eb" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              )}

              {/* Data Table */}
              <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                        <th className="px-4 py-3">#</th>
                        <th className="px-4 py-3">Importing Country</th>
                        <th className="px-4 py-3 text-right">Import Value (USD)</th>
                        <th className="px-4 py-3 text-right">Share of Reported</th>
                        <th className="px-4 py-3 text-right">From India (USD)</th>
                        <th className="px-4 py-3 text-right">India Share</th>
                        <th className="px-4 py-3 text-right">Net Weight (kg)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {demand.countries.map((c, idx) => (
                        <tr key={c.reporterCode} className="hover:bg-slate-50/80">
                          <td className="px-4 py-2.5 text-slate-400 tabular-nums">{idx + 1}</td>
                          <td className="px-4 py-2.5 font-medium text-slate-900">{c.countryName}</td>
                          <td className="px-4 py-2.5 text-right font-mono text-slate-800 tabular-nums">
                            {formatUsdFull(c.importValueUsd)}
                          </td>
                          <td className="px-4 py-2.5 text-right text-slate-600 tabular-nums">
                            {c.sharePct.toFixed(2)}%
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-slate-600 tabular-nums">
                            {c.indiaExportUsd !== null ? formatUsdFull(c.indiaExportUsd) : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-right text-slate-600 tabular-nums">
                            {c.indiaSharePct !== null ? `${c.indiaSharePct.toFixed(2)}%` : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-right text-slate-500 tabular-nums">
                            {c.netWeightKg !== null ? c.netWeightKg.toLocaleString('en-US') : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
