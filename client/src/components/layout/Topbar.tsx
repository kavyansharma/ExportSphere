import { Menu, Plus, Search } from 'lucide-react';
import type { NavPage } from '../../types';
import { NotificationBell } from './NotificationBell';

const PAGE_META: Record<NavPage, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Executive Dashboard',
    subtitle: 'Export buyer pipeline, verification quality, and outreach performance',
  },
  products: {
    title: 'Product Catalogue',
    subtitle: 'Create, manage, upload media/catalogues, and publish products to the marketplace',
  },
  rfqs: {
    title: 'Buyer Inquiries (RFQs)',
    subtitle: 'Review incoming quotation requests from international buyers and send quotes',
  },
  discovery: {
    title: 'Buyer Discovery',
    subtitle: 'Discover real international buyer companies, run AI matching, and inspect search history',
  },
  research: {
    title: 'Manual Research Workspace',
    subtitle: 'Log companies found manually on LinkedIn, Google, Google Maps, or trade directories and save them to Leads',
  },
  trade: {
    title: 'Trade Intelligence',
    subtitle: 'Official country-wise import demand by HS code (UN Comtrade & U.S. Census)',
  },
  leads: {
    title: 'Lead Management',
    subtitle: 'Manage, filter, sort, and export your international buyer database',
  },
  classification: {
    title: 'AI Classification',
    subtitle: 'Categorize buyers with Gemini AI (env-configured) or manual overrides',
  },
  verification: {
    title: 'Email Verification',
    subtitle: 'Validate buyer email syntax, disposable domains, and DNS MX records',
  },
  outreach: {
    title: 'Email Outreach',
    subtitle: 'Compose personalized emails with PDF attachment and duplicate protection',
  },
  campaigns: {
    title: 'Campaign Management',
    subtitle: 'Organize export outreach campaigns and track recipients and replies',
  },
  profile: {
    title: 'Exporter Profile',
    subtitle: 'Manage your exporter account, company credentials, and product categories',
  },
  settings: {
    title: 'Settings',
    subtitle: 'Configure company profile, presentation PDF, database, and API integrations',
  },
};

export function Topbar({
  activePage,
  globalSearch,
  onGlobalSearchChange,
  onGlobalSearchSubmit,
  onOpenMobileMenu,
  onQuickAddLead,
  onNavigatePath,
  refreshKey,
}: {
  activePage: NavPage;
  globalSearch: string;
  onGlobalSearchChange: (v: string) => void;
  onGlobalSearchSubmit: () => void;
  onOpenMobileMenu: () => void;
  onQuickAddLead: () => void;
  onNavigatePath?: (path: string) => void;
  refreshKey?: number;
}) {
  const meta = PAGE_META[activePage];

  return (
    <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white/95 px-4 py-3 backdrop-blur sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="min-w-0">
          <h1 className="truncate text-lg font-semibold tracking-tight text-slate-900">
            {meta.title}
          </h1>
          <p className="hidden truncate text-xs text-slate-500 sm:block">{meta.subtitle}</p>
        </div>
      </div>

      <div className="flex items-center gap-2.5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onGlobalSearchSubmit();
          }}
          className="relative hidden md:block"
        >
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={globalSearch}
            onChange={(e) => onGlobalSearchChange(e.target.value)}
            placeholder="Search leads, company, city..."
            className="w-60 rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-9 text-sm text-slate-800 placeholder:text-slate-400 transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/15 focus:outline-none lg:w-72"
          />
        </form>
        <NotificationBell refreshKey={refreshKey} onNavigatePath={onNavigatePath} />
        {activePage !== 'rfqs' && (
          <button
            type="button"
            onClick={onQuickAddLead}
            aria-label="Add Lead"
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-indigo-700 sm:px-3.5"
          >
            <Plus className="h-4 w-4" />
            <span className="hidden sm:inline">Add Lead</span>
          </button>
        )}
      </div>
    </header>
  );
}
