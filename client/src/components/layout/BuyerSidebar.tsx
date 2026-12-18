import {
  LayoutDashboard,
  FileText,
  UserCheck,
  Store,
  Globe,
  LogOut,
  X,
} from 'lucide-react';
import type { AuthUser, BuyerNavPage } from '../../types';
import { cn } from '../../lib/utils';

const BUYER_NAV_ITEMS: Array<{
  id: BuyerNavPage;
  label: string;
  badge?: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Buyer Dashboard', icon: LayoutDashboard },
  { id: 'marketplace', label: 'Marketplace', icon: Store },
  { id: 'rfqs', label: 'My RFQs', icon: FileText },
  { id: 'profile', label: 'Sourcing Profile', icon: UserCheck },
];

export function BuyerSidebar({
  activePage,
  onNavigate,
  user,
  onLogout,
  mobileOpen,
  onCloseMobile,
}: {
  activePage: BuyerNavPage;
  onNavigate: (page: BuyerNavPage) => void;
  user: AuthUser;
  onLogout: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}) {
  const handleSelect = (page: BuyerNavPage) => {
    onNavigate(page);
    onCloseMobile();
  };

  const content = (
    <div className="flex h-full flex-col bg-[#0B1221] text-slate-300">
      <div className="flex items-center justify-between border-b border-slate-800/80 px-5 py-4.5">
        <button
          type="button"
          onClick={() => handleSelect('dashboard')}
          className="flex items-center gap-3 text-left"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-md shadow-blue-950/50">
            <Globe className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-white">ExportSphere</div>
            <div className="text-[11px] font-medium text-sky-300">Buyer Portal</div>
          </div>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav aria-label="Buyer navigation" className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-4">
        <div className="px-3 pb-1.5 text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
          Buyer Workspace
        </div>
        {BUYER_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => handleSelect(item.id)}
              className={cn(
                'flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition',
                active
                  ? 'bg-blue-600 text-white shadow-sm shadow-blue-950/40'
                  : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
              )}
            >
              <span className="flex min-w-0 items-center gap-3">
                <Icon
                  className={cn('h-4.5 w-4.5 shrink-0', active ? 'text-white' : 'text-slate-400')}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge && (
                <span className="shrink-0 rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-sky-300">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-slate-800/80 p-3.5">
        <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2.5">
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold text-white">{user.full_name}</div>
            <div className="truncate text-[10px] text-slate-400">{user.email}</div>
            <span className="mt-1 inline-block rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-medium text-sky-300">
              BUYER
            </span>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="shrink-0 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-rose-300"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden h-full w-64 shrink-0 border-r border-slate-800 lg:block">{content}</aside>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 flex bg-slate-950/60 backdrop-blur-[1px] lg:hidden"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onCloseMobile();
          }}
        >
          <aside className="h-full w-64 max-w-[82vw] shadow-2xl">{content}</aside>
        </div>
      )}
    </>
  );
}
