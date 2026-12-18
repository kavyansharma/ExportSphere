import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Eye,
  FilterX,
  Inbox,
  Loader2,
  MessageSquareReply,
  MessageSquareText,
  Package,
  RotateCcw,
  Search,
  Send,
  X,
} from 'lucide-react';
import type { ExporterRfq, NavPage } from '../types';
import { api } from '../lib/api';
import { formatDate } from '../lib/utils';
import { KpiCard } from '../components/ui/KpiCard';
import { Badge } from '../components/ui/Badge';
import { EmptyState, ErrorState } from '../components/ui/States';
import { RfqDetailDrawer, rfqStatusMeta } from '../components/rfqs/RfqDetailDrawer';

export function ExporterRfqsPage({
  onToast,
  onNavigate,
  onDataChanged,
}: {
  onToast: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
  onNavigate?: (page: NavPage) => void;
  onDataChanged?: () => void;
}) {
  const [items, setItems] = useState<ExporterRfq[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Toolbar filters
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [productFilter, setProductFilter] = useState('');
  const [destFilter, setDestFilter] = useState('');
  const [sortDir, setSortDir] = useState<'newest' | 'oldest'>('newest');

  const [selectedRfqId, setSelectedRfqId] = useState<number | null>(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get<{ items: ExporterRfq[] }>('/api/exporter/rfqs');
      setItems(res.items);
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to load buyer inquiries.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  // KPI summary computed strictly from the exporter's full real DB records
  const counts = useMemo(() => {
    let pending = 0;
    let quoted = 0;
    let responded = 0;
    let completed = 0;
    let unread = 0;
    for (const r of items) {
      if (r.status === 'Pending') pending += 1;
      else if (r.status === 'Quoted') quoted += 1;
      else if (r.status === 'Responded') responded += 1;
      else if (r.status === 'Closed') completed += 1;
      if (!r.exporter_read_at) unread += 1;
    }
    return { total: items.length, pending, quoted, responded, completed, unread };
  }, [items]);

  const productOptions = useMemo(
    () => Array.from(new Set(items.map((r) => r.product_name).filter(Boolean))).sort(),
    [items]
  );

  const destOptions = useMemo(
    () => Array.from(new Set(items.map((r) => r.destination_country).filter(Boolean))).sort(),
    [items]
  );

  const activeFilterCount = [
    q.trim() !== '',
    statusFilter !== '',
    productFilter !== '',
    destFilter !== '',
  ].filter(Boolean).length;
  const hasActiveFilters = activeFilterCount > 0;

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    const list = items.filter((r) => {
      if (statusFilter && r.status !== statusFilter) return false;
      if (productFilter && r.product_name !== productFilter) return false;
      if (destFilter && r.destination_country !== destFilter) return false;
      if (!query) return true;
      return (
        r.buyer_name.toLowerCase().includes(query) ||
        r.buyer_company_name.toLowerCase().includes(query) ||
        r.product_name.toLowerCase().includes(query) ||
        r.destination_country.toLowerCase().includes(query) ||
        r.buyer_country.toLowerCase().includes(query)
      );
    });
    return [...list].sort((a, b) => {
      const diff = Date.parse(a.created_at) - Date.parse(b.created_at);
      return sortDir === 'newest' ? -diff : diff;
    });
  }, [items, q, statusFilter, productFilter, destFilter, sortDir]);

  const resetFilters = () => {
    setQ('');
    setStatusFilter('');
    setProductFilter('');
    setDestFilter('');
    setSortDir('newest');
  };

  const selectCls =
    'h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none';

  return (
    <div className="space-y-5">
      {/* 1. Dashboard Summary (5 Responsive KPI Cards — real DB records) */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 xl:grid-cols-5">
        <KpiCard
          label="Total Inquiries"
          value={counts.total}
          subtext={counts.unread > 0 ? `${counts.unread} unread` : 'All read'}
          icon={<Inbox className="h-4.5 w-4.5" />}
          accent="indigo"
          onClick={() => setStatusFilter('')}
        />
        <KpiCard
          label="Pending Quotes"
          value={counts.pending}
          subtext="Awaiting exporter response"
          icon={<Clock className="h-4.5 w-4.5" />}
          accent="amber"
          onClick={() => setStatusFilter(statusFilter === 'Pending' ? '' : 'Pending')}
        />
        <KpiCard
          label="Quotes Sent"
          value={counts.quoted}
          subtext="Formal price quoted in-app"
          icon={<Send className="h-4.5 w-4.5" />}
          accent="emerald"
          onClick={() => setStatusFilter(statusFilter === 'Quoted' ? '' : 'Quoted')}
        />
        <KpiCard
          label="Buyer Responded"
          value={counts.responded}
          subtext="Status: Responded (active)"
          title="Counts RFQs in the existing Responded database status."
          icon={<MessageSquareReply className="h-4.5 w-4.5" />}
          accent="violet"
          onClick={() => setStatusFilter(statusFilter === 'Responded' ? '' : 'Responded')}
        />
        <KpiCard
          label="Completed"
          value={counts.completed}
          subtext="Closed / completed inquiries"
          title="Maps to the existing Closed RFQ status in the database."
          icon={<CheckCircle2 className="h-4.5 w-4.5" />}
          accent="blue"
          onClick={() => setStatusFilter(statusFilter === 'Closed' ? '' : 'Closed')}
        />
      </div>

      {/* 2. Inquiry Toolbar */}
      <div className="space-y-3 rounded-xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
          <div className="relative sm:col-span-2 lg:col-span-4">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search buyer, company, product, country..."
              className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pr-8 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
            />
            {q && (
              <button
                type="button"
                onClick={() => setQ('')}
                aria-label="Clear search"
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-200/70"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="lg:col-span-2">
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className={selectCls}
            >
              <option value="">All Statuses</option>
              <option value="Pending">Pending</option>
              <option value="Quoted">Quoted</option>
              <option value="Responded">Responded</option>
              <option value="Closed">Completed (Closed)</option>
              <option value="Declined">Declined</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              aria-label="Filter by product"
              value={productFilter}
              onChange={(e) => setProductFilter(e.target.value)}
              className={selectCls}
            >
              <option value="">All Products</option>
              {productOptions.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              aria-label="Filter by destination country"
              value={destFilter}
              onChange={(e) => setDestFilter(e.target.value)}
              className={selectCls}
            >
              <option value="">All Destinations</option>
              {destOptions.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-2">
            <select
              aria-label="Sort by date"
              value={sortDir}
              onChange={(e) => setSortDir(e.target.value as 'newest' | 'oldest')}
              className={selectCls}
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
            <button
              type="button"
              disabled={!hasActiveFilters && sortDir === 'newest'}
              onClick={resetFilters}
              title="Reset filters"
              aria-label="Reset filters"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Quick Status Pills + Result Count */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { value: '', label: 'All' },
                { value: 'Pending', label: 'Pending' },
                { value: 'Quoted', label: 'Quoted' },
                { value: 'Responded', label: 'Responded' },
                { value: 'Closed', label: 'Completed' },
              ] as const
            ).map((pill) => (
              <button
                key={pill.value || 'all'}
                type="button"
                onClick={() => setStatusFilter(pill.value)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                  statusFilter === pill.value
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>
          <div className="text-xs text-slate-500">
            Showing <strong className="font-semibold text-slate-800 tabular-nums">{filtered.length}</strong>{' '}
            of {items.length} inquir{items.length === 1 ? 'y' : 'ies'}
          </div>
        </div>
      </div>

      {/* 3. Inquiry Table / Loading / Error / Empty States */}
      {loading ? (
        <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="mb-3 flex items-center gap-2 text-xs font-medium text-slate-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
            Loading buyer inquiries...
          </div>
          <div className="space-y-2.5">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="grid animate-pulse grid-cols-6 gap-3 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-3"
              >
                <div className="h-3.5 w-5/6 rounded bg-slate-200" />
                <div className="h-3.5 w-3/4 rounded bg-slate-200" />
                <div className="h-3.5 w-2/3 rounded bg-slate-200" />
                <div className="h-3.5 w-1/2 rounded bg-slate-200" />
                <div className="h-5 w-20 rounded-full bg-slate-200" />
                <div className="ml-auto h-7 w-24 rounded-lg bg-slate-200" />
              </div>
            ))}
          </div>
        </div>
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<MessageSquareText className="h-6 w-6" />}
          title="No buyer inquiries received yet"
          description="How RFQs arrive: 1) Publish products in your Product Catalogue with pricing and MOQ. 2) Registered international buyers browse them in the Buyer Marketplace. 3) When a buyer clicks Request Quotation, their inquiry appears here with an instant notification."
          action={
            onNavigate ? (
              <button
                type="button"
                onClick={() => onNavigate('products')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700"
              >
                <Package className="h-3.5 w-3.5" />
                Go to Product Catalogue
              </button>
            ) : undefined
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<FilterX className="h-6 w-6" />}
          title="No inquiries match your filters"
          description="Try clearing your search query or adjusting the status, product, or destination filter."
          action={
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Filters
            </button>
          }
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1180px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                  <th className="px-4 py-3 whitespace-nowrap">Buyer &amp; Company</th>
                  <th className="px-3 py-3 whitespace-nowrap">Buyer Type</th>
                  <th className="px-3 py-3 whitespace-nowrap">Buyer Country</th>
                  <th className="px-3 py-3 whitespace-nowrap">Requested Product</th>
                  <th className="px-3 py-3 whitespace-nowrap">Quantity &amp; Unit</th>
                  <th className="px-3 py-3 whitespace-nowrap">Destination</th>
                  <th className="px-3 py-3 whitespace-nowrap">Delivery Timeline</th>
                  <th className="px-3 py-3 whitespace-nowrap">Received Date</th>
                  <th className="px-3 py-3 whitespace-nowrap">Status</th>
                  <th className="px-3 py-3 whitespace-nowrap">Quoted Price</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((r) => {
                  const unread = !r.exporter_read_at;
                  const meta = rfqStatusMeta(r.status);
                  return (
                    <tr
                      key={r.id}
                      className={`transition hover:bg-slate-50/80 ${
                        unread ? 'bg-indigo-50/30' : ''
                      }`}
                    >
                      <td className="px-4 py-3 align-middle">
                        <div className="flex items-start gap-2">
                          <span
                            title={unread ? 'Unread inquiry' : 'Read'}
                            className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                              unread ? 'bg-indigo-600' : 'bg-transparent'
                            }`}
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`truncate text-slate-900 ${
                                  unread ? 'font-bold' : 'font-semibold'
                                }`}
                              >
                                {r.buyer_company_name}
                              </span>
                              {unread && (
                                <Badge variant="indigo" className="px-1.5 py-0 text-[9px]">
                                  New
                                </Badge>
                              )}
                            </div>
                            <div className="truncate text-[11px] text-slate-500">
                              {r.buyer_name}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 align-middle whitespace-nowrap">
                        <Badge variant="slate">{r.buyer_type || '—'}</Badge>
                      </td>
                      <td className="px-3 py-3 align-middle whitespace-nowrap text-slate-700">
                        {r.buyer_country || '—'}
                      </td>
                      <td className="px-3 py-3 align-middle">
                        <div className="max-w-[180px] truncate font-medium text-slate-800">
                          {r.product_name}
                        </div>
                        <div className="text-[10px] text-slate-400">{r.product_category}</div>
                      </td>
                      <td className="px-3 py-3 align-middle whitespace-nowrap font-medium text-slate-800 tabular-nums">
                        {r.quantity.toLocaleString()} {r.quantity_unit}
                      </td>
                      <td className="px-3 py-3 align-middle whitespace-nowrap text-slate-700">
                        {r.destination_country}
                      </td>
                      <td className="px-3 py-3 align-middle whitespace-nowrap text-slate-600">
                        {r.expected_delivery_timeline || <span className="text-slate-400">—</span>}
                      </td>
                      <td className="px-3 py-3 align-middle whitespace-nowrap text-slate-500">
                        {formatDate(r.created_at)}
                      </td>
                      <td className="px-3 py-3 align-middle whitespace-nowrap">
                        <Badge variant={meta.variant} dot>
                          {meta.label}
                        </Badge>
                      </td>
                      <td className="px-3 py-3 align-middle whitespace-nowrap tabular-nums">
                        {r.quoted_unit_price !== null && r.quoted_unit_price !== undefined ? (
                          <span className="font-semibold text-emerald-700">
                            {r.quoted_currency} {Number(r.quoted_unit_price).toFixed(2)}
                            <span className="font-normal text-slate-400">
                              /{r.quoted_price_unit || 'unit'}
                            </span>
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right align-middle whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedRfqId(r.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-indigo-700"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          View Details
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

      {/* 4. Inquiry Details Drawer */}
      <RfqDetailDrawer
        rfqId={selectedRfqId}
        onClose={() => setSelectedRfqId(null)}
        onSaved={async () => {
          await load();
          onDataChanged?.();
        }}
        onMarkedRead={(id, readAt) => {
          setItems((prev) =>
            prev.map((item) => (item.id === id ? { ...item, exporter_read_at: readAt } : item))
          );
          onDataChanged?.();
        }}
        onNavigate={onNavigate}
        onToast={onToast}
      />
    </div>
  );
}
