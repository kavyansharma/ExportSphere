import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Compass,
  Eye,
  EyeOff,
  FileEdit,
  FileText,
  Globe2,
  Image as ImageIcon,
  MapPin,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import {
  PRODUCT_AVAILABILITIES,
  PRODUCT_CATEGORIES,
  type ExporterProduct,
  type ExporterProfile,
  type ProductStatus,
} from '../types';
import { api } from '../lib/api';
import { Badge } from '../components/ui/Badge';
import { KpiCard } from '../components/ui/KpiCard';
import { EmptyState, ErrorState } from '../components/ui/States';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { ProductFormModal } from '../components/products/ProductFormModal';
import { ProductPreviewModal } from '../components/products/ProductPreviewModal';

type SortOption = 'newest' | 'oldest' | 'price_asc' | 'price_desc' | 'name_asc';

function statusVariant(s: ProductStatus) {
  return s === 'published' ? 'emerald' : s === 'archived' ? 'slate' : 'amber';
}

function CatalogueSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-2xs"
        >
          <div className="h-44 animate-pulse bg-slate-100" />
          <div className="space-y-3 p-4">
            <div className="h-3 w-24 animate-pulse rounded bg-slate-100" />
            <div className="h-4 w-3/4 animate-pulse rounded bg-slate-100" />
            <div className="h-3 w-full animate-pulse rounded bg-slate-100" />
            <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-3">
              <div className="h-8 animate-pulse rounded bg-slate-100" />
              <div className="h-8 animate-pulse rounded bg-slate-100" />
            </div>
            <div className="h-8 animate-pulse rounded bg-slate-100" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ExporterProductsPage({
  onToast,
  onFindBuyers,
}: {
  onToast: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
  onFindBuyers?: (product: { id: number; name: string; category: string; hs_code?: string }) => void;
}) {
  const [allProducts, setAllProducts] = useState<ExporterProduct[]>([]);
  const [profile, setProfile] = useState<ExporterProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters & sorting (applied client-side on full exporter catalogue so KPIs stay accurate)
  const [q, setQ] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [availabilityFilter, setAvailabilityFilter] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('newest');

  // Modals & row action states
  const [formOpen, setFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ExporterProduct | null>(null);
  const [previewProduct, setPreviewProduct] = useState<ExporterProduct | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExporterProduct | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [statusBusyId, setStatusBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get<{ items: ExporterProduct[] }>('/api/exporter/products');
      setAllProducts(res.items || []);
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to load products.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    api
      .get<{ profile: ExporterProfile }>('/api/exporter/profile')
      .then((res) => setProfile(res.profile))
      .catch(() => {
        // Preview gracefully uses a fallback company label if profile fails to load
      });
  }, [load]);

  const kpis = useMemo(() => {
    let published = 0;
    let draft = 0;
    let archived = 0;
    for (const p of allProducts) {
      if (p.status === 'published') published += 1;
      else if (p.status === 'draft') draft += 1;
      else if (p.status === 'archived') archived += 1;
    }
    return { total: allProducts.length, published, draft, archived };
  }, [allProducts]);

  const categoryOptions = useMemo(() => {
    const set = new Set<string>(PRODUCT_CATEGORIES);
    for (const p of allProducts) {
      if (p.category) set.add(p.category);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [allProducts]);

  const filteredProducts = useMemo(() => {
    const query = q.trim().toLowerCase();
    const list = allProducts.filter((p) => {
      if (statusFilter && p.status !== statusFilter) return false;
      if (categoryFilter && p.category.toLowerCase() !== categoryFilter.toLowerCase()) return false;
      if (availabilityFilter && p.availability !== availabilityFilter) return false;
      if (query) {
        const hay = `${p.name} ${p.description} ${p.category} ${p.hs_code || ''}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === 'newest') {
        const diff = new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
        return diff !== 0 ? diff : b.id - a.id;
      }
      if (sortBy === 'oldest') {
        const diff = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
        return diff !== 0 ? diff : a.id - b.id;
      }
      if (sortBy === 'price_asc') return a.price - b.price;
      if (sortBy === 'price_desc') return b.price - a.price;
      return a.name.localeCompare(b.name);
    });
    return sorted;
  }, [allProducts, q, statusFilter, categoryFilter, availabilityFilter, sortBy]);

  const hasActiveFilters = Boolean(
    q.trim() || categoryFilter || statusFilter || availabilityFilter
  );

  const resetFilters = () => {
    setQ('');
    setCategoryFilter('');
    setStatusFilter('');
    setAvailabilityFilter('');
    setSortBy('newest');
  };

  const openCreate = () => {
    setEditingProduct(null);
    setFormOpen(true);
  };

  const openEdit = (p: ExporterProduct) => {
    setEditingProduct(p);
    setFormOpen(true);
  };

  const handleSaved = async (saved: ExporterProduct) => {
    setEditingProduct(saved);
    if (previewProduct && previewProduct.id === saved.id) {
      setPreviewProduct(saved);
    }
    await load();
  };

  const changeStatus = async (p: ExporterProduct, status: ProductStatus) => {
    setStatusBusyId(p.id);
    try {
      await api.patch(`/api/exporter/products/${p.id}/status`, { status });
      onToast(
        'success',
        status === 'published'
          ? `"${p.name}" is now published and visible in the Buyer Marketplace.`
          : `"${p.name}" moved to ${status} and hidden from the Buyer Marketplace.`
      );
      await load();
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Status update failed.');
    } finally {
      setStatusBusyId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/api/exporter/products/${deleteTarget.id}`);
      onToast('success', `Deleted "${deleteTarget.name}".`);
      setDeleteTarget(null);
      await load();
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Delete failed.');
    } finally {
      setDeleting(false);
    }
  };

  const selectCls =
    'h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none';

  return (
    <div className="space-y-5">
      {/* 1. KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total Products"
          value={loading && allProducts.length === 0 ? '—' : kpis.total}
          subtext="All products in your private export catalogue"
          icon={<Package className="h-4.5 w-4.5" />}
          accent="indigo"
          onClick={() => setStatusFilter('')}
          title="Show all products"
        />
        <KpiCard
          label="Published Products"
          value={loading && allProducts.length === 0 ? '—' : kpis.published}
          subtext="Live and visible to buyers in Marketplace"
          icon={<Globe2 className="h-4.5 w-4.5" />}
          accent="emerald"
          onClick={() => setStatusFilter((prev) => (prev === 'published' ? '' : 'published'))}
          title="Filter by published products"
        />
        <KpiCard
          label="Draft Products"
          value={loading && allProducts.length === 0 ? '—' : kpis.draft}
          subtext="Hidden from buyers until published"
          icon={<FileEdit className="h-4.5 w-4.5" />}
          accent="amber"
          onClick={() => setStatusFilter((prev) => (prev === 'draft' ? '' : 'draft'))}
          title="Filter by draft products"
        />
        <KpiCard
          label="Archived Products"
          value={loading && allProducts.length === 0 ? '—' : kpis.archived}
          subtext="Hidden from buyers; RFQ history preserved"
          icon={<Archive className="h-4.5 w-4.5" />}
          accent="blue"
          onClick={() => setStatusFilter((prev) => (prev === 'archived' ? '' : 'archived'))}
          title="Filter by archived products"
        />
      </div>

      {/* 2. Filter, Sort & Action Toolbar */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="grid flex-1 grid-cols-1 gap-2.5 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center">
            <div className="relative sm:col-span-2 lg:min-w-[220px] lg:max-w-xs lg:flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search name, description, HS code..."
                className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
              />
            </div>

            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className={selectCls}
            >
              <option value="">All Categories</option>
              {categoryOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by publication status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className={selectCls}
            >
              <option value="">All Statuses</option>
              <option value="published">Published (Live)</option>
              <option value="draft">Draft (Hidden)</option>
              <option value="archived">Archived (Hidden)</option>
            </select>

            <select
              aria-label="Filter by availability"
              value={availabilityFilter}
              onChange={(e) => setAvailabilityFilter(e.target.value)}
              className={selectCls}
            >
              <option value="">All Availability</option>
              {PRODUCT_AVAILABILITIES.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>

            <select
              aria-label="Sort products"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className={selectCls}
            >
              <option value="newest">Sort: Newest</option>
              <option value="oldest">Sort: Oldest</option>
              <option value="price_asc">Sort: Price (Low to High)</option>
              <option value="price_desc">Sort: Price (High to Low)</option>
              <option value="name_asc">Sort: Name (A–Z)</option>
            </select>

            {(hasActiveFilters || sortBy !== 'newest') && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={openCreate}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Add Product
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
          <span>
            Showing{' '}
            <strong className="font-semibold text-slate-900 tabular-nums">
              {filteredProducts.length}
            </strong>{' '}
            of{' '}
            <strong className="font-semibold text-slate-900 tabular-nums">
              {allProducts.length}
            </strong>{' '}
            product{allProducts.length === 1 ? '' : 's'}
            {statusFilter && (
              <span className="ml-1.5 rounded bg-indigo-50 px-1.5 py-0.5 font-medium text-indigo-700 capitalize">
                Status: {statusFilter}
              </span>
            )}
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-500">
            <Globe2 className="h-3.5 w-3.5 text-emerald-600" />
            Only <strong className="font-medium text-slate-700">Published</strong> products are visible to buyers in the Buyer Marketplace.
          </span>
        </div>
      </div>

      {/* 3. Product Grid / States */}
      {loading ? (
        <CatalogueSkeleton />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : allProducts.length === 0 ? (
        <EmptyState
          icon={<Package className="h-6 w-6" />}
          title="No products in your catalogue yet"
          description="Add your export products with pricing, MOQ, images, and a PDF spec sheet. Publish a product to make it visible to buyers in the ExportSphere Marketplace."
          action={
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              Create First Product
            </button>
          }
        />
      ) : filteredProducts.length === 0 ? (
        <EmptyState
          icon={<Search className="h-6 w-6" />}
          title="No products match your filters"
          description="Try clearing your search term or selecting a different category, publication status, or availability."
          action={
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Clear Filters
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredProducts.map((p) => {
            const isPublished = p.status === 'published';
            const isBusy = statusBusyId === p.id;
            return (
              <article
                key={p.id}
                className="group flex flex-col overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition duration-150 hover:border-indigo-300/80 hover:shadow-md hover:shadow-slate-200/60"
              >
                {/* Cover image / placeholder */}
                <div
                  onClick={() => setPreviewProduct(p)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setPreviewProduct(p);
                    }
                  }}
                  title="Click to preview marketplace listing"
                  className="relative h-44 w-full cursor-pointer overflow-hidden bg-slate-100"
                >
                  {p.images[0] ? (
                    <img
                      src={p.images[0].url}
                      alt={p.name}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex h-full flex-col items-center justify-center bg-gradient-to-br from-slate-100 via-slate-50 to-indigo-50/40 text-slate-300">
                      <Package className="h-10 w-10" />
                      <span className="mt-1.5 text-[11px] font-medium text-slate-400">
                        No image uploaded
                      </span>
                    </div>
                  )}

                  {/* Top-left badges */}
                  <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
                    <Badge variant={statusVariant(p.status)} dot className="capitalize shadow-2xs">
                      {p.status}
                    </Badge>
                    <Badge variant="slate" className="bg-white/95 shadow-2xs">
                      {p.availability}
                    </Badge>
                  </div>

                  {/* Bottom-left marketplace visibility indicator */}
                  <div className="absolute bottom-2.5 left-3">
                    {isPublished ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600/95 px-2.5 py-0.5 text-[10px] font-semibold text-white shadow-sm">
                        <Globe2 className="h-3 w-3" />
                        Visible in Marketplace
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-800/85 px-2.5 py-0.5 text-[10px] font-medium text-white shadow-sm">
                        <EyeOff className="h-3 w-3" />
                        Hidden ({p.status === 'draft' ? 'Draft' : 'Archived'})
                      </span>
                    )}
                  </div>

                  {/* Bottom-right image count */}
                  {p.images.length > 0 && (
                    <div className="absolute right-3 bottom-2.5">
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-900/70 px-2 py-0.5 text-[10px] font-medium text-white">
                        <ImageIcon className="h-3 w-3" />
                        {p.images.length}
                      </span>
                    </div>
                  )}
                </div>

                {/* Body */}
                <div className="flex flex-1 flex-col p-4">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-[11px] font-semibold text-indigo-600">{p.category}</span>
                    {p.hs_code && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                        HS {p.hs_code}
                      </span>
                    )}
                  </div>

                  <h3 className="mt-1 line-clamp-1 text-sm font-semibold text-slate-900">
                    {p.name}
                  </h3>
                  <p className="mt-1 line-clamp-2 flex-1 text-xs leading-relaxed text-slate-600">
                    {p.description}
                  </p>

                  {/* Price & MOQ */}
                  <div className="mt-3 grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 text-xs">
                    <div className="min-w-0">
                      <span className="text-[10px] font-medium text-slate-400 uppercase">
                        Unit Price
                      </span>
                      <div className="truncate font-bold text-slate-900 tabular-nums">
                        {p.currency} {p.price.toFixed(2)}
                      </div>
                      {p.price_range && (
                        <div className="truncate text-[10px] text-slate-500" title={p.price_range}>
                          {p.price_range}
                        </div>
                      )}
                    </div>
                    <div className="min-w-0">
                      <span className="text-[10px] font-medium text-slate-400 uppercase">MOQ</span>
                      <div className="truncate font-semibold text-slate-900 tabular-nums">
                        {p.moq} {p.moq_unit}
                      </div>
                      {p.lead_time && (
                        <div className="truncate text-[10px] text-slate-500" title={p.lead_time}>
                          Lead: {p.lead_time}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Origin & Media metadata */}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3 text-slate-400" />
                      {p.country_of_origin}
                    </span>
                    <div className="flex items-center gap-2.5">
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <ImageIcon className="h-3 w-3 text-slate-400" />
                        {p.images.length} {p.images.length === 1 ? 'img' : 'imgs'}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 ${
                          p.catalogue_url ? 'font-medium text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        <FileText className="h-3 w-3" />
                        {p.catalogue_url ? 'PDF attached' : 'No PDF'}
                      </span>
                    </div>
                  </div>

                  {Boolean(p.inquiry_count && p.inquiry_count > 0) && (
                    <div className="mt-2 text-[11px] font-medium text-indigo-700">
                      {p.inquiry_count} buyer RFQ{p.inquiry_count === 1 ? '' : 's'} linked
                    </div>
                  )}

                  {/* Actions */}
                  <div className="mt-3.5 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      onClick={() => openEdit(p)}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewProduct(p)}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Preview
                    </button>
                    {isPublished ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => changeStatus(p, 'archived')}
                        className="inline-flex items-center justify-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                        title="Archive and hide from Buyer Marketplace"
                      >
                        <Archive className="h-3.5 w-3.5" />
                        Archive
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => changeStatus(p, 'published')}
                        className="inline-flex items-center justify-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                        title="Publish to Buyer Marketplace"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Publish
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(p)}
                      className="inline-flex items-center justify-center rounded-lg border border-rose-200 bg-white p-1.5 text-rose-600 hover:bg-rose-50"
                      title="Delete product"
                      aria-label={`Delete ${p.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {onFindBuyers && (
                    <button
                      type="button"
                      onClick={() =>
                        onFindBuyers({
                          id: p.id,
                          name: p.name,
                          category: p.category,
                          hs_code: p.hs_code,
                        })
                      }
                      className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
                    >
                      <Compass className="h-3.5 w-3.5" />
                      Find Buyers for This Product
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Add / Edit Product Modal */}
      <ProductFormModal
        open={formOpen}
        product={editingProduct}
        onClose={() => setFormOpen(false)}
        onSaved={handleSaved}
        onPreview={(p) => setPreviewProduct(p)}
        onToast={onToast}
      />

      {/* Buyer Marketplace Preview Modal */}
      <ProductPreviewModal
        product={previewProduct}
        profile={profile}
        onClose={() => setPreviewProduct(null)}
        onEdit={openEdit}
      />

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        loading={deleting}
        title="Delete product?"
        message={
          deleteTarget
            ? `Are you sure you want to permanently delete "${deleteTarget.name}" along with its uploaded images and PDF catalogue? This cannot be undone.`
            : ''
        }
        confirmLabel="Delete Product"
        danger
      />
    </div>
  );
}
