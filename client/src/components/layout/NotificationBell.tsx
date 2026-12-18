import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import type { AppNotification } from '../../types';
import { api } from '../../lib/api';
import { formatDateTime } from '../../lib/utils';

/**
 * Shared notification bell dropdown used in both the Exporter and Buyer headers.
 * Only fetches notifications belonging to the currently signed-in user.
 */
export function NotificationBell({
  refreshKey = 0,
  onNavigatePath,
}: {
  refreshKey?: number;
  onNavigatePath?: (path: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const loadUnread = useCallback(async () => {
    try {
      const res = await api.get<{ unreadCount: number }>('/api/notifications/unread-count');
      setUnreadCount(res.unreadCount);
    } catch {
      // Non-fatal (e.g. offline)
    }
  }, []);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<{ items: AppNotification[]; unreadCount: number }>(
        '/api/notifications?limit=25'
      );
      setItems(res.items);
      setUnreadCount(res.unreadCount);
    } catch {
      // Non-fatal
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUnread();
    const timer = setInterval(loadUnread, 60_000);
    return () => clearInterval(timer);
  }, [loadUnread, refreshKey]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const toggleOpen = () => {
    const next = !open;
    setOpen(next);
    if (next) loadList();
  };

  const handleClickItem = async (n: AppNotification) => {
    if (!n.is_read) {
      try {
        const res = await api.patch<{ unreadCount: number }>(`/api/notifications/${n.id}/read`);
        setUnreadCount(res.unreadCount);
        setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
      } catch {
        // Non-fatal
      }
    }
    setOpen(false);
    if (n.link_path && onNavigatePath) {
      onNavigatePath(n.link_path);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.patch('/api/notifications/read-all');
      setUnreadCount(0);
      setItems((prev) => prev.map((x) => ({ ...x, is_read: true })));
    } catch {
      // Non-fatal
    }
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={toggleOpen}
        aria-label="Notifications"
        className="relative rounded-lg border border-slate-200 bg-white p-2 text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
      >
        <Bell className="h-4.5 w-4.5" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white tabular-nums">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 max-w-[90vw] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <div className="text-xs font-semibold text-slate-900">
              Notifications{unreadCount > 0 ? ` (${unreadCount} unread)` : ''}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:underline"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
            {loading ? (
              <p className="p-6 text-center text-xs text-slate-500">Loading...</p>
            ) : items.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-500">No notifications yet.</p>
            ) : (
              items.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => handleClickItem(n)}
                  className={`block w-full px-4 py-3 text-left text-xs transition hover:bg-slate-50 ${
                    n.is_read ? 'bg-white' : 'bg-indigo-50/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className={`font-semibold ${n.is_read ? 'text-slate-700' : 'text-slate-900'}`}>
                      {n.title}
                    </span>
                    {!n.is_read && <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-indigo-600" />}
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-slate-600">{n.message}</p>
                  <div className="mt-1 text-[10px] text-slate-400">{formatDateTime(n.created_at)}</div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
