import { useEffect, useState } from 'react';
import {
  Building2,
  ExternalLink,
  FileText,
  Heart,
  MapPin,
  Package,
  RotateCcw,
  Search,
  Send,
  Store,
} from 'lucide-react';
import {
  CURRENCIES,
  PRODUCT_AVAILABILITIES,
  type Currency,
  type MarketplaceProduct,
  type PublicExporterProfile,
} from '../../types';
import { api, buildQuery } from '../../lib/api';
import { formatBytes, formatLocation, safeHttpUrl } from '../../lib/utils';
import { Badge } from '../../components/ui/Badge';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States';
import { Modal } from '../../components/ui/Modal';

export function BuyerMarketplacePage({
  onToast,
  onDataChanged,
}: {
  onToast: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
  onDataChanged: () => void;
}) {
  const [products, setProducts] = useState<MarketplaceProduct[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [origins, setOrigins] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [origin, setOrigin] = useState('');
  const [availability, setAvailability] = useState('');
  const [favouritesOnly, setFavouritesOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Modals
  const [detail, setDetail] = useState<MarketplaceProduct | null>(null);
  const [activeImgIdx, setActiveImgIdx] = useState(0);
  const [exporterModal, setExporterModal] = useState<{
    exporter: PublicExporterProfile;
    products: Array<{ id: number; name: string; category: string; price: number; currency: string; moq: number; moq_unit: string }>;
  } | null>(null);

  // RFQ modal
  const [rfqProduct, setRfqProduct] = useState<MarketplaceProduct | null>(null);
  const [rfqQty, setRfqQty] = useState('');
  const [rfqCountry, setRfqCountry] = useState('United States');
  const [rfqCurrency, setRfqCurrency] = useState<Currency>('USD');
  const [rfqTimeline, setRfqTimeline] = useState('');
  const [rfqMessage, setRfqMessage] = useState('');
  const [submittingRfq, setSubmittingRfq] = useState(false);

  const loadFacets = async () => {
    try {
      const res = await api.get<{ categories: string[]; origins: string[] }>('/api/marketplace/facets');
      setCategories(res.categories);
      setOrigins(res.origins);
    } catch {
      // non-fatal
    }
  };

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const qs = buildQuery({
        q,
        category,
        country_of_origin: origin,
        availability,
        favourites_only: favouritesOnly ? 'true' : '',
      });
      const res = await api.get<{ items: MarketplaceProduct[] }>(`/api/marketplace/products${qs}`);
      setProducts(res.items);
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to load marketplace products.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFacets();
  }, []);

  useEffect(() => {
    const t = setTimeout(load, 150);
    return () => clearTimeout(t);
  }, [q, category, origin, availability, favouritesOnly]);

  const toggleFavourite = async (p: MarketplaceProduct, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    try {
      if (p.is_favourite) {
        await api.delete(`/api/marketplace/favourites/${p.id}`);
        onToast('info', 'Removed from saved favourites.');
      } else {
        await api.post(`/api/marketplace/favourites/${p.id}`);
        onToast('success', 'Saved to favourites.');
      }
      setProducts((prev) =>
        prev
          .map((item) => (item.id === p.id ? { ...item, is_favourite: !p.is_favourite } : item))
          .filter((item) => (!favouritesOnly ? true : item.is_favourite))
      );
      if (detail?.id === p.id) {
        setDetail({ ...detail, is_favourite: !p.is_favourite });
      }
      onDataChanged();
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Could not update favourite.');
    }
  };

  const openExporterProfile = async (exporterId: number) => {
    try {
      const res = await api.get<{
        exporter: PublicExporterProfile;
        products: Array<{ id: number; name: string; category: string; price: number; currency: string; moq: number; moq_unit: string }>;
      }>(`/api/marketplace/exporters/${exporterId}`);
      setExporterModal(res);
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Failed to load exporter profile.');
    }
  };

  const openRfqModal = (p: MarketplaceProduct) => {
    setRfqProduct(p);
    setRfqQty(String(p.moq));
    setRfqCurrency(p.currency);
    setRfqTimeline('4–6 weeks');
    setRfqMessage('');
  };

  const submitRfq = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rfqProduct) return;
    setSubmittingRfq(true);
    try {
      await api.post('/api/buyer/rfqs', {
        product_id: rfqProduct.id,
        quantity: Number(rfqQty),
        destination_country: rfqCountry.trim(),
        preferred_currency: rfqCurrency,
        expected_delivery_timeline: rfqTimeline.trim(),
        message: rfqMessage.trim(),
      });
      onToast('success', `RFQ submitted to ${rfqProduct.exporter.company_name}.`);
      setRfqProduct(null);
      setDetail(null);
      onDataChanged();
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Failed to submit RFQ.');
    } finally {
      setSubmittingRfq(false);
    }
  };

  const resetFilters = () => {
    setQ('');
    setCategory('');
    setOrigin('');
    setAvailability('');
    setFavouritesOnly(false);
  };

  return (
    <div className="space-y-5">
      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200/80 bg-white p-4">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search products, materials, or exporter company..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-xs text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
          />
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700"
        >
          <option value="">All Categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          value={origin}
          onChange={(e) => setOrigin(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700"
        >
          <option value="">All Origins</option>
          {origins.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
        <select
          value={availability}
          onChange={(e) => setAvailability(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700"
        >
          <option value="">Availability</option>
          {PRODUCT_AVAILABILITIES.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => setFavouritesOnly((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition ${
            favouritesOnly
              ? 'border-rose-300 bg-rose-50 text-rose-700'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Heart className={`h-3.5 w-3.5 ${favouritesOnly ? 'fill-rose-500 text-rose-500' : ''}`} />
          Saved Only
        </button>
        <button
          type="button"
          onClick={resetFilters}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-2 text-xs text-slate-600 hover:bg-slate-50"
          title="Reset filters"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>

      {loading ? (
        <LoadingState message="Loading published marketplace products..." />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : products.length === 0 ? (
        <EmptyState
          icon={<Store className="h-6 w-6" />}
          title={favouritesOnly ? 'No saved products yet' : 'No published products available'}
          description={
            favouritesOnly
              ? 'Click the heart icon on any product in the marketplace to save it here.'
              : q || category || origin || availability
                ? 'Try clearing your search or filters.'
                : 'No exporters have published products to the marketplace yet. ExportSphere does not display fake product listings.'
          }
          action={
            q || category || origin || availability || favouritesOnly ? (
              <button
                type="button"
                onClick={resetFilters}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Clear Filters
              </button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="text-xs text-slate-500">
            Showing <strong className="font-semibold text-slate-900 tabular-nums">{products.length}</strong>{' '}
            published product{products.length === 1 ? '' : 's'}
            {favouritesOnly ? ' (saved only)' : ''}
          </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {products.map((p) => (
            <div
              key={p.id}
              onClick={() => {
                setDetail(p);
                setActiveImgIdx(0);
              }}
              className="group flex cursor-pointer flex-col overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition duration-150 hover:-translate-y-0.5 hover:border-blue-300/80 hover:shadow-md hover:shadow-slate-200/60"
            >
              <div className="relative h-48 w-full overflow-hidden bg-slate-100">
                {p.images[0] ? (
                  <img
                    src={p.images[0].url}
                    alt={p.name}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="flex h-full flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-slate-50 text-slate-300">
                    <Package className="h-10 w-10" />
                    <span className="mt-1.5 text-[10px] font-medium text-slate-400">No photo provided</span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={(e) => toggleFavourite(p, e)}
                  className="absolute top-3 right-3 rounded-full bg-white/95 p-2 shadow-sm transition hover:scale-105"
                  aria-label={p.is_favourite ? 'Remove from favourites' : 'Save to favourites'}
                >
                  <Heart
                    className={`h-4 w-4 ${
                      p.is_favourite ? 'fill-rose-500 text-rose-500' : 'text-slate-400'
                    }`}
                  />
                </button>
                <div className="absolute bottom-3 left-3">
                  <Badge variant="slate" className="bg-white/95">
                    {p.availability}
                  </Badge>
                </div>
              </div>
              <div className="flex flex-1 flex-col p-4">
                <div className="text-[11px] font-medium text-blue-600">{p.category}</div>
                <h3 className="mt-0.5 line-clamp-1 text-sm font-semibold text-slate-900">
                  {p.name}
                </h3>
                <p className="mt-1 line-clamp-2 flex-1 text-xs leading-relaxed text-slate-600">
                  {p.description}
                </p>

                <div className="mt-3 flex items-baseline justify-between border-t border-slate-100 pt-3">
                  <div className="text-base font-bold text-slate-900 tabular-nums">
                    {p.currency} {p.price.toFixed(2)}
                    <span className="ml-1 text-[11px] font-normal text-slate-400">/ unit</span>
                  </div>
                  <div className="text-xs text-slate-600 tabular-nums">
                    MOQ: {p.moq} {p.moq_unit}
                  </div>
                </div>

                <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500">
                  <span className="truncate font-medium text-slate-700">
                    {p.exporter.company_name}
                  </span>
                  <span className="shrink-0">{p.country_of_origin}</span>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px]">
                  <span className="font-mono text-[10px] text-slate-400">
                    {p.hs_code ? `HS ${p.hs_code}` : 'Published listing'}
                  </span>
                  <span className="font-semibold text-blue-600 group-hover:underline">
                    View &amp; Request Quote →
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
        </>
      )}

      {/* Product Detail Modal */}
      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail?.name || 'Product Details'}
        subtitle={detail ? `${detail.category} · Origin: ${detail.country_of_origin}` : ''}
        size="xl"
        footer={
          detail && (
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => toggleFavourite(detail)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Heart
                  className={`h-4 w-4 ${
                    detail.is_favourite ? 'fill-rose-500 text-rose-500' : 'text-slate-400'
                  }`}
                />
                {detail.is_favourite ? 'Saved' : 'Save to Favourites'}
              </button>
              <button
                type="button"
                onClick={() => openRfqModal(detail)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Send className="h-3.5 w-3.5" />
                Request Quotation (RFQ)
              </button>
            </div>
          )
        }
      >
        {detail && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-5 space-y-2.5">
              <div className="aspect-square overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                {detail.images[activeImgIdx] ? (
                  <img
                    src={detail.images[activeImgIdx].url}
                    alt={detail.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-slate-300">
                    <Package className="h-14 w-14" />
                  </div>
                )}
              </div>
              {detail.images.length > 1 && (
                <div className="flex gap-2 overflow-x-auto">
                  {detail.images.map((img, i) => (
                    <button
                      key={img.id}
                      type="button"
                      onClick={() => setActiveImgIdx(i)}
                      className={`h-14 w-14 shrink-0 overflow-hidden rounded-lg border-2 ${
                        i === activeImgIdx ? 'border-blue-600' : 'border-slate-200'
                      }`}
                    >
                      <img src={img.url} alt="" className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-4 lg:col-span-7">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="blue">{detail.category}</Badge>
                <Badge variant="emerald">{detail.availability}</Badge>
                {detail.hs_code && (
                  <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700">
                    HS {detail.hs_code}
                  </span>
                )}
              </div>
              <div>
                <div className="text-2xl font-bold text-slate-900 tabular-nums">
                  {detail.currency} {detail.price.toFixed(2)}{' '}
                  <span className="text-sm font-normal text-slate-500">/ unit</span>
                </div>
                {detail.price_range && (
                  <p className="mt-0.5 text-xs font-medium text-slate-600">
                    Volume range: {detail.price_range}
                  </p>
                )}
              </div>
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                {detail.description}
              </p>

              <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                <div>
                  <span className="text-slate-400">Minimum Order Qty</span>
                  <div className="font-semibold text-slate-900">
                    {detail.moq} {detail.moq_unit}
                  </div>
                </div>
                <div>
                  <span className="text-slate-400">Production Capacity</span>
                  <div className="font-semibold text-slate-900">
                    {detail.production_capacity
                      ? detail.capacity_unit &&
                        !detail.production_capacity
                          .toLowerCase()
                          .includes(detail.capacity_unit.toLowerCase())
                        ? `${detail.production_capacity} ${detail.capacity_unit}`
                        : detail.production_capacity
                      : 'On request'}
                  </div>
                </div>
                <div>
                  <span className="text-slate-400">Country of Origin</span>
                  <div className="font-semibold text-slate-900">{detail.country_of_origin}</div>
                </div>
                {detail.lead_time && (
                  <div>
                    <span className="text-slate-400">Estimated Lead Time</span>
                    <div className="font-semibold text-slate-900">{detail.lead_time}</div>
                  </div>
                )}
                {detail.payment_terms && (
                  <div className="col-span-2">
                    <span className="text-slate-400">Payment Terms</span>
                    <div className="font-semibold text-slate-900">{detail.payment_terms}</div>
                  </div>
                )}
                <div className={detail.lead_time ? 'col-span-2' : ''}>
                  <span className="text-slate-400">Catalogue / Spec Sheet</span>
                  <div>
                    {detail.catalogue_url ? (
                      <a
                        href={detail.catalogue_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        {detail.catalogue_original_name || 'View PDF'}
                        {detail.catalogue_size > 0 && (
                          <span className="font-normal text-slate-400">
                            ({formatBytes(detail.catalogue_size)})
                          </span>
                        )}
                      </a>
                    ) : (
                      <span className="text-slate-500">Not attached</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                    <Building2 className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-slate-900">
                      {detail.exporter.company_name}
                    </div>
                    <div className="flex items-center gap-1 text-xs text-slate-500">
                      <MapPin className="h-3 w-3" />
                      {formatLocation(
                        detail.exporter.city,
                        detail.exporter.state,
                        detail.exporter.country
                      )}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => openExporterProfile(detail.exporter.id)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  View Exporter Profile
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Exporter Public Profile Modal */}
      <Modal
        open={Boolean(exporterModal)}
        onClose={() => setExporterModal(null)}
        title={exporterModal?.exporter.company_name || 'Exporter Profile'}
        subtitle={
          exporterModal
            ? formatLocation(
                exporterModal.exporter.city,
                exporterModal.exporter.state,
                exporterModal.exporter.country
              )
            : ''
        }
      >
        {exporterModal && (
          <div className="space-y-4 text-sm">
            {exporterModal.exporter.export_bio && (
              <p className="whitespace-pre-wrap leading-relaxed text-slate-700">
                {exporterModal.exporter.export_bio}
              </p>
            )}
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs sm:grid-cols-2">
              <div>
                <span className="text-slate-400">Product Categories</span>
                <div className="font-medium text-slate-900">
                  {exporterModal.exporter.product_categories || '—'}
                </div>
              </div>
              <div>
                <span className="text-slate-400">IEC Code</span>
                <div className="font-medium text-slate-900">
                  {exporterModal.exporter.iec_code || 'Not provided'}
                </div>
              </div>
              {safeHttpUrl(exporterModal.exporter.website) && (
                <div className="sm:col-span-2">
                  <span className="text-slate-400">Website</span>
                  <div>
                    <a
                      href={safeHttpUrl(exporterModal.exporter.website)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                    >
                      {exporterModal.exporter.website}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              )}
            </div>
            <div>
              <h4 className="text-xs font-semibold text-slate-700 uppercase">
                Published Products ({exporterModal.products.length})
              </h4>
              <div className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
                {exporterModal.products.map((ep) => (
                  <div key={ep.id} className="flex items-center justify-between px-3 py-2 text-xs">
                    <div>
                      <div className="font-medium text-slate-900">{ep.name}</div>
                      <div className="text-[10px] text-slate-400">{ep.category}</div>
                    </div>
                    <div className="text-right tabular-nums">
                      <div className="font-semibold text-slate-900">
                        {ep.currency} {ep.price.toFixed(2)}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        MOQ {ep.moq} {ep.moq_unit}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Request for Quotation Modal */}
      <Modal
        open={Boolean(rfqProduct)}
        onClose={() => setRfqProduct(null)}
        title="Submit Request for Quotation"
        subtitle={
          rfqProduct
            ? `To ${rfqProduct.exporter.company_name} for ${rfqProduct.name}`
            : ''
        }
        footer={
          <>
            <button
              type="button"
              onClick={() => setRfqProduct(null)}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="rfq-submit-form"
              disabled={submittingRfq}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              <Send className="h-3.5 w-3.5" />
              {submittingRfq ? 'Submitting...' : 'Submit RFQ'}
            </button>
          </>
        }
      >
        <form id="rfq-submit-form" onSubmit={submitRfq} className="space-y-4 text-sm">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-medium text-slate-700">
                Required Quantity ({rfqProduct?.moq_unit || 'units'}) *
              </label>
              <input
                type="number"
                min="1"
                required
                value={rfqQty}
                onChange={(e) => setRfqQty(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Preferred Currency *</label>
              <select
                value={rfqCurrency}
                onChange={(e) => setRfqCurrency(e.target.value as Currency)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Destination Country *</label>
              <input
                type="text"
                required
                value={rfqCountry}
                onChange={(e) => setRfqCountry(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Expected Delivery Timeline</label>
              <input
                type="text"
                value={rfqTimeline}
                onChange={(e) => setRfqTimeline(e.target.value)}
                placeholder="e.g. 4–6 weeks"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Inquiry Message *</label>
            <textarea
              rows={4}
              required
              value={rfqMessage}
              onChange={(e) => setRfqMessage(e.target.value)}
              placeholder="Include customization, packaging, port of destination, or sample requests..."
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
