import {
  LayoutDashboard,
  Package,
  MessageSquareText,
  Compass,
  BookOpen,
  TrendingUp,
  Users,
  Sparkles,
  ShieldCheck,
  Mail,
  Megaphone,
  Building2,
  Settings,
  Globe,
  LogOut,
  X,
} from 'lucide-react';
import type { AuthUser, IntegrationStatus, NavPage } from '../../types';
import { cn } from '../../lib/utils';

const NAV_GROUPS: Array<{
  title: string;
  items: Array<{ id: NavPage; label: string; icon: typeof LayoutDashboard }>;
}> = [
  {
    title: 'Overview',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'products', label: 'Product Catalogue', icon: Package },
      { id: 'rfqs', label: 'Buyer Inquiries', icon: MessageSquareText },
    ],
  },
  {
    title: 'Discovery & Intelligence',
    items: [
      { id: 'discovery', label: 'Buyer Discovery', icon: Compass },
      { id: 'research', label: 'Manual Research', icon: BookOpen },
      { id: 'trade', label: 'Trade Intelligence', icon: TrendingUp },
    ],
  },
  {
    title: 'CRM & Outreach',
    items: [
      { id: 'leads', label: 'Lead Management', icon: Users },
      { id: 'classification', label: 'AI Classification', icon: Sparkles },
      { id: 'verification', label: 'Email Verification', icon: ShieldCheck },
      { id: 'outreach', label: 'Email Outreach', icon: Mail },
      { id: 'campaigns', label: 'Campaigns', icon: Megaphone },
    ],
  },
  {
    title: 'Account',
    items: [
      { id: 'profile', label: 'Exporter Profile', icon: Building2 },
      { id: 'settings', label: 'Settings', icon: Settings },
    ],
  },
];

export function Sidebar({
  activePage,
  onNavigate,
  integrations,
  user,
  onLogout,
  mobileOpen,
  onCloseMobile,
}: {
  activePage: NavPage;
  onNavigate: (page: NavPage) => void;
  integrations: IntegrationStatus;
  user?: AuthUser | null;
  onLogout?: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}) {
  const handleSelect = (page: NavPage) => {
    onNavigate(page);
    onCloseMobile();
  };

  const content = (
    <div className="flex h-full flex-col bg-[#0B1221] text-slate-300">
      {/* Brand */}
      <div className="flex items-center justify-between border-b border-slate-800/80 px-5 py-4.5">
        <button
          type="button"
          onClick={() => handleSelect('dashboard')}
          className="flex items-center gap-3 text-left"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-md shadow-indigo-950/50">
            <Globe className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-white">ExportSphere</div>
            <div className="text-[11px] font-medium text-indigo-300">Exporter Portal</div>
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

      {/* Navigation */}
      <nav aria-label="Exporter navigation" className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 py-4">
        {NAV_GROUPS.map((group) => (
          <div key={group.title} className="space-y-0.5">
            <div className="px-3 pb-1 text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
              {group.title}
            </div>
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => handleSelect(item.id)}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition',
                    active
                      ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-950/40'
                      : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                  )}
                >
                  <Icon className={cn('h-4 w-4 shrink-0', active ? 'text-white' : 'text-slate-400')} />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Integration Status Card */}
      <div className="border-t border-slate-800/80 p-3.5">
        <button
          type="button"
          onClick={() => handleSelect('settings')}
          className="w-full rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-left transition hover:border-slate-700 hover:bg-slate-900"
        >
          <div className="text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
            Integrations
          </div>
          <div className="mt-2 space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-300">Gemini AI</span>
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 font-medium',
                  integrations.geminiConfigured ? 'text-emerald-400' : 'text-amber-400'
                )}
              >
                <span
                  className={cn(
                    'h-1.5 w-1.5 rounded-full',
                    integrations.geminiConfigured ? 'bg-emerald-400' : 'bg-amber-400'
                  )}
                />
                {integrations.geminiConfigured ? 'Connected' : 'Not configured'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-300">Gmail API</span>
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 font-medium',
                  integrations.gmailConfigured ? 'text-emerald-400' : 'text-amber-400'
                )}
              >
                <span
                  className={cn(
                    'h-1.5 w-1.5 rounded-full',
                    integrations.gmailConfigured ? 'bg-emerald-400' : 'bg-amber-400'
                  )}
                />
                {integrations.gmailConfigured ? 'Connected' : 'Not configured'}
              </span>
            </div>
          </div>
          <div className="mt-2.5 text-[11px] text-indigo-400">Configure in Settings →</div>
        </button>

        {user && (
          <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-slate-800/80 bg-slate-900/50 px-3 py-2.5">
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-white">{user.full_name}</div>
              <div className="truncate text-[10px] text-slate-400">{user.email}</div>
              <span className="mt-1 inline-block rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-medium text-indigo-300">
                EXPORTER
              </span>
            </div>
            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                className="shrink-0 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-rose-300"
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden h-full w-64 shrink-0 border-r border-slate-800 lg:block">{content}</aside>

      {/* Mobile Drawer */}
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
