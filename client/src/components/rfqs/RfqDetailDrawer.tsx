import { useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  ExternalLink,
  Eye,
  Info,
  Mail,
  MapPin,
  Package,
  Phone,
  X,
} from 'lucide-react';
import {
  CURRENCIES,
  type Currency,
  type ExporterRfq,
  type NavPage,
  type RfqStatus,
} from '../../types';
import { api } from '../../lib/api';
import { formatDateTime, formatLocation, safeHttpUrl } from '../../lib/utils';
import { Badge, type BadgeVariant } from '../ui/Badge';
import { ErrorState, LoadingState } from '../ui/States';

const PRICE_UNITS = ['piece', 'unit', 'set', 'pair', 'kg', 'carton', 'dozen', 'meter'];

export function rfqStatusMeta(s: RfqStatus | string): {
  label: string;
  variant: BadgeVariant;
  dot: string;
} {
  switch (s) {
    case 'Quoted':
      return { label: 'Quoted', variant: 'emerald', dot: 'bg-emerald-500' };
    case 'Responded':
      return { label: 'Responded', variant: 'indigo', dot: 'bg-indigo-500' };
    case 'Pending':
      return { label: 'Pending', variant: 'amber', dot: 'bg-amber-500' };
    case 'Closed':
      return { label: 'Completed', variant: 'slate', dot: 'bg-slate-500' };
    case 'Declined':
      return { label: 'Declined', variant: 'red', dot: 'bg-rose-500' };
    default:
      return { label: String(s), variant: 'slate', dot: 'bg-slate-400' };
  }
}

export function RfqDetailDrawer({
  rfqId,
  onClose,
  onSaved,
  onMarkedRead,
  onNavigate,
  onToast,
}: {
  rfqId: number | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onMarkedRead: (id: number, readAt: string) => void;
  onNavigate?: (page: NavPage) => void;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
}) {
  const [detail, setDetail] = useState<ExporterRfq | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Quotation / response form state
  const [respStatus, setRespStatus] = useState<'Responded' | 'Quoted' | 'Declined' | 'Closed'>('Quoted');
  const [quotePrice, setQuotePrice] = useState('');
  const [quoteCurrency, setQuoteCurrency] = useState<Currency>('USD');
  const [priceUnit, setPriceUnit] = useState('piece');
  const [quotedMoq, setQuotedMoq] = useState('');
  const [estimatedDelivery, setEstimatedDelivery] = useState('');
  const [additionalTerms, setAdditionalTerms] = useState('');
  const [respText, setRespText] = useState('');
  const [formErrors, setFormErrors] = useState<{ price?: string; message?: string }>({});
  const [previewMode, setPreviewMode] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadDetail = async (id: number) => {
    setLoading(true);
    setError('');
    setPreviewMode(false);
    setFormErrors({});
    try {
      const data = await api.get<ExporterRfq>(`/api/exporter/rfqs/${id}`);
      setDetail(data);
      setRespStatus(
        data.status === 'Pending'
          ? 'Quoted'
          : (data.status as 'Responded' | 'Quoted' | 'Declined' | 'Closed')
      );
      setQuotePrice(
        data.quoted_unit_price !== null && data.quoted_unit_price !== undefined
          ? String(data.quoted_unit_price)
          : data.product_price
            ? String(data.product_price)
            : ''
      );
      setQuoteCurrency((data.quoted_currency || data.preferred_currency || 'USD') as Currency);
      setPriceUnit(data.quoted_price_unit || data.quantity_unit?.replace(/s$/, '') || 'piece');
      setQuotedMoq(
        data.quoted_moq ||
          (data.product_moq ? `${data.product_moq} ${data.product_moq_unit || 'pieces'}` : '')
      );
      setEstimatedDelivery(data.estimated_delivery || '');
      setAdditionalTerms(data.additional_terms || '');
      setRespText(data.exporter_response || '');

      if (!data.exporter_read_at) {
        api
          .patch<{ id: number; exporter_read_at: string }>(`/api/exporter/rfqs/${id}/read`)
          .then((r) => {
            setDetail((prev) => (prev ? { ...prev, exporter_read_at: r.exporter_read_at } : prev));
            onMarkedRead(id, r.exporter_read_at);
          })
          .catch(() => {});
      }
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to load inquiry details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (rfqId !== null) loadDetail(rfqId);
    else setDetail(null);
  }, [rfqId]);

  useEffect(() => {
    if (rfqId === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [rfqId, onClose]);

  if (rfqId === null) return null;

  const validateForm = () => {
    const errs: { price?: string; message?: string } = {};
    if (respStatus === 'Quoted') {
      if (!quotePrice.trim() || Number.isNaN(Number(quotePrice)) || Number(quotePrice) < 0) {
        errs.price = 'Enter a valid quoted price (0 or greater) when marking as Quoted.';
      }
    } else if (quotePrice.trim() && (Number.isNaN(Number(quotePrice)) || Number(quotePrice) < 0)) {
      errs.price = 'Quoted price must be a valid non-negative number.';
    }
    if (!respText.trim() || respText.trim().length < 2) {
      errs.message = 'Please enter a response message to the buyer.';
    }
    setFormErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleOpenPreview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;
    setPreviewMode(true);
  };

  const handleConfirmSubmit = async () => {
    if (!detail || !validateForm()) return;
    setSaving(true);
    try {
      const hasPrice = quotePrice.trim() !== '';
      const res = await api.post<{ emailDelivered?: boolean; status: string }>(
        `/api/exporter/rfqs/${detail.id}/respond`,
        {
          status: respStatus,
          exporter_response: respText.trim(),
          quoted_unit_price: hasPrice ? Number(quotePrice) : null,
          quoted_currency: quoteCurrency,
          quoted_price_unit: hasPrice ? priceUnit.trim() : '',
          quoted_moq: quotedMoq.trim(),
          estimated_delivery: estimatedDelivery.trim(),
          additional_terms: additionalTerms.trim(),
        }
      );
      const statusLabel = rfqStatusMeta(res.status || respStatus).label;
      onToast(
        'success',
        `Saved in ExportSphere (${statusLabel}). Buyer received an in-app notification (no email was sent via Gmail).`
      );
      setPreviewMode(false);
      await loadDetail(detail.id);
      await onSaved();
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Failed to record response.');
    } finally {
      setSaving(false);
    }
  };

  const statusInfo = detail ? rfqStatusMeta(detail.status) : null;
  const buyerWebsite = detail?.buyer_website ? safeHttpUrl(detail.buyer_website) : null;
  const events = detail?.events || [];
  const hasPrice = quotePrice.trim() !== '' && !Number.isNaN(Number(quotePrice));

  const inputCls =
    'mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none';

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-semibold text-slate-400">
                RFQ #{rfqId}
              </span>
              {statusInfo && (
                <Badge variant={statusInfo.variant} dot>
                  {statusInfo.label}
                </Badge>
              )}
              {detail?.status === 'Closed' && (
                <span className="text-[10px] text-slate-400">(DB: Closed)</span>
              )}
            </div>
            <h2 className="mt-1 truncate text-lg font-semibold text-slate-900">
              {detail ? detail.product_name : 'Inquiry Details'}
            </h2>
            {detail && (
              <p className="mt-0.5 text-xs text-slate-500">
                Received {formatDateTime(detail.created_at)} · From{' '}
                <strong className="font-medium text-slate-700">{detail.buyer_company_name}</strong>
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close inquiry drawer"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {loading ? (
            <LoadingState message="Loading inquiry details..." />
          ) : error ? (
            <ErrorState message={error} onRetry={() => loadDetail(rfqId)} />
          ) : detail ? (
            <div className="space-y-5">
              {/* 1. Buyer & Company Information */}
              <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 p-4 text-xs sm:grid-cols-2">
                <div className="space-y-2">
                  <h3 className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                    Buyer Information
                  </h3>
                  <div className="font-semibold text-slate-900">{detail.buyer_name}</div>
                  <div className="flex items-center gap-1.5 text-slate-600">
                    <Mail className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <a
                      href={`mailto:${detail.buyer_email}`}
                      className="truncate text-indigo-600 hover:underline"
                    >
                      {detail.buyer_email}
                    </a>
                  </div>
                  {detail.buyer_phone && (
                    <div className="flex items-center gap-1.5 text-slate-600">
                      <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span>{detail.buyer_phone}</span>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <h3 className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                    Company Information
                  </h3>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Building2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span className="font-semibold text-slate-900">{detail.buyer_company_name}</span>
                    {detail.buyer_type && <Badge variant="slate">{detail.buyer_type}</Badge>}
                  </div>
                  <div className="flex items-center gap-1.5 text-slate-600">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span>
                      {formatLocation(detail.buyer_city, detail.buyer_state, detail.buyer_country) ||
                        '—'}
                    </span>
                  </div>
                  {buyerWebsite && (
                    <div className="flex items-center gap-1.5">
                      <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <a
                        href={buyerWebsite}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="truncate text-indigo-600 hover:underline"
                      >
                        {buyerWebsite}
                      </a>
                    </div>
                  )}
                </div>
              </div>

              {/* 2. Requested Specs & Linked Catalogue Product */}
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Package className="h-4 w-4 text-indigo-600" />
                    <div>
                      <div className="font-semibold text-slate-900">{detail.product_name}</div>
                      <div className="text-[11px] text-slate-500">
                        {detail.product_category}
                        {detail.product_hs_code ? ` · HS ${detail.product_hs_code}` : ''}
                        {' · '}Catalogue price: {detail.product_currency}{' '}
                        {Number(detail.product_price).toFixed(2)}
                        {detail.product_moq
                          ? ` · MOQ ${detail.product_moq} ${detail.product_moq_unit || 'pieces'}`
                          : ''}
                      </div>
                    </div>
                  </div>
                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onNavigate('products');
                      }}
                      className="rounded-md border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50"
                    >
                      Open Catalogue →
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3 border-t border-slate-200/80 pt-3 sm:grid-cols-4">
                  <div>
                    <span className="text-[10px] font-medium tracking-wide text-slate-400 uppercase">
                      Quantity
                    </span>
                    <div className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                      {detail.quantity.toLocaleString()} {detail.quantity_unit}
                    </div>
                  </div>
                  <div>
                    <span className="text-[10px] font-medium tracking-wide text-slate-400 uppercase">
                      Destination
                    </span>
                    <div className="mt-0.5 font-semibold text-slate-900">
                      {detail.destination_country}
                    </div>
                  </div>
                  <div>
                    <span className="text-[10px] font-medium tracking-wide text-slate-400 uppercase">
                      Pref. Currency
                    </span>
                    <div className="mt-0.5 font-semibold text-slate-900">
                      {detail.preferred_currency}
                    </div>
                  </div>
                  <div>
                    <span className="text-[10px] font-medium tracking-wide text-slate-400 uppercase">
                      Delivery Timeline
                    </span>
                    <div className="mt-0.5 font-semibold text-slate-900">
                      {detail.expected_delivery_timeline || 'Not specified'}
                    </div>
                  </div>
                </div>
              </div>

              {/* 3. Buyer's Original Message */}
              <div className="rounded-xl border border-slate-200 p-4 text-xs">
                <h3 className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                  Buyer&apos;s Original Message
                </h3>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                  {detail.message}
                </p>
              </div>

              {/* 4. Quotation / Response Form (or Final Preview) */}
              <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/25 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    {previewMode
                      ? 'Final Quotation & Response Preview'
                      : detail.exporter_response
                        ? 'Update Quotation / Response'
                        : 'Send Quotation / Response'}
                  </h3>
                  {!previewMode && detail.responded_at && (
                    <span className="text-[11px] text-slate-500">
                      Last updated {formatDateTime(detail.responded_at)}
                    </span>
                  )}
                </div>

                {previewMode ? (
                  <div className="space-y-3 text-xs">
                    <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                        <span className="font-semibold text-slate-800">
                          Status: {rfqStatusMeta(respStatus).label}
                          {respStatus === 'Closed' ? ' (DB: Closed)' : ''}
                        </span>
                        {hasPrice && (
                          <Badge variant="emerald">
                            {quoteCurrency} {Number(quotePrice).toFixed(2)} / {priceUnit || 'unit'}
                          </Badge>
                        )}
                      </div>
                      <div className="grid grid-cols-1 gap-2 text-[11px] text-slate-600 sm:grid-cols-3">
                        <div>
                          <span className="text-slate-400">Quoted MOQ:</span>{' '}
                          <strong className="text-slate-800">{quotedMoq || '—'}</strong>
                        </div>
                        <div>
                          <span className="text-slate-400">Est. Delivery:</span>{' '}
                          <strong className="text-slate-800">{estimatedDelivery || '—'}</strong>
                        </div>
                        <div>
                          <span className="text-slate-400">To Buyer:</span>{' '}
                          <strong className="text-slate-800">{detail.buyer_company_name}</strong>
                        </div>
                      </div>
                      {additionalTerms.trim() && (
                        <div className="rounded bg-slate-50 p-2.5 text-[11px] text-slate-700">
                          <strong className="text-slate-800">Additional Terms:</strong>{' '}
                          {additionalTerms.trim()}
                        </div>
                      )}
                      <div className="whitespace-pre-wrap rounded border border-slate-100 bg-slate-50/60 p-3 text-sm leading-relaxed text-slate-800">
                        {respText.trim()}
                      </div>
                    </div>

                    <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 text-[11px] text-blue-900">
                      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" />
                      <span>
                        Confirming records this response in ExportSphere (visible on the buyer&apos;s{' '}
                        <strong>My RFQs</strong> page) and creates an in-app notification.{' '}
                        <strong>No email is sent via Gmail.</strong>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => setPreviewMode(false)}
                        className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Back to Edit
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={handleConfirmSubmit}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {saving ? 'Saving Response...' : 'Confirm & Record Response'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <form noValidate onSubmit={handleOpenPreview} className="space-y-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                      <div>
                        <label className="text-[11px] font-semibold text-slate-700">Status *</label>
                        <select
                          value={respStatus}
                          onChange={(e) => {
                            setRespStatus(
                              e.target.value as 'Responded' | 'Quoted' | 'Declined' | 'Closed'
                            );
                            setFormErrors((p) => ({ ...p, price: undefined }));
                          }}
                          className={inputCls}
                        >
                          <option value="Quoted">Quoted</option>
                          <option value="Responded">Responded</option>
                          <option value="Closed">Completed (Closed)</option>
                          <option value="Declined">Declined</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-slate-700">
                          Quoted Price {respStatus === 'Quoted' ? '*' : ''}
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={quotePrice}
                          onChange={(e) => {
                            setQuotePrice(e.target.value);
                            if (formErrors.price) setFormErrors((p) => ({ ...p, price: undefined }));
                          }}
                          placeholder="0.00"
                          className={`${inputCls} ${
                            formErrors.price ? 'border-rose-400 focus:border-rose-500' : ''
                          }`}
                        />
                        {formErrors.price && (
                          <p className="mt-0.5 text-[10px] font-medium text-rose-600">
                            {formErrors.price}
                          </p>
                        )}
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-slate-700">Currency</label>
                        <select
                          value={quoteCurrency}
                          onChange={(e) => setQuoteCurrency(e.target.value as Currency)}
                          className={inputCls}
                        >
                          {CURRENCIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-slate-700">Price Unit</label>
                        <input
                          type="text"
                          list="rfq-price-units"
                          value={priceUnit}
                          onChange={(e) => setPriceUnit(e.target.value)}
                          placeholder="piece"
                          className={inputCls}
                        />
                        <datalist id="rfq-price-units">
                          {PRICE_UNITS.map((u) => (
                            <option key={u} value={u} />
                          ))}
                        </datalist>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="text-[11px] font-semibold text-slate-700">
                          Minimum Order Quantity
                        </label>
                        <input
                          type="text"
                          value={quotedMoq}
                          onChange={(e) => setQuotedMoq(e.target.value)}
                          placeholder="e.g. 50 pieces"
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-slate-700">
                          Estimated Delivery Time
                        </label>
                        <input
                          type="text"
                          value={estimatedDelivery}
                          onChange={(e) => setEstimatedDelivery(e.target.value)}
                          placeholder="e.g. 3–4 weeks after deposit"
                          className={inputCls}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-[11px] font-semibold text-slate-700">
                        Additional Terms (optional)
                      </label>
                      <input
                        type="text"
                        value={additionalTerms}
                        onChange={(e) => setAdditionalTerms(e.target.value)}
                        placeholder="e.g. FOB Mundra · 30% advance, 70% against B/L · Quote valid 14 days"
                        className={inputCls}
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-semibold text-slate-700">
                        Message to Buyer *
                      </label>
                      <textarea
                        rows={4}
                        value={respText}
                        onChange={(e) => {
                          setRespText(e.target.value);
                          if (formErrors.message) {
                            setFormErrors((p) => ({ ...p, message: undefined }));
                          }
                        }}
                        placeholder="Share packaging details, customization options, sample availability, and next steps..."
                        className={`mt-1 w-full rounded-lg border bg-white px-3 py-2 text-xs leading-relaxed text-slate-900 focus:ring-2 focus:outline-none ${
                          formErrors.message
                            ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/15'
                            : 'border-slate-200 focus:border-indigo-500 focus:ring-indigo-500/15'
                        }`}
                      />
                      {formErrors.message && (
                        <p className="mt-0.5 text-[10px] font-medium text-rose-600">
                          {formErrors.message}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-[10px] text-slate-500">
                        Saves in-app only — does not send a Gmail email.
                      </span>
                      <button
                        type="submit"
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Preview Quotation
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {/* 5. Status History & Previous Responses */}
              <div className="rounded-xl border border-slate-200 p-4 text-xs">
                <h3 className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                  Status History &amp; Previous Responses
                </h3>
                {events.length > 0 ? (
                  <ol className="mt-3 space-y-3 border-l-2 border-slate-200 pl-3.5">
                    {events.map((ev) => {
                      const meta = rfqStatusMeta(ev.status);
                      return (
                        <li key={ev.id} className="relative">
                          <span
                            className={`absolute top-1.5 -left-[19px] h-2 w-2 rounded-full ring-2 ring-white ${meta.dot}`}
                          />
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-slate-800">{ev.summary}</span>
                            <span className="text-[10px] text-slate-400">
                              · {formatDateTime(ev.created_at)}
                            </span>
                          </div>
                          {ev.response_body && (
                            <p className="mt-1 whitespace-pre-wrap rounded-md border border-slate-100 bg-slate-50 p-2 text-[11px] leading-relaxed text-slate-600">
                              {ev.response_body}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                ) : (
                  <ol className="mt-3 space-y-3 border-l-2 border-slate-200 pl-3.5">
                    {detail.responded_at && (
                      <li className="relative">
                        <span className="absolute top-1.5 -left-[19px] h-2 w-2 rounded-full bg-indigo-500 ring-2 ring-white" />
                        <div className="font-semibold text-slate-800">
                          Exporter responded ({rfqStatusMeta(detail.status).label})
                          <span className="ml-1 text-[10px] font-normal text-slate-400">
                            · {formatDateTime(detail.responded_at)}
                          </span>
                        </div>
                        {detail.exporter_response && (
                          <p className="mt-1 whitespace-pre-wrap rounded-md border border-slate-100 bg-slate-50 p-2 text-[11px] text-slate-600">
                            {detail.exporter_response}
                          </p>
                        )}
                      </li>
                    )}
                    <li className="relative">
                      <span className="absolute top-1.5 -left-[19px] h-2 w-2 rounded-full bg-amber-500 ring-2 ring-white" />
                      <div className="font-semibold text-slate-800">
                        Inquiry received from {detail.buyer_company_name}
                        <span className="ml-1 text-[10px] font-normal text-slate-400">
                          · {formatDateTime(detail.created_at)}
                        </span>
                      </div>
                    </li>
                  </ol>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
