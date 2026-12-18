import { useEffect, useState } from 'react';
import {
  Building2,
  Eye,
  EyeOff,
  FileText,
  Heart,
  MapPin,
  Package,
  Send,
} from 'lucide-react';
import type { ExporterProduct, ExporterProfile } from '../../types';
import { formatBytes, formatLocation } from '../../lib/utils';
import { Badge } from '../ui/Badge';
import { Modal } from '../ui/Modal';

export function formatCapacityDisplay(capacity?: string, unit?: string): string {
  const c = (capacity || '').trim();
  const u = (unit || '').trim();
  if (!c) return 'On request';
  if (!u) return c;
  // Avoid duplicating unit if legacy value already includes it
  if (c.toLowerCase().includes(u.toLowerCase())) return c;
  return `${c} ${u}`;
}

export function ProductPreviewModal({
  product,
  profile,
  onClose,
  onEdit,
}: {
  product: ExporterProduct | null;
  profile: ExporterProfile | null;
  onClose: () => void;
  onEdit?: (product: ExporterProduct) => void;
}) {
  const [activeImgIdx, setActiveImgIdx] = useState(0);

  useEffect(() => {
    setActiveImgIdx(0);
  }, [product?.id]);

  if (!product) return null;

  const isPublished = product.status === 'published';

  return (
    <Modal
      open={Boolean(product)}
      onClose={onClose}
      title={product.name}
      subtitle={`Buyer Marketplace Preview · ${product.category} · Origin: ${product.country_of_origin}`}
      size="xl"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled
              title="Preview only — buyers use this button to save your product."
              className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-400"
            >
              <Heart className="h-4 w-4" />
              Save to Favourites
            </button>
            <button
              type="button"
              disabled
              title="Preview only — buyers click this to submit an RFQ to you."
              className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-lg bg-blue-600/60 px-3.5 py-2 text-xs font-semibold text-white"
            >
              <Send className="h-3.5 w-3.5" />
              Request Quotation (RFQ)
            </button>
          </div>
          <div className="flex items-center gap-2">
            {onEdit && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEdit(product);
                }}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Edit Product
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Close Preview
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Visibility banner matching exact Buyer Marketplace rules */}
        {isPublished ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-xs text-emerald-900">
            <Eye className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <div>
              <span className="font-semibold">Visible in Buyer Marketplace.</span>{' '}
              This preview matches what authenticated international buyers currently see. Your private email, phone, and GST number are never shared on public listings.
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900">
            <EyeOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div>
              <span className="font-semibold capitalize">
                Preview only — {product.status} products are NOT visible to buyers.
              </span>{' '}
              Change the publication status to <strong>Published</strong> when you are ready for buyers to discover this listing and submit RFQs.
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Gallery */}
          <div className="space-y-2.5 lg:col-span-5">
            <div className="aspect-square overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
              {product.images[activeImgIdx] ? (
                <img
                  src={product.images[activeImgIdx].url}
                  alt={product.name}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-slate-50 text-slate-300">
                  <Package className="h-14 w-14" />
                  <span className="mt-2 text-xs font-medium text-slate-400">No photo provided</span>
                </div>
              )}
            </div>
            {product.images.length > 1 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {product.images.map((img, i) => (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => setActiveImgIdx(i)}
                    className={`h-14 w-14 shrink-0 overflow-hidden rounded-lg border-2 transition ${
                      i === activeImgIdx ? 'border-blue-600' : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <img src={img.url} alt="" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Product details */}
          <div className="space-y-4 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="blue">{product.category}</Badge>
              <Badge variant={product.availability === 'Out of Stock' ? 'slate' : 'emerald'}>
                {product.availability}
              </Badge>
              {product.hs_code && (
                <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700">
                  HS {product.hs_code}
                </span>
              )}
            </div>

            <div>
              <div className="text-2xl font-bold text-slate-900 tabular-nums">
                {product.currency} {product.price.toFixed(2)}{' '}
                <span className="text-sm font-normal text-slate-500">/ unit</span>
              </div>
              {product.price_range && (
                <p className="mt-0.5 text-xs font-medium text-slate-600">
                  Volume range: {product.price_range}
                </p>
              )}
            </div>

            <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
              {product.description}
            </p>

            <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs sm:grid-cols-2">
              <div>
                <span className="text-slate-400">Minimum Order Qty</span>
                <div className="font-semibold text-slate-900 tabular-nums">
                  {product.moq} {product.moq_unit}
                </div>
              </div>
              <div>
                <span className="text-slate-400">Production Capacity</span>
                <div className="font-semibold text-slate-900">
                  {formatCapacityDisplay(product.production_capacity, product.capacity_unit)}
                </div>
              </div>
              <div>
                <span className="text-slate-400">Country of Origin</span>
                <div className="font-semibold text-slate-900">{product.country_of_origin}</div>
              </div>
              <div>
                <span className="text-slate-400">Estimated Lead Time</span>
                <div className="font-semibold text-slate-900">
                  {product.lead_time || 'On request'}
                </div>
              </div>
              {product.payment_terms && (
                <div className="sm:col-span-2">
                  <span className="text-slate-400">Payment Terms</span>
                  <div className="font-semibold text-slate-900">{product.payment_terms}</div>
                </div>
              )}
              <div className="sm:col-span-2">
                <span className="text-slate-400">Catalogue / Spec Sheet</span>
                <div className="mt-0.5">
                  {product.catalogue_url ? (
                    <a
                      href={product.catalogue_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 font-semibold text-blue-600 hover:underline"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      {product.catalogue_original_name || 'View PDF'}
                      {product.catalogue_size > 0 && (
                        <span className="font-normal text-slate-400">
                          ({formatBytes(product.catalogue_size)})
                        </span>
                      )}
                    </a>
                  ) : (
                    <span className="text-slate-500">Not attached</span>
                  )}
                </div>
              </div>
            </div>

            {/* Public exporter card — mirrors marketplace.routes.ts public fields only */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                  <Building2 className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-slate-900">
                    {profile?.company_name || 'Your Exporter Company'}
                  </div>
                  <div className="flex items-center gap-1 text-xs text-slate-500">
                    <MapPin className="h-3 w-3 shrink-0" />
                    <span className="truncate">
                      {profile
                        ? formatLocation(profile.city, profile.state, profile.country)
                        : 'Set location in Exporter Profile'}
                    </span>
                  </div>
                </div>
              </div>
              <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-500">
                Public Exporter Card
              </span>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
