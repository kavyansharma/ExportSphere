import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Briefcase,
  Building2,
  Calendar,
  Check,
  Clock,
  Compass,
  Download,
  ExternalLink,
  Globe2,
  History,
  LayoutGrid,
  Loader2,
  Mail,
  MapPin,
  Phone,
  RotateCcw,
  Search,
  Settings,
  Sparkles,
  Table2,
  Tag,
  UserPlus,
  X,
} from 'lucide-react';
import {
  PRODUCT_CATEGORIES,
  type DiscoveryResult,
  type DiscoverySearch,
  type ExporterProduct,
  type ExternalProviderStatus,
  type NavPage,
} from '../types';
import { api, ApiError } from '../lib/api';
import { formatDateTime, formatLocation, safeHttpUrl } from '../lib/utils';
import { Badge, ProvenanceBadge } from '../components/ui/Badge';
import { EmptyState } from '../components/ui/States';
import { DiscoveryHistoryTab } from '../components/discovery/DiscoveryHistoryTab';
import { SampleCatalogTab } from '../components/discovery/SampleCatalogTab';

type DiscoveryTab = 'live' | 'history' | 'sample';
type ResultsViewMode = 'cards' | 'table';

const DEFAULT_LIVE_FORM = {
  query_product: '',
  product_category: '',
  buyer_type: '',
  company_name: '',
  hs_code: '',
  country: 'United States',
  state: '',
  city: '',
  industry: '',
};

function formatWebsiteHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/.*$/, '');
  }
}

function getScoreBadgeClass(score: number): string {
  if (score >= 70) return 'border-emerald-200 bg-emerald-50 text-emerald-800';
  if (score >= 45) return 'border-amber-200 bg-amber-50 text-amber-800';
  return 'border-slate-200 bg-slate-50 text-slate-600';
}

export function BuyerDiscoveryPage({
  onToast,
  onLeadsImported,
  onNavigate,
  preselectedProduct,
  onClearPreselectedProduct,
}: {
  onToast: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
  onLeadsImported: () => void;
  onNavigate?: (page: NavPage) => void;
  preselectedProduct?: { id: number; name: string; category: string; hs_code?: string } | null;
  onClearPreselectedProduct?: () => void;
}) {
  const [tab, setTab] = useState<DiscoveryTab>('live');
  const [providers, setProviders] = useState<ExternalProviderStatus | null>(null);
  const [products, setProducts] = useState<ExporterProduct[]>([]);

  // Live Discovery state
  const [liveForm, setLiveForm] = useState(DEFAULT_LIVE_FORM);
  const [viewMode, setViewMode] = useState<ResultsViewMode>('cards');
  const [liveSearching, setLiveSearching] = useState(false);
  const [liveError, setLiveError] = useState('');
  const [liveNotice, setLiveNotice] = useState('');
  const [expiryNotice, setExpiryNotice] = useState('');
  const [activeSearch, setActiveSearch] = useState<DiscoverySearch | null>(null);
  const [liveResults, setLiveResults] = useState<DiscoveryResult[]>([]);
  const [selectedLiveIds, setSelectedLiveIds] = useState<number[]>([]);
  const [savingLive, setSavingLive] = useState(false);
  const [enrichingId, setEnrichingId] = useState<number | null>(null);

  // AI Match panel state
  const [matchProductId, setMatchProductId] = useState<string>('');
  const [matching, setMatching] = useState<'gemini' | 'rule-preview' | null>(null);
  const [matchDisclaimer, setMatchDisclaimer] = useState('');

  // History state
  const [history, setHistory] = useState<DiscoverySearch[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const res = await api.get<{ items: DiscoverySearch[] }>('/api/discovery/history');
      setHistory(res.items);
    } catch {
      // non-fatal
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    api
      .get<{ providers: ExternalProviderStatus }>('/api/discovery/providers')
      .then((res) => setProviders(res.providers))
      .catch(() => {});
    api
      .get<{ items: ExporterProduct[] }>('/api/exporter/products')
      .then((res) => {
        setProducts(res.items);
        if (res.items.length > 0) setMatchProductId(String(res.items[0].id));
      })
      .catch(() => {});
    loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    if (!preselectedProduct) return;
    setTab('live');
    setMatchProductId(String(preselectedProduct.id));
    setLiveForm((prev) => ({
      ...prev,
      query_product: preselectedProduct.name,
      product_category: preselectedProduct.category || prev.product_category,
      hs_code: preselectedProduct.hs_code || '',
    }));
    onClearPreselectedProduct?.();
  }, [preselectedProduct, onClearPreselectedProduct]);

  const runLiveSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const combinedProduct = [liveForm.query_product, liveForm.product_category, liveForm.company_name]
      .map((s) => s.trim())
      .filter(Boolean)
      .join(' ');
    const combinedIndustry = [liveForm.industry, liveForm.buyer_type]
      .map((s) => s.trim())
      .filter(Boolean)
      .join(' ');
    if (!combinedProduct && !combinedIndustry && !liveForm.country.trim() && !liveForm.city.trim()) {
      onToast('warning', 'Enter at least a product, category, company name, industry, or target location.');
      return;
    }
    setLiveSearching(true);
    setLiveError('');
    setExpiryNotice('');
    setMatchDisclaimer('');
    try {
      const res = await api.post<{
        search: DiscoverySearch;
        results: DiscoveryResult[];
        notice: string;
      }>('/api/discovery/live-search', {
        query_product: combinedProduct || liveForm.query_product,
        hs_code: liveForm.hs_code,
        country: liveForm.country,
        state: liveForm.state,
        city: liveForm.city,
        industry: combinedIndustry || liveForm.industry,
      });
      setActiveSearch(res.search);
      setLiveResults(res.results);
      setLiveNotice(res.notice);
      setSelectedLiveIds([]);
      loadHistory();
      onToast('success', `Found ${res.results.length} live business record${res.results.length === 1 ? '' : 's'}.`);
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 412) {
        setLiveError(err.message);
      } else {
        setLiveError((err as Error).message || 'Live discovery search failed.');
      }
      loadHistory();
    } finally {
      setLiveSearching(false);
    }
  };

  const openHistorySearch = async (id: number) => {
    setLiveSearching(true);
    setLiveError('');
    setExpiryNotice('');
    setMatchDisclaimer('');
    setTab('live');
    try {
      const res = await api.get<{
        search: DiscoverySearch;
        results: DiscoveryResult[];
        expired?: boolean;
        expiryNotice?: string;
      }>(`/api/discovery/history/${id}`);
      setActiveSearch(res.search);
      setLiveResults(res.results);
      setSelectedLiveIds([]);
      setLiveForm({
        query_product: res.search.query_product || '',
        product_category: '',
        buyer_type: '',
        company_name: '',
        hs_code: res.search.hs_code || '',
        country: res.search.country || '',
        state: res.search.state || '',
        city: res.search.city || '',
        industry: res.search.industry || '',
      });
      if (res.expired && res.expiryNotice) {
        setExpiryNotice(res.expiryNotice);
        setLiveNotice('');
        loadHistory();
      } else {
        setLiveNotice(`Loaded cached discovery search from ${formatDateTime(res.search.created_at)} (24-hour TTL).`);
      }
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Failed to load search history.');
    } finally {
      setLiveSearching(false);
    }
  };

  const deleteHistorySearch = async (id: number) => {
    try {
      await api.delete(`/api/discovery/history/${id}`);
      if (activeSearch?.id === id) {
        setActiveSearch(null);
        setLiveResults([]);
      }
      onToast('info', 'Discovery search deleted from history.');
      loadHistory();
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Failed to delete search.');
    }
  };

  const saveLiveToLeads = async (resultIds: number[]) => {
    if (resultIds.length === 0) return;
    setSavingLive(true);
    try {
      const res = await api.post<{ saved: number; skipped: number }>(
        '/api/discovery/results/save-leads',
        { resultIds }
      );
      if (res.saved > 0) {
        onToast(
          'success',
          `Saved ${res.saved} Place ID reference${res.saved === 1 ? '' : 's'} to Lead Management${
            res.skipped ? ` (${res.skipped} already saved)` : ''
          }. Restricted Google Places fields are not stored permanently.`
        );
        onLeadsImported();
      } else {
        onToast('info', 'Selected companies are already in your Lead Management database.');
      }
      if (activeSearch) {
        const refreshed = await api.get<{ results: DiscoveryResult[] }>(
          `/api/discovery/history/${activeSearch.id}`
        );
        setLiveResults(refreshed.results);
      }
      setSelectedLiveIds([]);
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Failed to save leads.');
    } finally {
      setSavingLive(false);
    }
  };

  const enrichResultEmail = async (resultId: number) => {
    setEnrichingId(resultId);
    try {
      const res = await api.post<{
        enriched: boolean;
        hunter: { message: string };
        verification?: { status: string };
        result: DiscoveryResult;
      }>(`/api/discovery/results/${resultId}/enrich-email`);
      setLiveResults((prev) => prev.map((r) => (r.id === resultId ? res.result : r)));
      if (res.enriched) {
        onToast(
          'success',
          `${res.hunter.message} Email check: ${res.verification?.status || 'Unknown'}.`
        );
        onLeadsImported();
      } else {
        onToast('info', res.hunter.message);
      }
    } catch (err: unknown) {
      onToast('warning', (err as Error).message || 'Email enrichment failed.');
    } finally {
      setEnrichingId(null);
    }
  };

  const runMatch = async (mode: 'gemini' | 'rule-preview') => {
    if (!matchProductId) {
      onToast('warning', 'Select one of your catalogue products first.');
      return;
    }
    if (liveResults.length === 0) return;
    setMatching(mode);
    setMatchDisclaimer('');
    try {
      const res = await api.post<{
        matchedCount: number;
        results: DiscoveryResult[];
        disclaimer: string;
      }>('/api/discovery/match', {
        productId: Number(matchProductId),
        resultIds: liveResults.slice(0, 25).map((r) => r.id),
        mode,
      });
      setLiveResults(res.results);
      setMatchDisclaimer(res.disclaimer);
      onToast(
        'success',
        `Scored ${res.matchedCount} candidate${res.matchedCount === 1 ? '' : 's'} using ${
          mode === 'gemini' ? 'Gemini AI' : 'Rule Preview (Non-AI)'
        }.`
      );
    } catch (err: unknown) {
      onToast('warning', (err as Error).message || 'Matching failed.');
    } finally {
      setMatching(null);
    }
  };

  const saveableLive = liveResults.filter((r) => !r.saved_lead_id);
  const placesConfigured = providers ? providers.google_places.configured : null;
  const hasCustomFilters = Object.entries(liveForm).some(
    ([k, v]) => v !== DEFAULT_LIVE_FORM[k as keyof typeof DEFAULT_LIVE_FORM]
  );
  const clearLiveFilters = () => {
    setLiveForm({ ...DEFAULT_LIVE_FORM, country: '' });
    setLiveError('');
    setExpiryNotice('');
  };

  const labelCls = 'mb-1.5 block text-xs font-semibold text-slate-700';
  const inputCls =
    'h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none';

  const directoryKeyword = encodeURIComponent(
    [
      liveForm.query_product || liveForm.product_category || 'home decor',
      liveForm.buyer_type || 'importer',
      liveForm.city,
      liveForm.country,
    ]
      .filter(Boolean)
      .join(' ')
  );
  const directoryProduct = encodeURIComponent(
    liveForm.query_product || liveForm.product_category || 'home decor'
  );
  const externalDirectories = [
    {
      label: 'Google Search',
      desc: 'Broad web queries for buyers & catalogs',
      icon: Search,
      href: `https://www.google.com/search?q=${directoryKeyword}`,
    },
    {
      label: 'Google Maps',
      desc: 'Local wholesalers, galleries & showrooms',
      icon: MapPin,
      href: `https://www.google.com/maps/search/${directoryKeyword}`,
    },
    {
      label: 'ImportYeti',
      desc: 'Public U.S. customs & importer records',
      icon: Globe2,
      href: `https://www.importyeti.com/search?q=${directoryProduct}`,
    },
    {
      label: 'Thomasnet',
      desc: 'North American B2B suppliers & buyers',
      icon: Building2,
      href: `https://www.thomasnet.com/nsearch.html?what=${directoryProduct}`,
    },
    {
      label: 'Kompass B2B',
      desc: 'Global company & industry directory',
      icon: Briefcase,
      href: 'https://www.kompass.com/selectcountry/',
    },
    {
      label: '10times Trade Shows',
      desc: 'Exhibitor lists & upcoming trade events',
      icon: Calendar,
      href: `https://10times.com/tradeshows?q=${directoryProduct}`,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Tabs & Compact Integration Status */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200">
        <div className="flex flex-wrap items-center gap-1">
          {[
            { id: 'live' as const, label: 'Live Discovery', icon: Compass },
            { id: 'history' as const, label: 'Search History', icon: History, count: history.length },
            { id: 'sample' as const, label: 'Sample Catalog (Demo)', icon: Building2 },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'border-indigo-600 text-indigo-600'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="h-4 w-4" />
                {t.label}
                {t.count !== undefined && t.count > 0 && (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600 tabular-nums">
                    {t.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {providers && (
          <button
            type="button"
            onClick={() => onNavigate?.('settings')}
            title="View and configure API keys in Settings"
            className="mb-1.5 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200/80 bg-white px-2.5 py-1 text-[11px] text-slate-600 transition hover:border-indigo-300 hover:text-slate-900"
          >
            <span className="inline-flex items-center gap-1 font-medium">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  providers.google_places.configured ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              Places: {providers.google_places.configured ? 'Connected' : 'Paused'}
            </span>
            <span className="text-slate-300">|</span>
            <span className="inline-flex items-center gap-1">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  providers.hunter.configured ? 'bg-emerald-500' : 'bg-slate-300'
                }`}
              />
              Hunter: {providers.hunter.configured ? 'Ready' : 'Not set'}
            </span>
            <span className="hidden text-slate-300 sm:inline">|</span>
            <span className="hidden items-center gap-1 sm:inline-flex">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  providers.gemini.configured ? 'bg-emerald-500' : 'bg-slate-300'
                }`}
              />
              Gemini: {providers.gemini.configured ? 'Ready' : 'Not set'}
            </span>
          </button>
        )}
      </div>

      {/* LIVE DISCOVERY TAB */}
      {tab === 'live' && (
        <div className="space-y-4">
          {/* Compact API Warning Banner */}
          {placesConfigured === false && (
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-lg border border-amber-200/90 bg-amber-50/85 px-3.5 py-2 text-xs text-amber-950">
              <div className="flex min-w-0 items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                <p className="leading-snug">
                  <strong className="font-semibold">Google Places API (New) not configured</strong> —
                  live search is paused. Add{' '}
                  <code className="rounded bg-amber-100/90 px-1 py-0.5 font-mono text-[11px]">
                    GOOGLE_PLACES_API_KEY
                  </code>{' '}
                  in <code className="font-mono text-[11px]">.env</code> and restart. No buyer data is
                  fabricated.
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setTab('sample')}
                  className="rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-medium text-amber-900 transition hover:bg-amber-100/60"
                >
                  Sample Catalog
                </button>
                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => onNavigate('settings')}
                    className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-indigo-700"
                  >
                    <Settings className="h-3 w-3" />
                    Configure API
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Balanced 12-Column Live Search Form */}
          <form
            onSubmit={runLiveSearch}
            className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
          >
            <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-2 lg:grid-cols-12">
              {/* Row 1: What & Who */}
              <div className="sm:col-span-2 lg:col-span-4">
                <label className={labelCls}>Product / Keyword</label>
                <input
                  type="text"
                  value={liveForm.query_product}
                  onChange={(e) => setLiveForm({ ...liveForm, query_product: e.target.value })}
                  placeholder="e.g. singing bowls, handmade home decor"
                  className={inputCls}
                />
              </div>
              <div className="lg:col-span-3">
                <label className={labelCls}>Product Category</label>
                <input
                  type="text"
                  list="discovery-product-categories"
                  value={liveForm.product_category}
                  onChange={(e) => setLiveForm({ ...liveForm, product_category: e.target.value })}
                  placeholder="e.g. Handmade Home Decor"
                  className={inputCls}
                />
                <datalist id="discovery-product-categories">
                  {PRODUCT_CATEGORIES.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
              <div className="lg:col-span-2">
                <label className={labelCls}>Buyer Type</label>
                <select
                  value={liveForm.buyer_type}
                  onChange={(e) => setLiveForm({ ...liveForm, buyer_type: e.target.value })}
                  className={inputCls}
                >
                  <option value="">Any Buyer Type</option>
                  <option value="Importer">Importer</option>
                  <option value="Wholesaler">Wholesaler</option>
                  <option value="Distributor">Distributor</option>
                  <option value="Retailer">Retailer</option>
                  <option value="Manufacturer">Manufacturer</option>
                </select>
              </div>
              <div className="lg:col-span-3">
                <label className={labelCls}>Industry</label>
                <input
                  type="text"
                  value={liveForm.industry}
                  onChange={(e) => setLiveForm({ ...liveForm, industry: e.target.value })}
                  placeholder="e.g. interior design, gifts"
                  className={inputCls}
                />
              </div>

              {/* Row 2: Where & Specifics */}
              <div className="lg:col-span-3">
                <label className={labelCls}>Country</label>
                <input
                  type="text"
                  value={liveForm.country}
                  onChange={(e) => setLiveForm({ ...liveForm, country: e.target.value })}
                  placeholder="e.g. United States"
                  className={inputCls}
                />
              </div>
              <div className="lg:col-span-2">
                <label className={labelCls}>State / Province</label>
                <input
                  type="text"
                  value={liveForm.state}
                  onChange={(e) => setLiveForm({ ...liveForm, state: e.target.value })}
                  placeholder="e.g. Texas"
                  className={inputCls}
                />
              </div>
              <div className="lg:col-span-2">
                <label className={labelCls}>City</label>
                <input
                  type="text"
                  value={liveForm.city}
                  onChange={(e) => setLiveForm({ ...liveForm, city: e.target.value })}
                  placeholder="e.g. Houston"
                  className={inputCls}
                />
              </div>
              <div className="lg:col-span-3">
                <label className={labelCls}>Company Name</label>
                <input
                  type="text"
                  value={liveForm.company_name}
                  onChange={(e) => setLiveForm({ ...liveForm, company_name: e.target.value })}
                  placeholder="Optional specific company"
                  className={inputCls}
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-2">
                <label className={labelCls}>HS Code</label>
                <input
                  type="text"
                  value={liveForm.hs_code}
                  onChange={(e) => setLiveForm({ ...liveForm, hs_code: e.target.value })}
                  placeholder="e.g. 830610"
                  className={inputCls}
                />
              </div>
            </div>

            {/* Dedicated Action Footer */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3.5">
              <div className="flex flex-wrap items-center gap-2">
                {products.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const p = products.find((x) => String(x.id) === matchProductId) || products[0];
                      setLiveForm((prev) => ({
                        ...prev,
                        query_product: p.name,
                        product_category: p.category || prev.product_category,
                        hs_code: p.hs_code || '',
                      }));
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-white hover:text-indigo-700"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
                    Fill from Catalogue Product
                  </button>
                )}
                {(hasCustomFilters || liveForm.country !== '') && (
                  <button
                    type="button"
                    onClick={clearLiveFilters}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Clear
                  </button>
                )}
              </div>

              <div className="flex w-full flex-wrap items-center justify-end gap-3 sm:w-auto">
                {placesConfigured === false && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                    API key required to run live search
                  </span>
                )}
                <button
                  type="submit"
                  disabled={liveSearching || placesConfigured === false}
                  title={
                    placesConfigured === false
                      ? 'Configure GOOGLE_PLACES_API_KEY in server .env to enable live buyer discovery'
                      : 'Search real buyer companies via Google Places API (New)'
                  }
                  className={`inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg px-6 text-sm font-semibold text-white transition sm:w-auto ${
                    placesConfigured === false
                      ? 'cursor-not-allowed bg-indigo-500/55 shadow-none'
                      : 'bg-gradient-to-r from-indigo-600 to-violet-600 shadow-md shadow-indigo-600/25 hover:from-indigo-700 hover:to-violet-700 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2'
                  }`}
                >
                  {liveSearching ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Search className="h-4 w-4" />
                  )}
                  {liveSearching ? 'Searching...' : 'Search Live Buyers'}
                </button>
              </div>
            </div>
          </form>

          {/* Permitted External Research Directories (Clean Responsive Grid — Zero Scraping) */}
          <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Permitted External Research Directories
                  </h3>
                  <Badge variant="slate" className="text-[10px]">
                    Manual Lookup · No Scraping
                  </Badge>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  Opens your current filters in a new tab on public directories. Save qualified
                  companies inside Manual Research.
                </p>
              </div>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('research')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  Open Manual Research
                </button>
              )}
            </div>

            <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {externalDirectories.map((dir) => {
                const Icon = dir.icon;
                return (
                  <a
                    key={dir.label}
                    href={dir.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex items-center gap-3 rounded-lg border border-slate-200/90 bg-slate-50/60 px-3.5 py-2.5 transition hover:border-indigo-300 hover:bg-indigo-50/30 hover:shadow-2xs"
                  >
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-white text-indigo-600 transition group-hover:border-indigo-200 group-hover:bg-indigo-600 group-hover:text-white">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold text-slate-900 group-hover:text-indigo-700">
                        {dir.label}
                      </div>
                      <div className="truncate text-[11px] text-slate-500">{dir.desc}</div>
                    </div>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400 transition group-hover:text-indigo-600" />
                  </a>
                );
              })}
            </div>
          </div>

          {liveError && (
            <div
              role="alert"
              className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50/90 p-4 text-xs text-rose-900"
            >
              <div className="flex min-w-0 items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <div>
                  <div className="font-semibold text-rose-950">
                    Live search could not be completed
                  </div>
                  <p className="mt-0.5 leading-relaxed text-rose-800">{liveError}</p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => onNavigate('settings')}
                    className="rounded-md border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-medium text-rose-800 hover:bg-rose-100/60"
                  >
                    Check API Settings
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setLiveError('')}
                  aria-label="Dismiss error"
                  className="rounded p-1 text-rose-600 hover:bg-rose-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* AI Product-to-Buyer Matching Panel */}
          {liveResults.length > 0 && (
            <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="min-w-[220px] flex-1">
                  <label className="text-xs font-semibold text-indigo-950">
                    Match &amp; Score Against Your Product
                  </label>
                  {products.length === 0 ? (
                    <p className="mt-1 text-xs text-slate-600">
                      Create a product in{' '}
                      <button
                        type="button"
                        onClick={() => onNavigate?.('products')}
                        className="font-medium text-indigo-600 hover:underline"
                      >
                        Product Catalogue
                      </button>{' '}
                      to score buyer relevance.
                    </p>
                  ) : (
                    <select
                      value={matchProductId}
                      onChange={(e) => setMatchProductId(e.target.value)}
                      className="mt-1 w-full max-w-md rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.category}
                          {p.hs_code ? ` · HS ${p.hs_code}` : ''})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={matching !== null || !matchProductId}
                    onClick={() => runMatch('gemini')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {matching === 'gemini' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    Run AI Match (Gemini)
                  </button>
                  <button
                    type="button"
                    disabled={matching !== null || !matchProductId}
                    onClick={() => runMatch('rule-preview')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    {matching === 'rule-preview' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Rule Preview (Non-AI)
                  </button>
                </div>
              </div>
              {matchDisclaimer && (
                <p className="mt-2.5 text-[11px] text-indigo-900/80">{matchDisclaimer}</p>
              )}
            </div>
          )}

          {/* Live Results Toolbar & Grid / Table */}
          {liveSearching ? (
            <div className="space-y-4 rounded-xl border border-slate-200/80 bg-white p-5">
              <div className="flex items-center gap-2 text-sm font-medium text-slate-600">
                <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                Searching live buyer directory...
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="animate-pulse space-y-3 rounded-xl border border-slate-200/70 bg-slate-50/60 p-5"
                  >
                    <div className="h-4 w-3/4 rounded bg-slate-200" />
                    <div className="flex gap-2">
                      <div className="h-5 w-20 rounded-full bg-slate-200" />
                      <div className="h-5 w-16 rounded-full bg-slate-200" />
                    </div>
                    <div className="space-y-2 border-t border-slate-200/70 pt-3">
                      <div className="h-3 w-full rounded bg-slate-200" />
                      <div className="h-3 w-2/3 rounded bg-slate-200" />
                      <div className="h-3 w-1/2 rounded bg-slate-200" />
                    </div>
                    <div className="h-9 w-full rounded-lg bg-slate-200" />
                  </div>
                ))}
              </div>
            </div>
          ) : liveResults.length === 0 ? (
            expiryNotice ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-6 text-center text-xs text-amber-950">
                <Clock className="mx-auto h-6 w-6 text-amber-600" />
                <h3 className="mt-2 text-sm font-semibold">Cached Google Places Results Expired</h3>
                <p className="mx-auto mt-1 max-w-lg text-amber-900/90">{expiryNotice}</p>
                <p className="mt-1 text-[11px] text-amber-800/80">
                  Your search parameters have been restored above —{' '}
                  {placesConfigured === false
                    ? 'configure GOOGLE_PLACES_API_KEY in Settings to re-run.'
                    : 'click Search Live Buyers to fetch fresh results.'}
                </p>
              </div>
            ) : !activeSearch && placesConfigured === false ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-600 ring-1 ring-amber-200/80">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <h3 className="mt-3 text-sm font-semibold text-slate-900">
                  Live discovery is paused — API key not configured
                </h3>
                <p className="mx-auto mt-1.5 max-w-lg text-xs leading-relaxed text-slate-500">
                  Add <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">GOOGLE_PLACES_API_KEY</code>{' '}
                  in your server <code className="font-mono text-[11px]">.env</code> file to search real
                  international buyer companies. Meanwhile, you can use the permitted external
                  directories above, log findings in Manual Research, or explore the synthetic demo
                  catalog.
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTab('sample')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    <Building2 className="h-3.5 w-3.5 text-indigo-600" />
                    Browse Sample Catalog (Demo)
                  </button>
                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => onNavigate('research')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      Open Manual Research
                    </button>
                  )}
                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => onNavigate('settings')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700"
                    >
                      <Settings className="h-3.5 w-3.5" />
                      Configure API
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <EmptyState
                icon={<Compass className="h-6 w-6" />}
                title={
                  activeSearch ? 'No companies returned for this query' : 'Ready for live buyer discovery'
                }
                description={
                  activeSearch
                    ? 'Try broadening your product keyword, removing a narrow city filter, or targeting a wider state or country.'
                    : 'Enter a product, optional category or HS code, buyer type, and location above to search real businesses via Google Places API (New). Results are cached temporarily for 24 hours; saving stores only the Google place_id and your search metadata.'
                }
                action={
                  activeSearch ? (
                    <button
                      type="button"
                      onClick={clearLiveFilters}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Clear Filters
                    </button>
                  ) : undefined
                }
              />
            )
          ) : (
            <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              {/* Required non-map Google Maps attribution bar (visually separated from app chrome) */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold tracking-tight text-slate-800 shadow-2xs">
                    <MapPin className="h-3 w-3 text-blue-600" />
                    Google Maps
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Place data sourced from{' '}
                    <a
                      href="https://maps.google.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-slate-700 underline hover:text-indigo-600"
                    >
                      Google Maps
                    </a>{' '}
                    · Cached max 24h · Saving stores <code className="font-mono">place_id</code> only
                  </span>
                </div>
                {liveNotice && <span className="text-[11px] text-slate-400">Temporary cache</span>}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm text-slate-600">
                  Showing{' '}
                  <strong className="font-semibold text-slate-900 tabular-nums">
                    {liveResults.length}
                  </strong>{' '}
                  discovered compan{liveResults.length === 1 ? 'y' : 'ies'}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {/* Cards / Table View Toggle */}
                  <div
                    role="group"
                    aria-label="Results layout"
                    className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5"
                  >
                    <button
                      type="button"
                      onClick={() => setViewMode('cards')}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                        viewMode === 'cards'
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <LayoutGrid className="h-3.5 w-3.5" />
                      Cards
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('table')}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                        viewMode === 'table'
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Table2 className="h-3.5 w-3.5" />
                      Table
                    </button>
                  </div>

                  {saveableLive.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedLiveIds(
                          selectedLiveIds.length === saveableLive.length
                            ? []
                            : saveableLive.map((r) => r.id)
                        )
                      }
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {selectedLiveIds.length === saveableLive.length ? 'Deselect All' : 'Select Unsaved'}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={selectedLiveIds.length === 0 || savingLive}
                    onClick={() => saveLiveToLeads(selectedLiveIds)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Save Selected ({selectedLiveIds.length})
                  </button>
                </div>
              </div>

              {viewMode === 'table' ? (
                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                  <table className="w-full min-w-[820px] text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                      <tr>
                        <th className="w-10 px-3 py-2.5" />
                        <th className="px-3 py-2.5">Company &amp; Category</th>
                        <th className="px-3 py-2.5">Country / Location</th>
                        <th className="px-3 py-2.5">Website</th>
                        <th className="px-3 py-2.5">Source</th>
                        <th className="px-3 py-2.5">Contact Details</th>
                        <th className="px-3 py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {liveResults.map((r) => {
                        const checked = selectedLiveIds.includes(r.id);
                        const webUrl = safeHttpUrl(r.website);
                        const srcUrl = safeHttpUrl(r.source_url);
                        return (
                          <tr key={r.id} className="hover:bg-slate-50/70">
                            <td className="px-3 py-3 align-top">
                              {!r.saved_lead_id && (
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    setSelectedLiveIds((prev) =>
                                      prev.includes(r.id)
                                        ? prev.filter((x) => x !== r.id)
                                        : [...prev, r.id]
                                    )
                                  }
                                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600"
                                  aria-label={`Select ${r.company_name}`}
                                />
                              )}
                            </td>
                            <td className="px-3 py-3 align-top">
                              <div className="font-semibold text-slate-900">{r.company_name}</div>
                              <div className="mt-1 flex flex-wrap items-center gap-1">
                                {r.industry && <Badge variant="slate">{r.industry}</Badge>}
                                {r.ai_score !== null && (
                                  <span
                                    className={`rounded border px-1.5 py-0 text-[10px] font-bold tabular-nums ${getScoreBadgeClass(
                                      r.ai_score
                                    )}`}
                                  >
                                    {r.ai_score}/100
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-3 py-3 align-top text-slate-600">
                              <div className="font-medium text-slate-800">{r.country || '—'}</div>
                              <div className="max-w-[200px] truncate text-[11px] text-slate-500">
                                {r.address || formatLocation(r.city, r.state, '') || '—'}
                              </div>
                            </td>
                            <td className="px-3 py-3 align-top">
                              {webUrl ? (
                                <a
                                  href={webUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:underline"
                                >
                                  {formatWebsiteHost(webUrl)}
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                            <td className="px-3 py-3 align-top">
                              <ProvenanceBadge provenance={r.provenance} />
                              {srcUrl && (
                                <div className="mt-1">
                                  <a
                                    href={srcUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-[11px] font-medium text-blue-700 hover:underline"
                                  >
                                    Google Maps →
                                  </a>
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-3 align-top text-slate-600">
                              {r.email ? (
                                <div className="font-mono text-[11px] text-slate-800">{r.email}</div>
                              ) : (
                                <div className="italic text-slate-400">No email on file</div>
                              )}
                              {r.phone && <div className="mt-0.5 text-[11px]">{r.phone}</div>}
                            </td>
                            <td className="px-3 py-3 text-right align-top">
                              <div className="inline-flex items-center gap-1.5">
                                {!r.email && webUrl && (
                                  <button
                                    type="button"
                                    disabled={enrichingId === r.id}
                                    onClick={() => enrichResultEmail(r.id)}
                                    className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                                  >
                                    {enrichingId === r.id ? '...' : 'Find Email'}
                                  </button>
                                )}
                                {r.saved_lead_id ? (
                                  <Badge variant="emerald">Saved</Badge>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={savingLive}
                                    onClick={() => saveLiveToLeads([r.id])}
                                    className="rounded-md bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-600 hover:text-white disabled:opacity-50"
                                  >
                                    Save Ref
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {liveResults.map((r) => {
                    const checked = selectedLiveIds.includes(r.id);
                    const webUrl = safeHttpUrl(r.website);
                    const srcUrl = safeHttpUrl(r.source_url);
                    return (
                      <div
                        key={r.id}
                        className={`flex flex-col rounded-xl border bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition ${
                          checked
                            ? 'border-indigo-400 ring-2 ring-indigo-500/15'
                            : 'border-slate-200/80 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-start gap-2.5">
                            {!r.saved_lead_id && (
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setSelectedLiveIds((prev) =>
                                    prev.includes(r.id)
                                      ? prev.filter((x) => x !== r.id)
                                      : [...prev, r.id]
                                  )
                                }
                                className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600"
                                aria-label={`Select ${r.company_name}`}
                              />
                            )}
                            <div className="min-w-0">
                              <h3 className="truncate text-sm font-semibold text-slate-900">
                                {r.company_name}
                              </h3>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                <ProvenanceBadge provenance={r.provenance} />
                                {r.business_status === 'OPERATIONAL' && (
                                  <Badge variant="emerald" className="px-1.5 py-0 text-[10px]">
                                    Operational
                                  </Badge>
                                )}
                              </div>
                            </div>
                          </div>
                          {r.ai_score !== null && (
                            <div
                              className={`shrink-0 rounded-lg border px-2 py-1 text-center ${getScoreBadgeClass(
                                r.ai_score
                              )}`}
                            >
                              <div className="text-sm font-bold leading-none tabular-nums">
                                {r.ai_score}
                              </div>
                              <div className="mt-0.5 text-[9px] uppercase">/100</div>
                            </div>
                          )}
                        </div>

                        {r.ai_explanation && (
                          <div className="mt-3 rounded-lg border border-indigo-100 bg-indigo-50/40 p-2.5 text-[11px] text-slate-700">
                            <div className="mb-1 flex items-center gap-1.5">
                              <ProvenanceBadge
                                provenance={
                                  r.ai_provider === 'gemini' ? 'ai_recommendation' : 'rule_preview'
                                }
                              />
                            </div>
                            <p className="leading-relaxed">{r.ai_explanation}</p>
                          </div>
                        )}

                        <div className="mt-3 flex-1 space-y-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
                          {r.industry && (
                            <div className="flex items-center gap-2">
                              <Tag className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                              <span className="truncate font-medium text-slate-700">{r.industry}</span>
                            </div>
                          )}
                          <div className="flex items-start gap-2">
                            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                            <span className="min-w-0">
                              {r.country && (
                                <strong className="font-medium text-slate-800">{r.country}</strong>
                              )}
                              {r.country && (r.address || r.city || r.state) ? ' · ' : ''}
                              {r.address || formatLocation(r.city, r.state, '') || (r.country ? '' : '—')}
                            </span>
                          </div>
                          {webUrl && (
                            <div className="flex items-center gap-2">
                              <Globe2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                              <a
                                href={webUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex min-w-0 items-center gap-1 truncate font-medium text-indigo-600 hover:underline"
                                title={webUrl}
                              >
                                <span className="truncate">{formatWebsiteHost(webUrl)}</span>
                                <ExternalLink className="h-3 w-3 shrink-0" />
                              </a>
                            </div>
                          )}
                          {r.phone && (
                            <div className="flex items-center gap-2">
                              <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                              <span>{r.phone}</span>
                            </div>
                          )}
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                              <Mail className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                              {r.email ? (
                                <span className="truncate font-mono text-[11px] text-slate-800">
                                  {r.email}
                                </span>
                              ) : (
                                <span className="italic text-slate-400">No email on file</span>
                              )}
                            </div>
                            {srcUrl && (
                              <a
                                href={srcUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="shrink-0 text-[11px] font-medium text-blue-700 hover:underline"
                              >
                                Google Maps
                              </a>
                            )}
                          </div>
                        </div>

                        <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3">
                          {!r.email && webUrl && (
                            <button
                              type="button"
                              disabled={enrichingId === r.id}
                              onClick={() => enrichResultEmail(r.id)}
                              title={
                                providers?.hunter.configured
                                  ? 'Look up public domain email via Hunter.io (uses 1 credit)'
                                  : 'Requires HUNTER_API_KEY in server .env'
                              }
                              className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                            >
                              {enrichingId === r.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Mail className="h-3.5 w-3.5" />
                              )}
                              Find Email
                            </button>
                          )}
                          {r.saved_lead_id ? (
                            <div className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-medium text-emerald-700">
                              <Check className="h-3.5 w-3.5" />
                              Saved in Leads
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={savingLive}
                              onClick={() => saveLiveToLeads([r.id])}
                              className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-600 hover:text-white disabled:opacity-50"
                            >
                              <UserPlus className="h-3.5 w-3.5" />
                              Save Place Ref
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* SEARCH HISTORY TAB */}
      {tab === 'history' && (
        <DiscoveryHistoryTab
          history={history}
          loading={historyLoading}
          onStartLiveSearch={() => setTab('live')}
          onOpenSearch={openHistorySearch}
          onDeleteSearch={deleteHistorySearch}
        />
      )}

      {/* SAMPLE CATALOG (DEMO) TAB */}
      {tab === 'sample' && (
        <SampleCatalogTab onToast={onToast} onLeadsImported={onLeadsImported} />
      )}
    </div>
  );
}
