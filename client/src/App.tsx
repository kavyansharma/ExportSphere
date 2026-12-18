import { useCallback, useEffect, useState } from 'react';
import { Globe, Loader2, Mail, Menu, X } from 'lucide-react';
import type {
  AuthResponse,
  AuthUser,
  BuyerNavPage,
  IntegrationStatus,
  Lead,
  NavPage,
} from './types';
import { api, setUnauthorizedHandler } from './lib/api';
import { Sidebar } from './components/layout/Sidebar';
import { Topbar } from './components/layout/Topbar';
import { BuyerSidebar } from './components/layout/BuyerSidebar';
import { NotificationBell } from './components/layout/NotificationBell';
import { ToastContainer, type ToastItem } from './components/ui/Toast';
import { LeadFormModal } from './components/leads/LeadFormModal';
import { LeadDetailDrawer } from './components/leads/LeadDetailDrawer';
import { PortalLandingPage } from './pages/auth/PortalLandingPage';
import { LoginPage } from './pages/auth/LoginPage';
import { RegisterPage } from './pages/auth/RegisterPage';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage';
import { VerifyEmailPage } from './pages/auth/VerifyEmailPage';
import { DashboardPage } from './pages/DashboardPage';
import { ExporterProductsPage } from './pages/ExporterProductsPage';
import { ExporterRfqsPage } from './pages/ExporterRfqsPage';
import { BuyerDiscoveryPage } from './pages/BuyerDiscoveryPage';
import { ManualResearchPage } from './pages/ManualResearchPage';
import { TradeIntelligencePage } from './pages/TradeIntelligencePage';
import { LeadManagementPage } from './pages/LeadManagementPage';
import { AiClassificationPage } from './pages/AiClassificationPage';
import { EmailVerificationPage } from './pages/EmailVerificationPage';
import { EmailOutreachPage } from './pages/EmailOutreachPage';
import { CampaignsPage } from './pages/CampaignsPage';
import { ExporterProfilePage } from './pages/ExporterProfilePage';
import { SettingsPage } from './pages/SettingsPage';
import { BuyerDashboardPage } from './pages/buyer/BuyerDashboardPage';
import { BuyerProfilePage } from './pages/buyer/BuyerProfilePage';
import { BuyerMarketplacePage } from './pages/buyer/BuyerMarketplacePage';
import { BuyerRfqsPage } from './pages/buyer/BuyerRfqsPage';

let nextToastId = 1;

const EXPORTER_PAGES: NavPage[] = [
  'dashboard',
  'products',
  'rfqs',
  'discovery',
  'research',
  'trade',
  'leads',
  'classification',
  'verification',
  'outreach',
  'campaigns',
  'profile',
  'settings',
];

const BUYER_PAGES: BuyerNavPage[] = ['dashboard', 'marketplace', 'rfqs', 'profile'];

const BUYER_PAGE_META: Record<BuyerNavPage, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Buyer Dashboard',
    subtitle: 'Manage your sourcing profile, saved products, and active quotation requests',
  },
  marketplace: {
    title: 'Marketplace',
    subtitle: 'Browse published products from registered exporters and save favourites',
  },
  rfqs: {
    title: 'My RFQs',
    subtitle: 'Track submitted quotation requests and exporter responses',
  },
  profile: {
    title: 'Sourcing Profile',
    subtitle: 'Your company details, buyer classification, and product interests',
  },
};

// Maps the browser URL path (like /exporter/products or /buyer/marketplace)
// to either the public auth area, the Exporter portal, or the Buyer portal.
function parseRoute(pathname: string): {
  area: 'public' | 'exporter' | 'buyer';
  path: string;
  exporterPage: NavPage;
  buyerPage: BuyerNavPage;
} {
  const clean = '/' + pathname.replace(/^\/+|\/+$/g, '');
  if (clean.startsWith('/exporter')) {
    const sub = (clean.split('/')[2] || 'dashboard') as NavPage;
    return {
      area: 'exporter',
      path: clean,
      exporterPage: EXPORTER_PAGES.includes(sub) ? sub : 'dashboard',
      buyerPage: 'dashboard',
    };
  }
  if (clean.startsWith('/buyer')) {
    const sub = (clean.split('/')[2] || 'dashboard') as BuyerNavPage;
    return {
      area: 'buyer',
      path: clean,
      exporterPage: 'dashboard',
      buyerPage: BUYER_PAGES.includes(sub) ? sub : 'dashboard',
    };
  }
  // Legacy exporter paths (/dashboard, /leads, /settings, etc.)
  const first = clean.slice(1) as NavPage;
  if (EXPORTER_PAGES.includes(first)) {
    return {
      area: 'exporter',
      path: `/exporter/${first}`,
      exporterPage: first,
      buyerPage: 'dashboard',
    };
  }
  return { area: 'public', path: clean, exporterPage: 'dashboard', buyerPage: 'dashboard' };
}

export default function App() {
  const [pathname, setPathname] = useState<string>(() => window.location.pathname || '/');
  const [authLoading, setAuthLoading] = useState(true);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [integrations, setIntegrations] = useState<IntegrationStatus>({
    geminiConfigured: false,
    gmailConfigured: false,
  });

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [leadsSearchQuery, setLeadsSearchQuery] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [verifyBannerDismissed, setVerifyBannerDismissed] = useState(false);
  const [resendingVerify, setResendingVerify] = useState(false);

  // Exporter modals & drawers
  const [leadModalOpen, setLeadModalOpen] = useState(false);
  const [editingLead, setEditingLead] = useState<Lead | null>(null);
  const [detailLeadId, setDetailLeadId] = useState<number | null>(null);
  const [preselectedOutreachIds, setPreselectedOutreachIds] = useState<number[]>([]);
  const [preselectedCampaignId, setPreselectedCampaignId] = useState<number | null>(null);
  const [preselectedDiscoveryProduct, setPreselectedDiscoveryProduct] = useState<{
    id: number;
    name: string;
    category: string;
    hs_code?: string;
  } | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const addToast = useCallback((type: ToastItem['type'], message: string) => {
    const id = nextToastId++;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const navigatePath = useCallback((target: string, replace = false) => {
    const pathOnly = target.split('?')[0] || '/';
    setPathname(pathOnly);
    const currentFull = window.location.pathname + window.location.search;
    if (currentFull !== target) {
      if (replace) window.history.replaceState({}, '', target);
      else window.history.pushState({}, '', target);
    }
  }, []);

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname || '/');
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Hydrate persistent session on startup
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await api.get<AuthResponse>('/api/auth/me');
        if (!active) return;
        setUser(res.user);
        if (res.integrations) setIntegrations(res.integrations);
      } catch {
        if (!active) return;
        setUser(null);
      } finally {
        if (active) setAuthLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Global 401 handler (session expired mid-use)
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
      navigatePath('/', true);
      addToast('warning', 'Your session has expired. Please sign in again.');
    });
    return () => setUnauthorizedHandler(null);
  }, [navigatePath, addToast]);

  const route = parseRoute(pathname);

  // Enforce role-based route redirects
  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      if (route.area === 'exporter') {
        navigatePath('/login/exporter', true);
      } else if (route.area === 'buyer') {
        navigatePath('/login/buyer', true);
      }
      return;
    }
    // Allow /verify-email and /reset-password to stay open even while signed in
    const cleanPath = '/' + pathname.replace(/^\/+|\/+$/g, '');
    if (cleanPath === '/verify-email' || cleanPath === '/reset-password') {
      return;
    }
    if (user.role === 'EXPORTER') {
      if (route.area === 'buyer') {
        navigatePath('/exporter/dashboard', true);
        addToast('info', 'Buyer-only section. Redirected to your Exporter dashboard.');
      } else if (route.area === 'public') {
        navigatePath('/exporter/dashboard', true);
      } else if (window.location.pathname !== route.path) {
        navigatePath(route.path, true);
      }
    } else if (user.role === 'BUYER') {
      if (route.area === 'exporter') {
        navigatePath('/buyer/dashboard', true);
        addToast('info', 'Exporter-only section. Redirected to your Buyer dashboard.');
      } else if (route.area === 'public') {
        navigatePath('/buyer/dashboard', true);
      } else if (window.location.pathname !== route.path) {
        navigatePath(route.path, true);
      }
    }
  }, [authLoading, user, route.area, route.path, navigatePath, addToast]);

  const handleAuthenticated = useCallback(
    (data: AuthResponse) => {
      setUser(data.user);
      setVerifyBannerDismissed(false);
      if (data.integrations) setIntegrations(data.integrations);
      setRefreshKey((k) => k + 1);
      const dest = data.user.role === 'EXPORTER' ? '/exporter/dashboard' : '/buyer/dashboard';
      navigatePath(dest, true);
      addToast('success', `Welcome, ${data.user.full_name}!`);
      if (data.verification && !data.verification.emailSent) {
        addToast('info', data.verification.message);
      }
    },
    [navigatePath, addToast]
  );

  const handleLogout = useCallback(async () => {
    try {
      await api.post('/api/auth/logout');
    } catch {
      // Clear local state even if request fails
    }
    setUser(null);
    setMobileMenuOpen(false);
    setDetailLeadId(null);
    setLeadModalOpen(false);
    navigatePath('/', true);
    addToast('info', 'You have been signed out.');
  }, [navigatePath, addToast]);

  const loadHealth = useCallback(async () => {
    try {
      const res = await api.get<{ integrations?: IntegrationStatus }>('/api/health');
      if (res.integrations) setIntegrations(res.integrations);
    } catch {
      // Non-fatal
    }
  }, []);

  const bumpRefresh = useCallback(() => {
    setRefreshKey((k) => k + 1);
    if (user?.role === 'EXPORTER') loadHealth();
  }, [loadHealth, user?.role]);

  const navigateExporter = useCallback(
    (page: NavPage) => navigatePath(`/exporter/${page}`),
    [navigatePath]
  );

  const navigateBuyer = useCallback(
    (page: BuyerNavPage) => navigatePath(`/buyer/${page}`),
    [navigatePath]
  );

  const handleGlobalSearchSubmit = () => {
    setLeadsSearchQuery(globalSearch);
    navigateExporter('leads');
  };

  const handleOpenAddLead = () => {
    setEditingLead(null);
    setLeadModalOpen(true);
  };

  const handleOpenEditLead = (lead: Lead) => {
    setEditingLead(lead);
    setLeadModalOpen(true);
  };

  const handleLeadSaved = (saved: Lead, isEdit: boolean) => {
    addToast(
      'success',
      isEdit
        ? `Updated ${saved.company_name}.`
        : `Added ${saved.buyer_name ? `${saved.buyer_name} (${saved.company_name})` : saved.company_name}.`
    );
    bumpRefresh();
  };

  const handleVerifySingleLead = async (leadId: number) => {
    try {
      const res = await api.post<{
        results: Array<{ status: string; reason: string }>;
      }>('/api/verification/verify', { leadIds: [leadId] });
      const r = res.results[0];
      if (r) addToast('info', `Verification result: ${r.status} — ${r.reason}`);
      bumpRefresh();
    } catch (err: unknown) {
      addToast('error', (err as Error).message || 'Verification failed.');
    }
  };

  const handleComposeForLeadIds = (ids: number[], campaignId?: number) => {
    setPreselectedOutreachIds(ids);
    setPreselectedCampaignId(campaignId ?? null);
    navigateExporter('outreach');
  };

  const clearPreselected = useCallback(() => {
    setPreselectedOutreachIds([]);
    setPreselectedCampaignId(null);
  }, []);

  const handleResendVerification = async () => {
    setResendingVerify(true);
    try {
      const res = await api.post<{ message: string; alreadyVerified?: boolean }>(
        '/api/auth/verify-email/resend'
      );
      if (res.alreadyVerified) {
        setUser((prev) => (prev ? { ...prev, email_verified: true } : prev));
        addToast('success', res.message);
      } else {
        addToast('success', res.message);
      }
    } catch (err: unknown) {
      addToast('warning', (err as Error).message || 'Could not send verification email.');
    } finally {
      setResendingVerify(false);
    }
  };

  const renderVerifyBanner = () => {
    if (!user || user.email_verified !== false || verifyBannerDismissed) return null;
    return (
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-lg border border-amber-200/90 bg-amber-50/90 px-3 py-1.5 text-xs text-amber-950">
        <div className="flex min-w-0 items-center gap-2">
          <Mail className="h-3.5 w-3.5 shrink-0 text-amber-600" />
          <span className="truncate">
            Email not verified (<strong className="font-semibold">{user.email}</strong>).
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={resendingVerify}
            onClick={handleResendVerification}
            className="rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-medium text-amber-900 transition hover:bg-amber-100/70 disabled:opacity-50"
          >
            {resendingVerify ? 'Sending...' : 'Resend verification'}
          </button>
          <button
            type="button"
            onClick={() => setVerifyBannerDismissed(true)}
            aria-label="Dismiss verification notice"
            className="rounded p-1 text-amber-700 hover:bg-amber-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  };

  // Loading session state
  if (authLoading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#0B1221] text-white">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-600 shadow-lg">
          <Globe className="h-6 w-6 text-white" />
        </div>
        <div className="mt-4 flex items-center gap-2 text-sm text-slate-300">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
          <span>Loading ExportSphere...</span>
        </div>
      </div>
    );
  }

  const cleanTop = '/' + pathname.replace(/^\/+|\/+$/g, '');
  if (cleanTop === '/verify-email') {
    return (
      <>
        <VerifyEmailPage
          onVerified={() => setUser((prev) => (prev ? { ...prev, email_verified: true } : prev))}
          onNavigatePath={navigatePath}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }
  if (cleanTop === '/reset-password') {
    return (
      <>
        <ResetPasswordPage onNavigatePath={navigatePath} />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  // Unauthenticated Auth Routes
  if (!user) {
    return (
      <>
        {cleanTop === '/login/exporter' ? (
          <LoginPage
            role="EXPORTER"
            onAuthenticated={handleAuthenticated}
            onNavigatePath={navigatePath}
          />
        ) : cleanTop === '/register/exporter' ? (
          <RegisterPage
            role="EXPORTER"
            onAuthenticated={handleAuthenticated}
            onNavigatePath={navigatePath}
          />
        ) : cleanTop === '/login/buyer' ? (
          <LoginPage
            role="BUYER"
            onAuthenticated={handleAuthenticated}
            onNavigatePath={navigatePath}
          />
        ) : cleanTop === '/register/buyer' ? (
          <RegisterPage
            role="BUYER"
            onAuthenticated={handleAuthenticated}
            onNavigatePath={navigatePath}
          />
        ) : cleanTop === '/forgot-password' ? (
          <ForgotPasswordPage onNavigatePath={navigatePath} />
        ) : (
          <PortalLandingPage onNavigatePath={navigatePath} />
        )}
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  // Authenticated BUYER Shell
  if (user.role === 'BUYER') {
    const activeBuyerPage = route.buyerPage;
    const meta = BUYER_PAGE_META[activeBuyerPage];
    return (
      <div className="flex h-screen w-full overflow-hidden bg-slate-50">
        <BuyerSidebar
          activePage={activeBuyerPage}
          onNavigate={navigateBuyer}
          user={user}
          onLogout={handleLogout}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-slate-200/80 bg-white/95 px-4 py-3 backdrop-blur sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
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
            <NotificationBell refreshKey={refreshKey} onNavigatePath={navigatePath} />
          </header>
          <main className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
            <div className="mx-auto max-w-[1280px]">
              {renderVerifyBanner()}
              {activeBuyerPage === 'dashboard' && (
                <BuyerDashboardPage onNavigate={navigateBuyer} refreshKey={refreshKey} />
              )}
              {activeBuyerPage === 'profile' && (
                <BuyerProfilePage
                  onToast={addToast}
                  onUserUpdated={setUser}
                  onProfileSaved={() => setRefreshKey((k) => k + 1)}
                />
              )}
              {activeBuyerPage === 'marketplace' && (
                <BuyerMarketplacePage
                  onToast={addToast}
                  onDataChanged={() => setRefreshKey((k) => k + 1)}
                />
              )}
              {activeBuyerPage === 'rfqs' && (
                <BuyerRfqsPage
                  onNavigate={navigateBuyer}
                  onToast={addToast}
                  onDataChanged={() => setRefreshKey((k) => k + 1)}
                />
              )}
            </div>
          </main>
        </div>
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </div>
    );
  }

  // Authenticated EXPORTER Shell (all 8 existing modules + Exporter Profile)
  const activePage = route.exporterPage;
  return (
    <div className="flex h-screen w-full overflow-hidden bg-slate-50">
      <Sidebar
        activePage={activePage}
        onNavigate={navigateExporter}
        integrations={integrations}
        user={user}
        onLogout={handleLogout}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Topbar
          activePage={activePage}
          globalSearch={globalSearch}
          onGlobalSearchChange={setGlobalSearch}
          onGlobalSearchSubmit={handleGlobalSearchSubmit}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onQuickAddLead={handleOpenAddLead}
          onNavigatePath={navigatePath}
          refreshKey={refreshKey}
        />

        <main className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          <div className="mx-auto max-w-[1440px]">
            {renderVerifyBanner()}
            {activePage === 'dashboard' && (
              <DashboardPage
                onNavigate={navigateExporter}
                onOpenLead={(id) => setDetailLeadId(id)}
                refreshKey={refreshKey}
              />
            )}
            {activePage === 'products' && (
              <ExporterProductsPage
                onToast={addToast}
                onFindBuyers={(product) => {
                  setPreselectedDiscoveryProduct(product);
                  navigateExporter('discovery');
                }}
              />
            )}
            {activePage === 'rfqs' && (
              <ExporterRfqsPage
                onToast={addToast}
                onNavigate={navigateExporter}
                onDataChanged={bumpRefresh}
              />
            )}
            {activePage === 'discovery' && (
              <BuyerDiscoveryPage
                onToast={addToast}
                onLeadsImported={bumpRefresh}
                onNavigate={navigateExporter}
                preselectedProduct={preselectedDiscoveryProduct}
                onClearPreselectedProduct={() => setPreselectedDiscoveryProduct(null)}
              />
            )}
            {activePage === 'research' && (
              <ManualResearchPage
                onToast={addToast}
                onDataChanged={bumpRefresh}
                onNavigate={navigateExporter}
                refreshKey={refreshKey}
              />
            )}
            {activePage === 'trade' && (
              <TradeIntelligencePage onToast={addToast} onNavigate={navigateExporter} />
            )}
            {activePage === 'leads' && (
              <LeadManagementPage
                initialSearch={leadsSearchQuery}
                refreshKey={refreshKey}
                onAddLead={handleOpenAddLead}
                onEditLead={handleOpenEditLead}
                onOpenLead={(id) => setDetailLeadId(id)}
                onComposeForLeads={(leads) => handleComposeForLeadIds(leads.map((l) => l.id))}
                onNavigate={navigateExporter}
                onToast={addToast}
                onDataChanged={bumpRefresh}
              />
            )}
            {activePage === 'classification' && (
              <AiClassificationPage
                onNavigate={navigateExporter}
                onToast={addToast}
                onDataChanged={bumpRefresh}
                refreshKey={refreshKey}
              />
            )}
            {activePage === 'verification' && (
              <EmailVerificationPage
                onToast={addToast}
                onDataChanged={bumpRefresh}
                refreshKey={refreshKey}
              />
            )}
            {activePage === 'outreach' && (
              <EmailOutreachPage
                preselectedLeadIds={preselectedOutreachIds}
                preselectedCampaignId={preselectedCampaignId}
                onClearPreselected={clearPreselected}
                onNavigate={navigateExporter}
                onToast={addToast}
                onDataChanged={bumpRefresh}
                refreshKey={refreshKey}
              />
            )}
            {activePage === 'campaigns' && (
              <CampaignsPage
                onToast={addToast}
                onDataChanged={bumpRefresh}
                onComposeForLeadIds={handleComposeForLeadIds}
                refreshKey={refreshKey}
              />
            )}
            {activePage === 'profile' && (
              <ExporterProfilePage onToast={addToast} onUserUpdated={setUser} />
            )}
            {activePage === 'settings' && (
              <SettingsPage onToast={addToast} onSettingsChanged={bumpRefresh} />
            )}
          </div>
        </main>
      </div>

      <LeadFormModal
        open={leadModalOpen}
        onClose={() => setLeadModalOpen(false)}
        lead={editingLead}
        onSaved={handleLeadSaved}
      />

      <LeadDetailDrawer
        leadId={detailLeadId}
        onClose={() => setDetailLeadId(null)}
        onEdit={(lead) => {
          setDetailLeadId(null);
          handleOpenEditLead(lead);
        }}
        onComposeEmail={(lead) => handleComposeForLeadIds([lead.id])}
        onVerifyEmail={handleVerifySingleLead}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
