import { useEffect, useState } from 'react';
import { FileText, Store } from 'lucide-react';
import type { BuyerNavPage, BuyerRfq, RfqStatus } from '../../types';
import { api } from '../../lib/api';
import { formatDateTime } from '../../lib/utils';
import { Badge } from '../../components/ui/Badge';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States';

function rfqVariant(s: RfqStatus) {
  switch (s) {
    case 'Quoted':
      return 'emerald';
    case 'Responded':
      return 'indigo';
    case 'Pending':
      return 'amber';
    case 'Declined':
      return 'red';
    default:
      return 'slate';
  }
}

function rfqBorder(s: RfqStatus) {
  switch (s) {
    case 'Quoted':
      return 'border-l-emerald-500';
    case 'Responded':
      return 'border-l-indigo-500';
    case 'Pending':
      return 'border-l-amber-400';
    case 'Declined':
      return 'border-l-rose-400';
    default:
      return 'border-l-slate-300';
  }
}

export function BuyerRfqsPage({
  onNavigate,
  onToast,
  onDataChanged,
}: {
  onNavigate: (page: BuyerNavPage) => void;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
  onDataChanged: () => void;
}) {
  const [items, setItems] = useState<BuyerRfq[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get<{ items: BuyerRfq[] }>('/api/buyer/rfqs');
      setItems(res.items);
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to load your RFQs.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const closeRfq = async (id: number) => {
    try {
      await api.patch(`/api/buyer/rfqs/${id}/close`);
      onToast('info', 'RFQ marked as closed.');
      await load();
      onDataChanged();
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Could not close RFQ.');
    }
  };

  if (loading) return <LoadingState message="Loading your submitted RFQs..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  if (items.length === 0) {
    return (
      <EmptyState
        icon={<FileText className="h-6 w-6" />}
        title="No RFQs submitted yet"
        description="Browse published products in the Marketplace and click Request Quotation to contact exporters directly."
        action={
          <button
            type="button"
            onClick={() => onNavigate('marketplace')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            <Store className="h-4 w-4" />
            Browse Marketplace
          </button>
        }
      />
    );
  }

  const visible = statusFilter ? items.filter((r) => r.status === statusFilter) : items;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <span className="text-sm">
            <strong className="font-semibold text-slate-900 tabular-nums">{items.length}</strong>{' '}
            submitted RFQ{items.length === 1 ? '' : 's'}
          </span>
          <span className="text-slate-300">|</span>
          <span className="text-amber-700">
            {items.filter((r) => r.status === 'Pending').length} pending
          </span>
          <span className="text-emerald-700">
            {items.filter((r) => r.status === 'Quoted').length} quoted
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(['', 'Pending', 'Quoted', 'Responded', 'Closed'] as const).map((st) => (
            <button
              key={st || 'all'}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                statusFilter === st
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
              }`}
            >
              {st || 'All'}
            </button>
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-6 w-6" />}
          title={`No ${statusFilter.toLowerCase()} RFQs`}
          description="Select All above to view your other quotation requests."
          action={
            <button
              type="button"
              onClick={() => setStatusFilter('')}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Show All RFQs
            </button>
          }
        />
      ) : (
        visible.map((r) => (
        <div
          key={r.id}
          className={`rounded-xl border border-l-4 border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:shadow-md hover:shadow-slate-200/50 ${rfqBorder(
            r.status
          )}`}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-mono text-slate-400">RFQ #{r.id}</span>
                <Badge variant={rfqVariant(r.status)} dot>
                  {r.status}
                </Badge>
                <Badge variant="blue">{r.product_category}</Badge>
              </div>
              <h3 className="mt-1.5 text-base font-semibold text-slate-900">{r.product_name}</h3>
              <p className="text-xs text-slate-500">
                To: <strong className="text-slate-700">{r.exporter_company_name}</strong> (
                {r.exporter_country}) · Sent {formatDateTime(r.created_at)}
              </p>
            </div>
            {r.status !== 'Closed' && (
              <button
                type="button"
                onClick={() => closeRfq(r.id)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                Close RFQ
              </button>
            )}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-xs sm:grid-cols-4">
            <div>
              <span className="text-slate-400">Quantity</span>
              <div className="font-semibold text-slate-900">
                {r.quantity} {r.quantity_unit}
              </div>
            </div>
            <div>
              <span className="text-slate-400">Destination</span>
              <div className="font-semibold text-slate-900">{r.destination_country}</div>
            </div>
            <div>
              <span className="text-slate-400">Preferred Currency</span>
              <div className="font-semibold text-slate-900">{r.preferred_currency}</div>
            </div>
            <div>
              <span className="text-slate-400">Expected Timeline</span>
              <div className="font-semibold text-slate-900">
                {r.expected_delivery_timeline || 'Not specified'}
              </div>
            </div>
          </div>

          <p className="mt-3 whitespace-pre-wrap text-xs leading-relaxed text-slate-700">
            <strong className="text-slate-800">Your inquiry:</strong> {r.message}
          </p>

          {r.exporter_response && (
            <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-emerald-900">
                  Exporter Response ({formatDateTime(r.responded_at)})
                </strong>
                {r.quoted_unit_price !== null && (
                  <Badge variant="emerald">
                    Quote: {r.quoted_currency} {Number(r.quoted_unit_price).toFixed(2)} /{' '}
                    {r.quoted_price_unit || 'unit'}
                  </Badge>
                )}
              </div>
              {(r.quoted_moq || r.estimated_delivery || r.additional_terms) && (
                <div className="mt-2 grid grid-cols-1 gap-2 rounded-md border border-emerald-200/80 bg-white/80 p-2.5 text-[11px] text-slate-700 sm:grid-cols-3">
                  {r.quoted_moq && (
                    <div>
                      <span className="text-slate-400">Quoted MOQ:</span>{' '}
                      <strong className="text-slate-900">{r.quoted_moq}</strong>
                    </div>
                  )}
                  {r.estimated_delivery && (
                    <div>
                      <span className="text-slate-400">Est. Delivery:</span>{' '}
                      <strong className="text-slate-900">{r.estimated_delivery}</strong>
                    </div>
                  )}
                  {r.additional_terms && (
                    <div className="sm:col-span-3">
                      <span className="text-slate-400">Terms:</span>{' '}
                      <span className="text-slate-800">{r.additional_terms}</span>
                    </div>
                  )}
                </div>
              )}
              <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-emerald-950">
                {r.exporter_response}
              </p>
            </div>
          )}
        </div>
        ))
      )}
    </div>
  );
}
