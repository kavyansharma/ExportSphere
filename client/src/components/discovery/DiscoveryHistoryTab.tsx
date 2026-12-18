import { Clock, Trash2 } from 'lucide-react';
import type { DiscoverySearch } from '../../types';
import { formatDateTime, formatLocation } from '../../lib/utils';
import { Badge, type BadgeVariant } from '../ui/Badge';
import { EmptyState, LoadingState } from '../ui/States';

function getHistoryBadge(search: DiscoverySearch): { variant: BadgeVariant; label: string } {
  if (search.status !== 'ok') {
    return { variant: 'red', label: 'Error' };
  }
  if (search.is_expired) {
    return { variant: 'amber', label: 'Expired (24h TTL)' };
  }
  const count = search.active_result_count ?? search.result_count;
  return { variant: 'emerald', label: `${count} results` };
}

/**
 * Displays the logged-in exporter's past live discovery searches.
 * Google Places results older than 24 hours are shown as expired and can be re-run.
 */
export function DiscoveryHistoryTab({
  history,
  loading,
  onStartLiveSearch,
  onOpenSearch,
  onDeleteSearch,
}: {
  history: DiscoverySearch[];
  loading: boolean;
  onStartLiveSearch: () => void;
  onOpenSearch: (id: number) => void;
  onDeleteSearch: (id: number) => void;
}) {
  if (loading) {
    return <LoadingState message="Loading discovery history..." />;
  }

  if (history.length === 0) {
    return (
      <EmptyState
        icon={<Clock className="h-6 w-6" />}
        title="No live discovery searches yet"
        description="Every live search you run is saved privately to your exporter account so you can reopen results, run AI matching, and track leads."
        action={
          <button
            type="button"
            onClick={onStartLiveSearch}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700"
          >
            Start Live Search
          </button>
        }
      />
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white">
      <div className="divide-y divide-slate-100">
        {history.map((item) => {
          const badge = getHistoryBadge(item);
          return (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/70"
            >
              <button
                type="button"
                onClick={() => onOpenSearch(item.id)}
                className="min-w-0 flex-1 text-left"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900">
                    {item.query_product || item.industry || 'Location Search'}
                  </span>
                  {item.hs_code && <Badge variant="blue">HS {item.hs_code}</Badge>}
                  <Badge variant={badge.variant}>{badge.label}</Badge>
                </div>
                <div className="mt-0.5 text-xs text-slate-500">
                  {formatLocation(item.city, item.state, item.country) || 'Global'}
                  {item.industry ? ` · ${item.industry}` : ''} · {formatDateTime(item.created_at)}
                </div>
                {item.error_message && (
                  <div className="mt-1 text-[11px] text-rose-600">{item.error_message}</div>
                )}
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenSearch(item.id)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Open
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteSearch(item.id)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  title="Delete search"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
