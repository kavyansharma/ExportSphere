import { useEffect, useRef, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Database,
  ExternalLink,
  FileText,
  Globe,
  Mail,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Upload,
  AlertTriangle,
} from 'lucide-react';
import type { AppSettings } from '../types';
import { api } from '../lib/api';
import { formatBytes, formatDateTime } from '../lib/utils';
import { Badge } from '../components/ui/Badge';
import { ErrorState, LoadingState } from '../components/ui/States';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';

type SettingsTab = 'company' | 'pdf' | 'gemini' | 'gmail' | 'providers' | 'database';

export function SettingsPage({
  onToast,
  onSettingsChanged,
}: {
  onToast: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
  onSettingsChanged: () => void;
}) {
  const [tab, setTab] = useState<SettingsTab>('company');
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Editable states
  const [company, setCompany] = useState<AppSettings['company'] | null>(null);
  const [geminiModel, setGeminiModel] = useState('gemini-2.5-flash');
  const [geminiTemp, setGeminiTemp] = useState(0.2);
  const [savingCompany, setSavingCompany] = useState(false);
  const [savingGemini, setSavingGemini] = useState(false);
  const [testingGemini, setTestingGemini] = useState(false);
  const [geminiTestMsg, setGeminiTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [testingGmail, setTestingGmail] = useState(false);
  const [gmailTestMsg, setGmailTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [testingProvider, setTestingProvider] = useState<string | null>(null);
  const [providerTestMsgs, setProviderTestMsgs] = useState<
    Record<string, { ok: boolean; text: string }>
  >({});
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'reset' | 'clear' | null>(null);
  const [dbBusy, setDbBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get<AppSettings>('/api/settings');
      setSettings(res);
      setCompany(res.company);
      setGeminiModel(res.gemini.model);
      setGeminiTemp(res.gemini.temperature);
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to load settings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const saveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company) return;
    if (company.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(company.email.trim())) {
      onToast('error', 'Please enter a valid company email address.');
      return;
    }
    if (company.website.trim() && !/^https?:\/\/.+/i.test(company.website.trim())) {
      onToast('error', 'Company website must start with http:// or https://.');
      return;
    }
    setSavingCompany(true);
    try {
      await api.put('/api/settings/company', company);
      onToast('success', 'Company profile saved.');
      onSettingsChanged();
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Save failed.');
    } finally {
      setSavingCompany(false);
    }
  };

  const saveGeminiPrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingGemini(true);
    try {
      await api.put('/api/settings/gemini', { model: geminiModel, temperature: geminiTemp });
      onToast('success', 'Gemini model preferences saved.');
      await load();
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Save failed.');
    } finally {
      setSavingGemini(false);
    }
  };

  const runGeminiTest = async () => {
    setTestingGemini(true);
    setGeminiTestMsg(null);
    try {
      const res = await api.post<{ connected: boolean; message: string }>(
        '/api/settings/test-gemini',
        { model: geminiModel }
      );
      setGeminiTestMsg({ ok: res.connected, text: res.message });
    } catch (err: unknown) {
      setGeminiTestMsg({ ok: false, text: (err as Error).message });
    } finally {
      setTestingGemini(false);
    }
  };

  const runGmailTest = async () => {
    setTestingGmail(true);
    setGmailTestMsg(null);
    try {
      const res = await api.post<{ connected: boolean; message: string }>(
        '/api/settings/test-gmail'
      );
      setGmailTestMsg({ ok: res.connected, text: res.message });
    } catch (err: unknown) {
      setGmailTestMsg({ ok: false, text: (err as Error).message });
    } finally {
      setTestingGmail(false);
    }
  };

  const runProviderTest = async (provider: 'google_places' | 'un_comtrade' | 'us_census' | 'hunter') => {
    setTestingProvider(provider);
    try {
      const res = await api.post<{ connected: boolean; message: string }>(
        '/api/settings/test-provider',
        { provider }
      );
      setProviderTestMsgs((prev) => ({
        ...prev,
        [provider]: { ok: res.connected, text: res.message },
      }));
    } catch (err: unknown) {
      setProviderTestMsgs((prev) => ({
        ...prev,
        [provider]: { ok: false, text: (err as Error).message },
      }));
    } finally {
      setTestingProvider(null);
    }
  };

  const handlePdfUpload = async (file: File | undefined) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      onToast('error', 'Please select a valid PDF file.');
      return;
    }
    setUploadingPdf(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      await api.upload('/api/settings/presentation-pdf', fd);
      onToast('success', `Uploaded "${file.name}".`);
      await load();
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Upload failed.');
    } finally {
      setUploadingPdf(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const removePdf = async () => {
    try {
      await api.delete('/api/settings/presentation-pdf');
      onToast('info', 'Presentation PDF removed.');
      await load();
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Remove failed.');
    }
  };

  const runDbAction = async () => {
    if (!confirmAction) return;
    setDbBusy(true);
    try {
      const endpoint =
        confirmAction === 'reset'
          ? '/api/settings/database/reset-sample'
          : '/api/settings/database/clear-sample';
      const res = await api.post<{ message: string }>(endpoint);
      onToast('success', res.message);
      setConfirmAction(null);
      await load();
      onSettingsChanged();
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Database action failed.');
    } finally {
      setDbBusy(false);
    }
  };

  if (loading) return <LoadingState message="Loading settings..." />;
  if (error || !settings || !company) return <ErrorState message={error} onRetry={load} />;

  const tabs: Array<{ id: SettingsTab; label: string; icon: typeof Building2 }> = [
    { id: 'company', label: 'Company Profile', icon: Building2 },
    { id: 'pdf', label: 'Presentation PDF', icon: FileText },
    { id: 'gemini', label: 'Gemini API', icon: Sparkles },
    { id: 'gmail', label: 'Gmail API', icon: Mail },
    { id: 'providers', label: 'Discovery & Trade APIs', icon: Globe },
    { id: 'database', label: 'Database', icon: Database },
  ];

  const inputCls =
    'mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none';

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Side Tabs */}
      <div className="space-y-1 rounded-xl border border-slate-200/80 bg-white p-2.5 lg:col-span-3 lg:self-start">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                active
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Icon className={`h-4 w-4 ${active ? 'text-white' : 'text-slate-400'}`} />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Panel */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] lg:col-span-9">
        {tab === 'company' && (
          <form onSubmit={saveCompany} className="space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Company Profile</h2>
              <p className="text-xs text-slate-500">
                Used in outreach personalization tags (<code>{'{{sender_company}}'}</code>) and email
                signatures.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="text-xs font-medium text-slate-700">Company Name</label>
                <input
                  type="text"
                  value={company.name}
                  onChange={(e) => setCompany({ ...company, name: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">Primary Contact Name</label>
                <input
                  type="text"
                  value={company.contactName}
                  onChange={(e) => setCompany({ ...company, contactName: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">Business Email</label>
                <input
                  type="email"
                  value={company.email}
                  onChange={(e) => setCompany({ ...company, email: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">Phone</label>
                <input
                  type="text"
                  value={company.phone}
                  onChange={(e) => setCompany({ ...company, phone: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">Website</label>
                <input
                  type="text"
                  value={company.website}
                  onChange={(e) => setCompany({ ...company, website: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">IEC / Export Code</label>
                <input
                  type="text"
                  value={company.iecCode}
                  onChange={(e) => setCompany({ ...company, iecCode: e.target.value })}
                  className={inputCls}
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Registered Address</label>
              <input
                type="text"
                value={company.address}
                onChange={(e) => setCompany({ ...company, address: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Default Email Signature</label>
              <textarea
                rows={4}
                value={company.signature}
                onChange={(e) => setCompany({ ...company, signature: e.target.value })}
                className={inputCls}
              />
            </div>
            <div className="pt-2">
              <button
                type="submit"
                disabled={savingCompany}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                {savingCompany ? 'Saving...' : 'Save Company Profile'}
              </button>
            </div>
          </form>
        )}

        {tab === 'pdf' && (
          <div className="space-y-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Export Presentation PDF</h2>
              <p className="text-xs text-slate-500">
                Upload your company catalog or export presentation (PDF, max 15 MB). It can be
                attached directly inside Email Outreach.
              </p>
            </div>

            {settings.presentationPdf ? (
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-100 text-indigo-600">
                    <FileText className="h-6 w-6" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {settings.presentationPdf.originalName}
                    </div>
                    <div className="text-xs text-slate-500">
                      {formatBytes(settings.presentationPdf.size)} · Uploaded{' '}
                      {formatDateTime(settings.presentationPdf.uploadedAt)}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href={settings.presentationPdf.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Preview PDF
                  </a>
                  <button
                    type="button"
                    onClick={removePdf}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
                No export presentation PDF uploaded yet.
              </div>
            )}

            <div>
              <input
                ref={fileRef}
                type="file"
                accept="application/pdf,.pdf"
                onChange={(e) => handlePdfUpload(e.target.files?.[0])}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingPdf}
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
              >
                <Upload className="h-4 w-4" />
                {uploadingPdf
                  ? 'Uploading...'
                  : settings.presentationPdf
                    ? 'Replace Presentation PDF'
                    : 'Upload Presentation PDF'}
              </button>
            </div>
          </div>
        )}

        {tab === 'gemini' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Gemini AI Integration</h2>
                <p className="text-xs text-slate-500">
                  API credentials are read strictly from server environment variables and never
                  stored in or sent to the browser.
                </p>
              </div>
              <Badge variant={settings.gemini.configured ? 'emerald' : 'amber'} dot>
                {settings.gemini.configured ? 'Connected (env)' : 'Not Configured'}
              </Badge>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
              <div className="font-semibold text-slate-800">Environment Variable (.env)</div>
              <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-900 p-3 font-mono text-slate-100">
{`GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=${geminiModel}`}
              </pre>
            </div>

            <form onSubmit={saveGeminiPrefs} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="text-xs font-medium text-slate-700">Preferred Model</label>
                <select
                  value={geminiModel}
                  onChange={(e) => setGeminiModel(e.target.value)}
                  className={inputCls}
                >
                  <option value="gemini-2.5-flash">gemini-2.5-flash (Recommended)</option>
                  <option value="gemini-2.5-pro">gemini-2.5-pro</option>
                  <option value="gemini-2.0-flash">gemini-2.0-flash</option>
                  <option value="gemini-2.0-flash-lite">gemini-2.0-flash-lite</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">
                  Temperature ({geminiTemp.toFixed(1)})
                </label>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.1}
                  value={geminiTemp}
                  onChange={(e) => setGeminiTemp(Number(e.target.value))}
                  className="mt-3 w-full accent-indigo-600"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
                <button
                  type="submit"
                  disabled={savingGemini}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  Save Preferences
                </button>
                <button
                  type="button"
                  disabled={testingGemini}
                  onClick={runGeminiTest}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${testingGemini ? 'animate-spin' : ''}`} />
                  Test Connection
                </button>
              </div>
            </form>

            {geminiTestMsg && (
              <div
                className={`flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
                  geminiTestMsg.ok
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-amber-200 bg-amber-50 text-amber-900'
                }`}
              >
                {geminiTestMsg.ok ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                )}
                <span>{geminiTestMsg.text}</span>
              </div>
            )}
          </div>
        )}

        {tab === 'gmail' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Gmail API Integration</h2>
                <p className="text-xs text-slate-500">
                  Phase 2 OAuth2 email sending. ExportSphere strictly blocks live sends until all
                  four server environment variables are configured.
                </p>
              </div>
              <Badge variant={settings.gmail.configured ? 'emerald' : 'amber'} dot>
                {settings.gmail.configured ? 'Connected (env)' : 'Not Configured'}
              </Badge>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {settings.gmail.envVars.map((envVar) => {
                const isMissing = settings.gmail.missing.includes(envVar);
                return (
                  <div
                    key={envVar}
                    className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs"
                  >
                    <code className="font-mono text-slate-800">{envVar}</code>
                    <Badge variant={isMissing ? 'amber' : 'emerald'}>
                      {isMissing ? 'Missing' : 'Set'}
                    </Badge>
                  </div>
                );
              })}
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
              <div className="font-semibold text-slate-800">Environment Variables (.env)</div>
              <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-900 p-3 font-mono text-slate-100">
{`GMAIL_CLIENT_ID=your_google_oauth_client_id
GMAIL_CLIENT_SECRET=your_google_oauth_client_secret
GMAIL_REFRESH_TOKEN=your_oauth_refresh_token
GMAIL_SENDER_EMAIL=exports@yourdomain.com`}
              </pre>
            </div>

            <button
              type="button"
              disabled={testingGmail}
              onClick={runGmailTest}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${testingGmail ? 'animate-spin' : ''}`} />
              Test Gmail Connection
            </button>

            {gmailTestMsg && (
              <div
                className={`flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
                  gmailTestMsg.ok
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-amber-200 bg-amber-50 text-amber-900'
                }`}
              >
                {gmailTestMsg.ok ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                )}
                <span>{gmailTestMsg.text}</span>
              </div>
            )}
          </div>
        )}

        {tab === 'providers' && (
          <div className="space-y-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Discovery &amp; Trade Intelligence APIs
              </h2>
              <p className="text-xs text-slate-500">
                All external API keys are read strictly from server environment variables (
                <code>.env</code>) and are never accepted or sent to the browser. Restart the server
                after editing <code>.env</code>.
              </p>
            </div>

            <div className="space-y-3">
              {settings.providers &&
                (
                  [
                    {
                      key: 'google_places' as const,
                      note: 'Required for Live Buyer Discovery. Billed as Text Search Enterprise SKU (~1,000 free calls/mo; Google Cloud billing account required) because website and phone fields are requested. Does not return emails. Restricted fields are cached max 24h; saving a lead stores only the place_id.',
                    },
                    {
                      key: 'un_comtrade' as const,
                      note: 'Official country-wise trade flows by HS code. Free key = 500 calls/day. Anonymous public preview (500 rows/call) works without a key.',
                    },
                    {
                      key: 'us_census' as const,
                      note: 'Optional free key for official monthly U.S. imports by HS code.',
                    },
                    {
                      key: 'hunter' as const,
                      note: 'Optional opt-in single-company domain email lookup (50 free credits/mo). Never auto-run in bulk.',
                    },
                  ] as const
                ).map(({ key, note }) => {
                  const info = settings.providers![key];
                  const msg = providerTestMsgs[key];
                  const busy = testingProvider === key;
                  return (
                    <div
                      key={key}
                      className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 text-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-slate-900">{info.label}</span>
                            <Badge variant={info.configured ? 'emerald' : 'amber'} dot>
                              {info.configured
                                ? 'Configured (env)'
                                : info.previewAvailable
                                  ? 'Preview Only (No Key)'
                                  : 'Not Configured'}
                            </Badge>
                            <code className="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-[11px] text-slate-800">
                              {info.envVar}
                            </code>
                          </div>
                          <p className="mt-1 text-slate-600">{info.capability}</p>
                          <p className="mt-0.5 text-[11px] text-slate-500">{note}</p>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => runProviderTest(key)}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        >
                          <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                          Test Connection
                        </button>
                      </div>
                      {msg && (
                        <div
                          className={`mt-2.5 flex items-start gap-2 rounded-lg border px-3 py-2 ${
                            msg.ok
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border-amber-200 bg-amber-50 text-amber-900'
                          }`}
                        >
                          {msg.ok ? (
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          ) : (
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                          )}
                          <span>{msg.text}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
              <div className="font-semibold text-slate-800">Environment Variables (.env)</div>
              <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-900 p-3 font-mono text-slate-100">
{`GOOGLE_PLACES_API_KEY=your_google_places_new_api_key
UN_COMTRADE_API_KEY=your_un_comtrade_subscription_key
US_CENSUS_API_KEY=your_us_census_api_key
HUNTER_API_KEY=your_hunter_io_api_key`}
              </pre>
            </div>
          </div>
        )}

        {tab === 'database' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Database &amp; Storage</h2>
                <p className="text-xs text-slate-500">
                  PostgreSQL is used automatically when <code>DATABASE_URL</code> is set. Otherwise,
                  data persists locally in SQLite.
                </p>
              </div>
              <Badge variant="blue" dot>
                {settings.database.label}
              </Badge>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
              <div className="text-slate-500">Connection / File Path</div>
              <div className="mt-1 break-all font-mono text-slate-800">
                {settings.database.location}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {[
                ['Total Leads', settings.database.counts.leads],
                ['Real Leads', settings.database.counts.realLeads],
                ['Sample Leads', settings.database.counts.sampleLeads],
                ['Discovery Catalog', settings.database.counts.discoveryCatalog],
                ['Campaigns', settings.database.counts.campaigns],
                ['Outreach Emails', settings.database.counts.outreachEmails],
              ].map(([label, val]) => (
                <div key={String(label)} className="rounded-xl border border-slate-200 p-3.5">
                  <div className="text-[11px] text-slate-500">{label}</div>
                  <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums">{val}</div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setConfirmAction('reset')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Load / Reset Sample Demo Data
              </button>
              <button
                type="button"
                onClick={() => setConfirmAction('clear')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3.5 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear Sample Data Only
              </button>
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmAction !== null}
        onClose={() => setConfirmAction(null)}
        onConfirm={runDbAction}
        loading={dbBusy}
        danger={confirmAction === 'clear'}
        title={
          confirmAction === 'reset' ? 'Reset Sample Demo Data' : 'Clear Sample Demo Data'
        }
        message={
          confirmAction === 'reset'
            ? 'This will restore all synthetic Sample leads, campaigns, and outreach records while keeping your Real records untouched.'
            : 'This will remove all synthetic Sample leads, campaigns, and outreach records. Your Real records will remain untouched.'
        }
        confirmLabel={confirmAction === 'reset' ? 'Reset Sample Data' : 'Clear Sample Data'}
      />
    </div>
  );
}
