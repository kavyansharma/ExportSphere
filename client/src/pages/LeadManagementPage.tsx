import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BookOpen,
  Calendar,
  Compass,
  Download,
  Eye,
  FilterX,
  Loader2,
  Mail,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  AI_CLASSIFICATIONS,
  EMAIL_VERIFICATION_STATUSES,
  OUTREACH_STATUSES,
  PRODUCT_CATEGORIES,
  type Lead,
  type NavPage,
} from '../types';
import { api, buildQuery } from '../lib/api';
import { exportLeadsToCsv, formatLocation } from '../lib/utils';
import {
  Badge,
  EmailStatusBadge,
  ProvenanceBadge,
  RecordTypeBadge,
  classificationVariant,
  outreachVariant,
} from '../components/ui/Badge';
import { Pagination } from '../components/ui/Pagination';
import { EmptyState, ErrorState } from '../components/ui/States';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { SampleDataBanner } from '../components/ui/SampleDataBanner';

const BUYER_TYPE_OPTIONS = [
  'Importer',
  'Wholesaler',
  'Distributor',
  'Retailer',
  'Manufacturer',
  'B2B Company',
  'Individual Buyer',
];

function renderFollowUpBadge(lead: Lead, todayStr: string) {
  const dateStr = lead.follow_up_date ? lead.follow_up_date.slice(0, 10) : '';
  if (dateStr) {
    if (dateStr < todayStr) {
      return (
        <Badge variant="red" title={`Overdue follow-up (was due ${dateStr})`}>
          <AlertCircle className="h-3 w-3" />
          Overdue · {dateStr}
        </Badge>
      );
    }
    if (dateStr === todayStr) {
      return (
        <Badge variant="amber" title={`Follow-up due today (${dateStr})`}>
          <Calendar className="h-3 w-3" />
          Today
        </Badge>
      );
    }
    return (
      <Badge variant="sky" title={`Upcoming follow-up on ${dateStr}`}>
        <Calendar className="h-3 w-3" />
        {dateStr}
      </Badge>
    );
  }
  if (lead.outreach_status === 'Follow-up Pending') {
    return (
      <Badge variant="amber" title="Marked Follow-up Pending without a specific date">
        Pending
      </Badge>
    );
  }
  return <span className="text-slate-400">—</span>;
}

export function LeadManagementPage({
  initialSearch,
  refreshKey,
  onAddLead,
  onEditLead,
  onOpenLead,
  onComposeForLeads,
  onNavigate,
  onToast,
  onDataChanged,
}: {
  initialSearch: string;
  refreshKey: number;
  onAddLead: () => void;
  onEditLead: (lead: Lead) => void;
  onOpenLead: (id: number) => void;
  onComposeForLeads: (leads: Lead[]) => void;
  onNavigate?: (page: NavPage) => void;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
  onDataChanged: () => void;
}) {
  const [q, setQ] = useState(initialSearch);
  const [country, setCountry] = useState('');
  const [product, setProduct] = useState('');
  const [buyerType, setBuyerType] = useState('');
  const [leadSource, setLeadSource] = useState('');
  const [verification, setVerification] = useState('');
  const [classification, setClassification] = useState('');
  const [outreach, setOutreach] = useState('');
  const [recordType, setRecordType] = useState('');
  const [followUpDue, setFollowUpDue] = useState(false);

  const [sortBy, setSortBy] = useState('created_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [limit] = useState(10);

  const [leads, setLeads] = useState<Lead[]>([]);
  const [total, setTotal] = useState(0);
  const [unfilteredTotal, setUnfilteredTotal] = useState<number | null>(null);
  const [totalPages, setTotalPages] = useState(1);
  const [countries, setCountries] = useState<string[]>([]);
  const [sources, setSources] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<Lead | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setQ(initialSearch);
    setPage(1);
  }, [initialSearch]);

  const activeFilterCount = [
    q.trim() !== '',
    country !== '',
    product !== '',
    buyerType !== '',
    leadSource !== '',
    verification !== '',
    classification !== '',
    outreach !== '',
    recordType !== '',
    followUpDue,
  ].filter(Boolean).length;
  const hasActiveFilters = activeFilterCount > 0;

  const loadFacetsAndCount = useCallback(async () => {
    try {
      const [facetsRes, countRes] = await Promise.all([
        api.get<{ countries: string[]; sources?: string[] }>('/api/leads/facets'),
        api.get<{ pagination: { total: number } }>('/api/leads?limit=1'),
      ]);
      setCountries(facetsRes.countries);
      if (facetsRes.sources) setSources(facetsRes.sources);
      setUnfilteredTotal(countRes.pagination.total);
    } catch {
      // non-fatal
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = buildQuery({
        q: q.trim(),
        country,
        product_interest: product,
        buyer_type: buyerType,
        lead_source: leadSource,
        email_verification_status: verification,
        ai_classification: classification,
        outreach_status: outreach,
        follow_up_due: followUpDue ? 'true' : '',
        record_type: recordType,
        sortBy,
        sortDir,
        page,
        limit,
      });
      const res = await api.get<{
        items: Lead[];
        pagination: { page: number; limit: number; total: number; totalPages: number };
      }>(`/api/leads${qs}`);
      setLeads(res.items);
      setTotal(res.pagination.total);
      if (!hasActiveFilters) {
        setUnfilteredTotal(res.pagination.total);
      }
      setTotalPages(res.pagination.totalPages);
      setSelectedIds([]);
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to load leads.');
    } finally {
      setLoading(false);
    }
  }, [
    q,
    country,
    product,
    buyerType,
    leadSource,
    verification,
    classification,
    outreach,
    followUpDue,
    recordType,
    hasActiveFilters,
    sortBy,
    sortDir,
    page,
    limit,
  ]);

  useEffect(() => {
    loadFacetsAndCount();
  }, [loadFacetsAndCount, refreshKey]);

  useEffect(() => {
    const t = setTimeout(() => {
      load();
    }, 180);
    return () => clearTimeout(t);
  }, [load, refreshKey]);

  const handleSort = (col: string) => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir('asc');
    }
    setPage(1);
  };

  const renderSortIcon = (col: string) => {
    if (sortBy !== col) return <ArrowUpDown className="h-3 w-3 shrink-0 text-slate-400" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3 w-3 shrink-0 text-indigo-600" />
    ) : (
      <ArrowDown className="h-3 w-3 shrink-0 text-indigo-600" />
    );
  };

  const confirmDeleteSingle = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/api/leads/${deleteTarget.id}`);
      onToast('success', `Deleted ${deleteTarget.company_name}.`);
      setDeleteTarget(null);
      onDataChanged();
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Failed to delete lead.');
    } finally {
      setDeleting(false);
    }
  };

  const confirmBulkDelete = async () => {
    setDeleting(true);
    try {
      const res = await api.post<{ deleted: number }>('/api/leads/bulk-delete', {
        ids: selectedIds,
      });
      onToast('success', `Deleted ${res.deleted} lead${res.deleted === 1 ? '' : 's'}.`);
      setBulkDeleteOpen(false);
      onDataChanged();
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Bulk delete failed.');
    } finally {
      setDeleting(false);
    }
  };

  const handleExportCsv = async () => {
    if (total === 0) {
      onToast('info', 'There are no matching leads to export.');
      return;
    }
    setExporting(true);
    try {
      const allItems: Lead[] = [];
      let currentPage = 1;
      let pages = 1;
      do {
        const qs = buildQuery({
          q: q.trim(),
          country,
          product_interest: product,
          buyer_type: buyerType,
          lead_source: leadSource,
          email_verification_status: verification,
          ai_classification: classification,
          outreach_status: outreach,
          follow_up_due: followUpDue ? 'true' : '',
          record_type: recordType,
          sortBy,
          sortDir,
          page: currentPage,
          limit: 200,
        });
        const res = await api.get<{
          items: Lead[];
          pagination: { totalPages: number };
        }>(`/api/leads${qs}`);
        allItems.push(...res.items);
        pages = res.pagination.totalPages;
        currentPage += 1;
      } while (currentPage <= pages && currentPage <= 50);

      if (allItems.length === 0) {
        onToast('info', 'No leads matched the current filters for export.');
        return;
      }
      exportLeadsToCsv(allItems);
      if (pages > 50) {
        onToast(
          'warning',
          `Exported first ${allItems.length.toLocaleString()} leads (10,000-row export cap reached). Narrow filters for remaining records.`
        );
      } else {
        onToast(
          'success',
          `Exported ${allItems.length.toLocaleString()} lead${allItems.length === 1 ? '' : 's'} to CSV.`
        );
      }
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'CSV export failed.');
    } finally {
      setExporting(false);
    }
  };

  const resetFilters = () => {
    setQ('');
    setCountry('');
    setProduct('');
    setBuyerType('');
    setLeadSource('');
    setVerification('');
    setClassification('');
    setOutreach('');
    setRecordType('');
    setFollowUpDue(false);
    setPage(1);
  };

  const allChecked = leads.length > 0 && leads.every((l) => selectedIds.includes(l.id));
  const selectedLeads = leads.filter((l) => selectedIds.includes(l.id));
  const showSampleBanner = leads.some((l) => Boolean(l.is_sample)) || recordType === 'sample';
  const todayStr = new Date().toISOString().slice(0, 10);
  const workspaceHasNoLeads = unfilteredTotal === 0 || (!hasActiveFilters && total === 0);

  const selectCls =
    'h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none';

  return (
    <div className="space-y-4">
      {/* Top Action & Quick Navigation Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <span>
            <strong className="font-semibold text-slate-900 tabular-nums">
              {total.toLocaleString()}
            </strong>{' '}
            {hasActiveFilters ? 'matching' : 'total'} lead{total === 1 ? '' : 's'}
            {hasActiveFilters && unfilteredTotal !== null && unfilteredTotal !== total && (
              <span className="text-slate-400"> of {unfilteredTotal.toLocaleString()}</span>
            )}
          </span>
          {hasActiveFilters && (
            <Badge variant="indigo" className="text-[10px]">
              {activeFilterCount} filter{activeFilterCount === 1 ? '' : 's'} active
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onNavigate && (
            <>
              <button
                type="button"
                onClick={() => onNavigate('research')}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50/40 hover:text-indigo-700"
              >
                <BookOpen className="h-3.5 w-3.5 text-indigo-600" />
                Manual Research
              </button>
              <button
                type="button"
                onClick={() => onNavigate('discovery')}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50/40 hover:text-indigo-700"
              >
                <Compass className="h-3.5 w-3.5 text-indigo-600" />
                Buyer Discovery
              </button>
            </>
          )}
          <button
            type="button"
            disabled={exporting || total === 0}
            onClick={handleExportCsv}
            title={total === 0 ? 'No matching leads to export' : 'Export matching leads to CSV'}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {exporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            {exporting ? 'Exporting...' : 'Export CSV'}
          </button>
          <button
            type="button"
            onClick={onAddLead}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Lead
          </button>
        </div>
      </div>

      {showSampleBanner && <SampleDataBanner />}

      {/* Structured Responsive Filter Toolbar */}
      <div className="space-y-3 rounded-xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        {/* Row 1: Search + Due Toggle + Reset */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              placeholder="Search buyer, company, email, city, designation..."
              className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pr-8 pl-9 text-xs text-slate-900 placeholder:text-slate-400 transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
            />
            {q && (
              <button
                type="button"
                onClick={() => {
                  setQ('');
                  setPage(1);
                }}
                aria-label="Clear search"
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <label
            className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition ${
              followUpDue
                ? 'border-amber-300 bg-amber-50 text-amber-900'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <input
              type="checkbox"
              checked={followUpDue}
              onChange={(e) => {
                setFollowUpDue(e.target.checked);
                setPage(1);
              }}
              className="h-3.5 w-3.5 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
            />
            Follow-ups due
          </label>

          <button
            type="button"
            disabled={!hasActiveFilters}
            onClick={resetFilters}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-45 ${
              hasActiveFilters
                ? 'border-indigo-200 bg-indigo-50/70 text-indigo-700 hover:bg-indigo-100'
                : 'border-slate-200 bg-white text-slate-600'
            }`}
            title="Reset all filters"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>

        {/* Row 2: 8 Uniform Filter Dropdowns */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-4">
          <select
            aria-label="Filter by country"
            value={country}
            onChange={(e) => {
              setCountry(e.target.value);
              setPage(1);
            }}
            className={selectCls}
          >
            <option value="">All Countries</option>
            {countries.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by product"
            value={product}
            onChange={(e) => {
              setProduct(e.target.value);
              setPage(1);
            }}
            className={selectCls}
          >
            <option value="">All Products</option>
            {PRODUCT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by buyer type"
            value={buyerType}
            onChange={(e) => {
              setBuyerType(e.target.value);
              setPage(1);
            }}
            className={selectCls}
          >
            <option value="">All Buyer Types</option>
            {BUYER_TYPE_OPTIONS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by lead source"
            value={leadSource}
            onChange={(e) => {
              setLeadSource(e.target.value);
              setPage(1);
            }}
            className={selectCls}
          >
            <option value="">All Sources</option>
            {sources.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by email verification status"
            value={verification}
            onChange={(e) => {
              setVerification(e.target.value);
              setPage(1);
            }}
            className={selectCls}
          >
            <option value="">Email Verification</option>
            {EMAIL_VERIFICATION_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s === 'Verified' ? 'Domain MX Verified' : s}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by AI classification"
            value={classification}
            onChange={(e) => {
              setClassification(e.target.value);
              setPage(1);
            }}
            className={selectCls}
          >
            <option value="">AI Classification</option>
            {AI_CLASSIFICATIONS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by lead stage"
            value={outreach}
            onChange={(e) => {
              setOutreach(e.target.value);
              setPage(1);
            }}
            className={selectCls}
          >
            <option value="">Lead Stage</option>
            {OUTREACH_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by record type"
            value={recordType}
            onChange={(e) => {
              setRecordType(e.target.value);
              setPage(1);
            }}
            className={selectCls}
          >
            <option value="">All Records (Real &amp; Sample)</option>
            <option value="real">Real Only</option>
            <option value="sample">Sample Demo Only</option>
          </select>
        </div>

        {/* Bulk Actions */}
        {selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-indigo-50/75 px-3.5 py-2 text-xs">
            <span className="font-semibold text-indigo-950">
              {selectedIds.length} lead{selectedIds.length === 1 ? '' : 's'} selected
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="rounded-md px-2 py-1 text-slate-600 hover:bg-white/70 hover:text-slate-900"
              >
                Clear selection
              </button>
              <button
                type="button"
                onClick={() => onComposeForLeads(selectedLeads)}
                className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-700"
              >
                <Mail className="h-3.5 w-3.5" />
                Draft Email to Selected
              </button>
              <button
                type="button"
                onClick={() => setBulkDeleteOpen(true)}
                className="inline-flex items-center gap-1 rounded-md bg-rose-600 px-3 py-1.5 font-medium text-white hover:bg-rose-700"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Selected
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Table / Loading Skeleton / Error / Distinct Empty States */}
      {loading ? (
        <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="mb-3 flex items-center gap-2 text-xs font-medium text-slate-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
            Loading buyer leads...
          </div>
          <div className="space-y-2.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <div
                key={n}
                className="grid animate-pulse grid-cols-6 gap-3 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-3"
              >
                <div className="h-3.5 w-5/6 rounded bg-slate-200" />
                <div className="h-3.5 w-4/5 rounded bg-slate-200" />
                <div className="h-3.5 w-2/3 rounded bg-slate-200" />
                <div className="h-5 w-20 rounded-full bg-slate-200" />
                <div className="h-5 w-20 rounded-full bg-slate-200" />
                <div className="ml-auto h-3.5 w-16 rounded bg-slate-200" />
              </div>
            ))}
          </div>
        </div>
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : leads.length === 0 ? (
        workspaceHasNoLeads ? (
          <EmptyState
            icon={<Users className="h-6 w-6" />}
            title="No buyer leads in your workspace yet"
            description="Your private lead database is empty. Add a lead manually, save companies you found in Manual Research, or explore prospects in Buyer Discovery."
            action={
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={onAddLead}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Lead
                </button>
                {onNavigate && (
                  <>
                    <button
                      type="button"
                      onClick={() => onNavigate('research')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      Manual Research
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('discovery')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                    >
                      <Compass className="h-3.5 w-3.5 text-indigo-600" />
                      Buyer Discovery
                    </button>
                  </>
                )}
              </div>
            }
          />
        ) : (
          <EmptyState
            icon={<FilterX className="h-6 w-6" />}
            title="No leads match your current filters"
            description={`None of your ${unfilteredTotal?.toLocaleString() ?? ''} saved leads match the active search or filter criteria. Clear filters to view all leads.`}
            action={
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Clear All Filters
                </button>
                <button
                  type="button"
                  onClick={onAddLead}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Lead
                </button>
              </div>
            }
          />
        )
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1240px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                  <th className="w-10 px-4 py-3">
                    <input
                      type="checkbox"
                      checked={allChecked}
                      onChange={(e) =>
                        setSelectedIds(e.target.checked ? leads.map((l) => l.id) : [])
                      }
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      aria-label="Select all on page"
                    />
                  </th>
                  <th className="px-3 py-3">
                    <button
                      type="button"
                      onClick={() => handleSort('company_name')}
                      className="inline-flex items-center gap-1 whitespace-nowrap hover:text-slate-900"
                    >
                      Company {renderSortIcon('company_name')}
                    </button>
                  </th>
                  <th className="px-3 py-3">
                    <button
                      type="button"
                      onClick={() => handleSort('buyer_name')}
                      className="inline-flex items-center gap-1 whitespace-nowrap hover:text-slate-900"
                    >
                      Buyer Name {renderSortIcon('buyer_name')}
                    </button>
                  </th>
                  <th className="px-3 py-3">
                    <button
                      type="button"
                      onClick={() => handleSort('country')}
                      className="inline-flex items-center gap-1 whitespace-nowrap hover:text-slate-900"
                    >
                      Country {renderSortIcon('country')}
                    </button>
                  </th>
                  <th className="px-3 py-3">
                    <button
                      type="button"
                      onClick={() => handleSort('product_interest')}
                      className="inline-flex items-center gap-1 whitespace-nowrap hover:text-slate-900"
                    >
                      Product {renderSortIcon('product_interest')}
                    </button>
                  </th>
                  <th className="px-3 py-3 whitespace-nowrap">Buyer Type</th>
                  <th className="px-3 py-3">
                    <button
                      type="button"
                      onClick={() => handleSort('lead_source')}
                      className="inline-flex items-center gap-1 whitespace-nowrap hover:text-slate-900"
                    >
                      Lead Source {renderSortIcon('lead_source')}
                    </button>
                  </th>
                  <th className="px-3 py-3">
                    <button
                      type="button"
                      onClick={() => handleSort('email_verification_status')}
                      className="inline-flex items-center gap-1 whitespace-nowrap hover:text-slate-900"
                    >
                      Email Verification {renderSortIcon('email_verification_status')}
                    </button>
                  </th>
                  <th className="px-3 py-3">
                    <button
                      type="button"
                      onClick={() => handleSort('ai_classification')}
                      className="inline-flex items-center gap-1 whitespace-nowrap hover:text-slate-900"
                    >
                      AI Classification {renderSortIcon('ai_classification')}
                    </button>
                  </th>
                  <th className="px-3 py-3">
                    <button
                      type="button"
                      onClick={() => handleSort('outreach_status')}
                      className="inline-flex items-center gap-1 whitespace-nowrap hover:text-slate-900"
                    >
                      Lead Stage {renderSortIcon('outreach_status')}
                    </button>
                  </th>
                  <th className="px-3 py-3">
                    <button
                      type="button"
                      onClick={() => handleSort('follow_up_date')}
                      className="inline-flex items-center gap-1 whitespace-nowrap hover:text-slate-900"
                    >
                      Follow-up Date {renderSortIcon('follow_up_date')}
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {leads.map((lead) => {
                  const subLocation = formatLocation(lead.city, lead.state, '');
                  return (
                    <tr key={lead.id} className="transition hover:bg-slate-50/80">
                      <td className="px-4 py-3 align-middle">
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
                          className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          aria-label={`Select ${lead.company_name}`}
                        />
                      </td>

                      {/* Company */}
                      <td className="px-3 py-3 align-middle">
                        <button
                          type="button"
                          onClick={() => onOpenLead(lead.id)}
                          className="group max-w-[210px] text-left"
                        >
                          <div className="flex flex-wrap items-center gap-1.5 font-semibold text-slate-900 group-hover:text-indigo-600">
                            <span className="truncate">{lead.company_name}</span>
                            <RecordTypeBadge isSample={lead.is_sample} />
                          </div>
                          {(lead.provenance &&
                            lead.provenance !== 'manual' &&
                            lead.provenance !== 'sample_demo') ||
                          (lead.relevance_score !== undefined && lead.relevance_score !== null) ? (
                            <div className="mt-1 flex flex-wrap items-center gap-1">
                              {lead.provenance &&
                                lead.provenance !== 'manual' &&
                                lead.provenance !== 'sample_demo' && (
                                  <ProvenanceBadge provenance={lead.provenance} />
                                )}
                              {lead.relevance_score !== undefined &&
                                lead.relevance_score !== null && (
                                  <Badge variant="indigo" className="px-1.5 py-0 text-[10px]">
                                    Match {lead.relevance_score}
                                  </Badge>
                                )}
                            </div>
                          ) : null}
                        </button>
                      </td>

                      {/* Buyer Name */}
                      <td className="px-3 py-3 align-middle">
                        <div className="font-medium text-slate-800">
                          {lead.buyer_name || (
                            <span className="font-normal italic text-slate-400">Unnamed contact</span>
                          )}
                        </div>
                        {lead.designation && (
                          <div className="max-w-[170px] truncate text-[11px] text-slate-500">
                            {lead.designation}
                          </div>
                        )}
                        {lead.email && (
                          <div className="max-w-[180px] truncate font-mono text-[10px] text-slate-400">
                            {lead.email}
                          </div>
                        )}
                      </td>

                      {/* Country */}
                      <td className="px-3 py-3 align-middle text-slate-700">
                        <div className="font-medium text-slate-800 whitespace-nowrap">
                          {lead.country || '—'}
                        </div>
                        {subLocation && (
                          <div className="max-w-[140px] truncate text-[11px] text-slate-500">
                            {subLocation}
                          </div>
                        )}
                      </td>

                      {/* Product */}
                      <td className="px-3 py-3 align-middle text-slate-700">
                        <span className="line-clamp-2 max-w-[140px]">{lead.product_interest}</span>
                      </td>

                      {/* Buyer Type */}
                      <td className="px-3 py-3 align-middle whitespace-nowrap text-slate-600">
                        {lead.buyer_type ? (
                          <Badge variant="slate">{lead.buyer_type}</Badge>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      {/* Lead Source */}
                      <td className="px-3 py-3 align-middle whitespace-nowrap text-slate-600">
                        {lead.lead_source || '—'}
                      </td>

                      {/* Email Verification */}
                      <td className="px-3 py-3 align-middle">
                        <EmailStatusBadge
                          status={lead.email_verification_status}
                          isSample={lead.is_sample}
                        />
                      </td>

                      {/* AI Classification */}
                      <td className="px-3 py-3 align-middle">
                        <Badge variant={classificationVariant(lead.ai_classification)}>
                          {lead.ai_classification}
                        </Badge>
                      </td>

                      {/* Lead Stage */}
                      <td className="px-3 py-3 align-middle">
                        <Badge variant={outreachVariant(lead.outreach_status)} dot>
                          {lead.outreach_status}
                        </Badge>
                      </td>

                      {/* Follow-up Date */}
                      <td className="px-3 py-3 align-middle whitespace-nowrap">
                        {renderFollowUpBadge(lead, todayStr)}
                      </td>

                      {/* Actions */}
                      <td className="px-4 py-3 text-right align-middle whitespace-nowrap">
                        <div className="inline-flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => onOpenLead(lead.id)}
                            className="rounded-md p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-indigo-600"
                            title="View lead details"
                            aria-label={`View ${lead.company_name}`}
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditLead(lead)}
                            className="rounded-md p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-indigo-600"
                            title="Edit lead"
                            aria-label={`Edit ${lead.company_name}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(lead)}
                            className="rounded-md p-1.5 text-slate-500 transition hover:bg-rose-50 hover:text-rose-600"
                            title="Delete lead"
                            aria-label={`Delete ${lead.company_name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination
            page={page}
            totalPages={totalPages}
            total={total}
            limit={limit}
            onPageChange={setPage}
          />
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDeleteSingle}
        loading={deleting}
        title="Delete Buyer Lead"
        message={`Are you sure you want to delete ${deleteTarget?.buyer_name || deleteTarget?.company_name} (${deleteTarget?.company_name})? Associated outreach records for this lead will also be removed.`}
        confirmLabel="Delete Lead"
      />

      <ConfirmDialog
        open={bulkDeleteOpen}
        onClose={() => setBulkDeleteOpen(false)}
        onConfirm={confirmBulkDelete}
        loading={deleting}
        title={`Delete ${selectedIds.length} Leads`}
        message={`This will permanently remove ${selectedIds.length} selected buyer lead${
          selectedIds.length === 1 ? '' : 's'
        } and their linked outreach history.`}
        confirmLabel="Delete Selected"
      />
    </div>
  );
}
