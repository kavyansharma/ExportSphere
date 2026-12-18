import { ArrowRight, Building2, Globe, ShieldCheck, ShoppingBag, Sparkles } from 'lucide-react';

export function PortalLandingPage({
  onNavigatePath,
}: {
  onNavigatePath: (path: string) => void;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-[#0B1221] text-white">
      {/* Header */}
      <header className="border-b border-slate-800/80 px-6 py-4">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 shadow-lg shadow-indigo-950/60">
              <Globe className="h-5 w-5 text-white" />
            </div>
            <div>
              <div className="text-base font-bold tracking-tight">ExportSphere</div>
              <div className="text-[11px] text-slate-400">International B2B Export Marketplace</div>
            </div>
          </div>
          <div className="hidden items-center gap-2 text-xs text-slate-400 sm:flex">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <span>Role-based secure portals for Exporters &amp; Buyers</span>
          </div>
        </div>
      </header>

      {/* Main Hero */}
      <main className="flex flex-1 items-center px-6 py-12">
        <div className="mx-auto w-full max-w-5xl">
          <div className="mx-auto max-w-2xl text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-300">
              <Sparkles className="h-3.5 w-3.5" />
              Connecting Indian Exporters &amp; Global B2B Buyers
            </span>
            <h1 className="mt-4 text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Choose your ExportSphere portal
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">
              Dedicated workspaces for Indian handicraft, singing bowl, home decor, and lighting
              exporters and the international wholesalers, importers, and retailers who source from
              them.
            </p>
          </div>

          {/* Two-Sided Role Cards */}
          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
            {/* Exporter Card */}
            <div className="flex flex-col rounded-2xl border border-slate-800 bg-slate-900/70 p-7 shadow-xl transition hover:border-indigo-500/50">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-600/20 text-indigo-400">
                <Building2 className="h-6 w-6" />
              </div>
              <h2 className="mt-5 text-xl font-semibold text-white">For Exporters</h2>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-slate-300">
                Discover international buyers, manage leads, verify emails, classify B2B prospects,
                run campaigns, and manage your export profile.
              </p>
              <ul className="mt-5 space-y-2 text-xs text-slate-400">
                <li>• Executive analytics dashboard &amp; buyer discovery</li>
                <li>• Lead CRM, email verification &amp; Gemini-ready classification</li>
                <li>• Outreach composer with PDF catalog attachments</li>
              </ul>
              <div className="mt-7 flex flex-col gap-2.5 sm:flex-row">
                <button
                  type="button"
                  onClick={() => onNavigatePath('/login/exporter')}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500"
                >
                  Exporter Sign In
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigatePath('/register/exporter')}
                  className="inline-flex flex-1 items-center justify-center rounded-xl border border-slate-700 bg-slate-800/70 px-4 py-2.5 text-sm font-semibold text-slate-100 transition hover:bg-slate-800"
                >
                  Register Exporter
                </button>
              </div>
            </div>

            {/* Buyer Card */}
            <div className="flex flex-col rounded-2xl border border-slate-800 bg-slate-900/70 p-7 shadow-xl transition hover:border-sky-500/50">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-sky-500/20 text-sky-400">
                <ShoppingBag className="h-6 w-6" />
              </div>
              <h2 className="mt-5 text-xl font-semibold text-white">For International Buyers</h2>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-slate-300">
                Create your verified B2B sourcing profile, define your product categories and buyer
                type, and prepare for direct supplier discovery and RFQs.
              </p>
              <ul className="mt-5 space-y-2 text-xs text-slate-400">
                <li>• Dedicated buyer dashboard &amp; sourcing profile</li>
                <li>• Product interest &amp; business classification setup</li>
                <li>• Ready for verified supplier catalog &amp; RFQs (Phase 2)</li>
              </ul>
              <div className="mt-7 flex flex-col gap-2.5 sm:flex-row">
                <button
                  type="button"
                  onClick={() => onNavigatePath('/login/buyer')}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-500"
                >
                  Buyer Sign In
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigatePath('/register/buyer')}
                  className="inline-flex flex-1 items-center justify-center rounded-xl border border-slate-700 bg-slate-800/70 px-4 py-2.5 text-sm font-semibold text-slate-100 transition hover:bg-slate-800"
                >
                  Register Buyer
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-800/80 px-6 py-4 text-center text-xs text-slate-500">
        ExportSphere · Phase 1 Role-Based Authentication · No hardcoded demo accounts — register your
        account to begin.
      </footer>
    </div>
  );
}
