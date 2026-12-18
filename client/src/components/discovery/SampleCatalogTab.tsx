import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Compass,
  Download,
  ExternalLink,
  MapPin,
  RotateCcw,
  Search,
  UserPlus,
} from 'lucide-react';
import { LEAD_SOURCES, PRODUCT_CATEGORIES, type DiscoveryBuyer } from '../../types';
import { api, buildQuery } from '../../lib/api';
import { formatLocation, safeHttpUrl } from '../../lib/utils';
import { Badge, RecordTypeBadge, classificationVariant } from '../ui/Badge';
import { EmptyState, ErrorState, LoadingState } from '../ui/States';
import { SampleDataBanner } from '../ui/SampleDataBanner';

interface SampleFilters {
  product_category: string;
  country: string;
  state: string;
  city: string;
  company_name: string;
  designation: string;
  lead_source: string;
}

const DEFAULT_FILTERS: SampleFilters = {
  product_category: '',
  country: 'United States',
  state: '',
  city: '',
  company_name: '',
  designation: '',
  lead_source: '',
};

const QUICK_PRESETS = [
  { label: 'Singing Bowls · USA', patch: { product_category: 'Singing Bowls', country: 'United States', state: '', city: '' } },
  { label: 'Home Decor · USA', patch: { product_category: 'Handmade Home Decor', country: 'United States', state: '', city: '' } },
  { label: 'Houston, Texas Buyers', patch: { product_category: '', country: 'United States', state: 'Texas', city: 'Houston' } },
  { label: 'All Texas Buyers', patch: { product_category: '', country: 'United States', state: 'Texas', city: '' } },
  { label: 'Decorative Lamps', patch: { product_category: 'Decorative Lamps', country: '', state: '', city: '' } },
];

/**
 * Self-contained tab for browsing and importing the synthetic Sample Catalog (Demo).
 * These records use reserved .example domains and are kept separate from live discovery.
 */
export function SampleCatalogTab({
  onToast,
  onLeadsImported,
}: {
  onToast: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
  onLeadsImported: () => void;
}) {
  const [filters, setFilters] = useState<SampleFilters>(DEFAULT_FILTERS);
  const [results, setResults] = useState<DiscoveryBuyer[]>([]);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [importing, setImporting] = useState(false);

  const search = useCallback(async (activeFilters: SampleFilters) => {
    setLoading(true);
    setError('');
    try {
      const qs = buildQuery({ ...activeFilters });
      const res = await api.get<{ items: DiscoveryBuyer[]; notice: string }>(
        `/api/discovery/search${qs}`
      );
      setResults(res.items);
      setNotice(res.notice);
      setSelectedIds([]);
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to search sample discovery catalog.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    search(DEFAULT_FILTERS);
  }, [search]);

  const handleImport = async (ids: number[]) => {
    if (ids.length === 0) return;
    setImporting(true);
    try {
      const res = await api.post<{ imported: number; skipped: number }>('/api/discovery/import', {
        ids,
      });
      if (res.imported > 0) {
        const plural = res.imported === 1 ? '' : 's';
        const skippedNote = res.skipped ? ` (${res.skipped} already saved)` : '';
        onToast('success', `Imported ${res.imported} sample buyer${plural} into Lead Management${skippedNote}.`);
        onLeadsImported();
      } else {
        onToast('info', 'All selected buyers are already in your Lead Management database.');
      }
      await search(filters);
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Import failed.');
    } finally {
      setImporting(false);
    }
  };

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const importable = results.filter((r) => !r.in_leads);
  const inputCls =
    'mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none';

  return (
    <div className="space-y-5">
      <SampleDataBanner message={notice || undefined} />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          search(filters);
        }}
        className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
      >
        <div className="mb-4 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-medium text-slate-500">Quick filters:</span>
          {QUICK_PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => {
                const next = { ...filters, ...p.patch };
                setFilters(next);
                search(next);
              }}
              className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="text-xs font-medium text-slate-700">Product Category</label>
            <select
              value={filters.product_category}
              onChange={(e) => setFilters({ ...filters, product_category: e.target.value })}
              className={inputCls}
            >
              <option value="">All Categories</option>
              {PRODUCT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Country</label>
            <input
              type="text"
              value={filters.country}
              onChange={(e) => setFilters({ ...filters, country: e.target.value })}
              placeholder="e.g. United States"
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">State / Province</label>
            <input
              type="text"
              value={filters.state}
              onChange={(e) => setFilters({ ...filters, state: e.target.value })}
              placeholder="e.g. Texas"
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">City</label>
            <input
              type="text"
              value={filters.city}
              onChange={(e) => setFilters({ ...filters, city: e.target.value })}
              placeholder="e.g. Houston"
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Company Name</label>
            <input
              type="text"
              value={filters.company_name}
              onChange={(e) => setFilters({ ...filters, company_name: e.target.value })}
              placeholder="e.g. Lone Star, Brass..."
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Buyer Designation</label>
            <input
              type="text"
              value={filters.designation}
              onChange={(e) => setFilters({ ...filters, designation: e.target.value })}
              placeholder="e.g. Buyer, Sourcing, VP"
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Lead Source</label>
            <select
              value={filters.lead_source}
              onChange={(e) => setFilters({ ...filters, lead_source: e.target.value })}
              className={inputCls}
            >
              <option value="">All Sources</option>
              {LEAD_SOURCES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end gap-2">
            <button
              type="submit"
              className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white shadow-sm shadow-indigo-600/20 transition hover:bg-indigo-700"
            >
              <Search className="h-4 w-4" />
              Search Demo
            </button>
            <button
              type="button"
              onClick={() => {
                const cleared = { ...DEFAULT_FILTERS, country: '' };
                setFilters(cleared);
                search(cleared);
              }}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50"
              title="Reset all filters"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>
        </div>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-slate-600">
          Found <strong className="font-semibold text-slate-900 tabular-nums">{results.length}</strong>{' '}
          matching sample buyer{results.length === 1 ? '' : 's'}
        </div>
        <div className="flex items-center gap-2">
          {importable.length > 0 && (
            <button
              type="button"
              onClick={() =>
                setSelectedIds(
                  selectedIds.length === importable.length ? [] : importable.map((r) => r.id)
                )
              }
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {selectedIds.length === importable.length ? 'Deselect All' : 'Select New'}
            </button>
          )}
          <button
            type="button"
            disabled={selectedIds.length === 0 || importing}
            onClick={() => handleImport(selectedIds)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Import Selected ({selectedIds.length})
          </button>
        </div>
      </div>

      {loading ? (
        <LoadingState message="Searching sample catalog..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => search(filters)} />
      ) : results.length === 0 ? (
        <EmptyState
          icon={<Compass className="h-6 w-6" />}
          title="No matching sample buyers found"
          description="Try broadening your filter or resetting filters to browse all synthetic demo records."
          action={
            <button
              type="button"
              onClick={() => {
                const cleared = { ...DEFAULT_FILTERS, country: '' };
                setFilters(cleared);
                search(cleared);
              }}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              Show All Sample Buyers
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {results.map((buyer) => {
            const checked = selectedIds.includes(buyer.id);
            return (
              <div
                key={buyer.id}
                className={`flex flex-col rounded-xl border bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition ${
                  checked ? 'border-indigo-400 ring-2 ring-indigo-500/15' : 'border-slate-200/80'
                }`}
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  {!buyer.in_leads && (
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSelect(buyer.id)}
                      className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600"
                      aria-label={`Select ${buyer.company_name}`}
                    />
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="truncate text-sm font-semibold text-slate-900">
                        {buyer.company_name}
                      </h3>
                      <RecordTypeBadge isSample={buyer.is_sample} />
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {buyer.buyer_name} · {buyer.designation}
                    </p>
                  </div>
                </div>

                <p className="mt-3 flex-1 text-xs leading-relaxed text-slate-600">
                  {buyer.description}
                </p>

                <div className="mt-3.5 flex flex-wrap gap-1.5">
                  <Badge variant="blue">{buyer.product_category}</Badge>
                  <Badge variant={classificationVariant(buyer.buyer_type_hint)}>
                    {buyer.buyer_type_hint}
                  </Badge>
                  <Badge variant="slate">{buyer.lead_source}</Badge>
                </div>

                <div className="mt-3.5 space-y-1 border-t border-slate-100 pt-3 text-xs text-slate-500">
                  <div className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-slate-400" />
                    <span>{formatLocation(buyer.city, buyer.state, buyer.country)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono text-[11px] text-slate-600">
                      {buyer.email}
                    </span>
                    {safeHttpUrl(buyer.website) && (
                      <a
                        href={safeHttpUrl(buyer.website)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="shrink-0 text-indigo-600 hover:text-indigo-800"
                        title={buyer.website}
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                </div>

                <div className="mt-4">
                  {buyer.in_leads ? (
                    <div className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 py-2 text-xs font-medium text-emerald-700">
                      <Check className="h-3.5 w-3.5" />
                      Saved in Lead Management
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={importing}
                      onClick={() => handleImport([buyer.id])}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 py-2 text-xs font-medium text-indigo-700 transition hover:bg-indigo-600 hover:text-white disabled:opacity-50"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Save to Leads
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
