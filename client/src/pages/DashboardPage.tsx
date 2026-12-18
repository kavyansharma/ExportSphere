import { useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
  AreaChart,
  Area,
} from 'recharts';
import {
  ArrowRight,
  BarChart3,
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock,
  Compass,
  Mail,
  Megaphone,
  MessageSquareText,
  Package,
  Plug,
  ShieldCheck,
  ThumbsUp,
  TrendingUp,
  Users,
} from 'lucide-react';
import type { DashboardData, NavPage } from '../types';
import { api } from '../lib/api';
import { formatDate, formatLocation } from '../lib/utils';
import { KpiCard } from '../components/ui/KpiCard';
import {
  Badge,
  RecordTypeBadge,
  classificationVariant,
  outreachVariant,
} from '../components/ui/Badge';
import { ErrorState, LoadingState } from '../components/ui/States';
import { SampleDataBanner } from '../components/ui/SampleDataBanner';

const CHART_COLORS = ['#4F46E5', '#2563EB', '#0EA5E9', '#6366F1', '#14B8A6', '#8B5CF6', '#64748B'];
const VERIFICATION_COLORS: Record<string, string> = {
  'Domain MX Verified': '#10B981',
  Verified: '#10B981',
  'Demo (Unverified)': '#F59E0B',
  Pending: '#FBBF24',
  Invalid: '#EF4444',
  Unknown: '#94A3B8',
};

function shortTick(value: unknown, max = 14): string {
  const s = String(value ?? '');
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function ChartEmpty({
  label = 'No data available yet.',
  hint,
  badge,
}: {
  label?: string;
  hint?: string;
  badge?: string;
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-4 text-center">
      <BarChart3 className="h-5 w-5 text-slate-300" />
      <p className="mt-2 text-xs font-medium text-slate-600">{label}</p>
      {hint && <p className="mt-1 max-w-xs text-[11px] leading-relaxed text-slate-400">{hint}</p>}
      {badge && (
        <span className="mt-2 inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[10px] font-medium text-amber-800">
          {badge}
        </span>
      )}
    </div>
  );
}

export function DashboardPage({
  onNavigate,
  onOpenLead,
  refreshKey,
}: {
  onNavigate: (page: NavPage) => void;
  onOpenLead: (id: number) => void;
  refreshKey: number;
}) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get<DashboardData>('/api/dashboard');
      setData(res);
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshKey]);

  if (loading) return <LoadingState message="Loading executive analytics..." />;
  if (error || !data) {
    return <ErrorState message={error || 'Unable to load dashboard.'} onRetry={load} />;
  }

  const { kpis, charts, recentLeads, recentOutreach } = data;
  const upcomingFollowups = data.upcomingFollowups || [];
  const integrationsMap = data.integrations || {};
  const integrationEntries = Object.entries(integrationsMap);
  const configuredCount = integrationEntries.filter(([, info]) => info.configured).length;
  const gmailConfigured = integrationsMap.gmail?.configured ?? false;
  const leadAcquisition = charts.leadAcquisition || [];
  const verificationChartData = charts.byVerification.map((entry) => ({
    ...entry,
    name: entry.name === 'Verified' ? 'Domain MX Verified' : entry.name,
  }));
  const replyRate = kpis.emailsSent > 0 ? Math.round((kpis.emailsReplied / kpis.emailsSent) * 100) : 0;
  const isEmptyWorkspace = kpis.totalBuyers === 0 && kpis.emailsSent === 0;
  const todayStr = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-5">
      {kpis.sampleBuyers > 0 && (
        <SampleDataBanner
          message={`Dashboard metrics currently include ${kpis.sampleBuyers} synthetic Sample buyer record${
            kpis.sampleBuyers === 1 ? '' : 's'
          } and ${kpis.realBuyers} Real record${
            kpis.realBuyers === 1 ? '' : 's'
          }. Sample outreach records are demonstration entries and do not represent live Gmail deliveries.`}
        />
      )}

      {isEmptyWorkspace && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-xl border border-indigo-200/80 bg-gradient-to-r from-indigo-50/75 via-white to-violet-50/50 px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="min-w-0 flex-1">
            <h2 className="text-xs font-semibold text-slate-900 sm:text-sm">
              Your exporter workspace starts clean (0 leads, 0 sent emails)
            </h2>
            <p className="mt-0.5 text-[11px] leading-snug text-slate-600 sm:text-xs">
              Zeros below reflect an empty private workspace — not an API outage. Add products,
              discover buyers, or explore trade demand to begin.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('products')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700"
            >
              <Package className="h-3.5 w-3.5" />
              Add Product
            </button>
            <button
              type="button"
              onClick={() => onNavigate('discovery')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <Compass className="h-3.5 w-3.5 text-indigo-600" />
              Discover Buyers
            </button>
            <button
              type="button"
              onClick={() => onNavigate('trade')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <TrendingUp className="h-3.5 w-3.5 text-violet-600" />
              Trade Intelligence
            </button>
          </div>
        </div>
      )}

      {/* KPI Cards (8 executive metrics — all from live database records) */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total Leads"
          value={kpis.totalBuyers}
          subtext={`${kpis.realBuyers} real · ${kpis.sampleBuyers} sample`}
          title="Open Lead Management"
          icon={<Users className="h-4.5 w-4.5" />}
          accent="indigo"
          onClick={() => onNavigate('leads')}
        />
        <KpiCard
          label="Qualified B2B Buyers"
          value={kpis.qualifiedB2bBuyers ?? kpis.b2bCompanies}
          subtext="Importers, wholesalers, distributors, retailers"
          title="Open AI Classification"
          icon={<Building2 className="h-4.5 w-4.5" />}
          accent="blue"
          onClick={() => onNavigate('classification')}
        />
        <KpiCard
          label="Verified Domains"
          value={kpis.verifiedEmailsReal}
          subtext={`${kpis.verifiedEmailsReal} real · ${kpis.verifiedEmailsSample} sample demo (DNS MX)`}
          title="Valid syntax and active domain DNS MX records (no SMTP mailbox probe)."
          icon={<ShieldCheck className="h-4.5 w-4.5" />}
          accent="emerald"
          onClick={() => onNavigate('verification')}
        />
        <KpiCard
          label="Emails Successfully Sent"
          value={kpis.emailsSentReal}
          subtext={
            gmailConfigured
              ? `${kpis.emailsSentReal} live · ${kpis.emailsSentSample} sample · ${kpis.emailsDraft} draft`
              : `${kpis.emailsSentReal} live · ${kpis.emailsDraft} draft · Gmail not configured`
          }
          title={
            gmailConfigured
              ? 'Emails confirmed sent via Gmail OAuth2'
              : 'Gmail OAuth2 is not configured; live sending is paused until added in .env'
          }
          icon={<Mail className="h-4.5 w-4.5" />}
          accent="sky"
          onClick={() => onNavigate('outreach')}
        />
        <KpiCard
          label="Buyer Responses"
          value={kpis.buyerResponses ?? kpis.emailsReplied}
          subtext={`${replyRate}% reply rate · ${kpis.interestedBuyers} engaged`}
          title="Open Email Outreach"
          icon={<ThumbsUp className="h-4.5 w-4.5" />}
          accent="violet"
          onClick={() => onNavigate('outreach')}
        />
        <KpiCard
          label="Follow-ups Due"
          value={kpis.followupsDue ?? kpis.pendingFollowups}
          subtext="Due today or marked follow-up pending"
          title="View follow-ups in Lead Management"
          icon={<Clock className="h-4.5 w-4.5" />}
          accent="amber"
          onClick={() => onNavigate('leads')}
        />
        <KpiCard
          label="Active Campaigns"
          value={kpis.activeCampaigns ?? 0}
          subtext="Currently running outreach campaigns"
          title="Open Campaign Management"
          icon={<Megaphone className="h-4.5 w-4.5" />}
          accent="indigo"
          onClick={() => onNavigate('campaigns')}
        />
        <KpiCard
          label="RFQs Received"
          value={kpis.rfqsReceived ?? 0}
          subtext={`${kpis.rfqsPending ?? 0} pending response · Open Buyer Inquiries`}
          title="Click to open Buyer Inquiries (RFQs)"
          icon={<MessageSquareText className="h-4.5 w-4.5" />}
          accent="blue"
          onClick={() => onNavigate('rfqs')}
        />
      </div>

      {/* Row 1 Charts: Outreach Performance + Email Verification Status */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="min-w-0 rounded-xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] xl:col-span-2">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Outreach Performance</h2>
              <p className="text-xs text-slate-500">Logged sent, replied, and bounced emails (last 4 weeks)</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('outreach')}
              className="shrink-0 text-xs font-medium text-indigo-600 hover:underline"
            >
              View Outreach →
            </button>
          </div>
          <div className="h-64 w-full">
            {charts.outreachPerformance.every((p) => p.sent === 0 && p.replied === 0 && p.bounced === 0) ? (
              <ChartEmpty
                label="No sent outreach activity in the last 4 weeks."
                hint={
                  gmailConfigured
                    ? 'Draft and send personalized outreach from Email Outreach to populate weekly trends.'
                    : 'Save drafts anytime in Email Outreach. Live sending activates after configuring Gmail OAuth2 in Settings.'
                }
                badge={!gmailConfigured ? 'Gmail API not configured (0 live sends)' : undefined}
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={charts.outreachPerformance} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="sentGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#4F46E5" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#4F46E5" stopOpacity={0.01} />
                    </linearGradient>
                    <linearGradient id="replyGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#10B981" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: 10,
                      border: '1px solid #E2E8F0',
                      fontSize: 12,
                      boxShadow: '0 4px 12px rgba(15,23,42,0.08)',
                    }}
                  />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, paddingTop: 6 }} />
                  <Area type="monotone" dataKey="sent" name="Sent" stroke="#4F46E5" strokeWidth={2} fill="url(#sentGrad)" />
                  <Area type="monotone" dataKey="replied" name="Replied" stroke="#10B981" strokeWidth={2} fill="url(#replyGrad)" />
                  <Area type="monotone" dataKey="bounced" name="Bounced" stroke="#EF4444" strokeWidth={1.5} fill="none" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="min-w-0 rounded-xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="mb-4 flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Email Verification Status</h2>
              <p className="text-xs text-slate-500">Syntax &amp; DNS MX check (built-in · no SMTP probe)</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('verification')}
              className="shrink-0 text-xs font-medium text-indigo-600 hover:underline"
            >
              Verify →
            </button>
          </div>
          <div className="h-64 w-full">
            {verificationChartData.length === 0 ? (
              <ChartEmpty
                label="No buyer emails to verify yet."
                hint="Zero activity: add or import a lead with an email address. DNS MX checking is built-in (no API key needed); SMTP mailbox probing is disabled."
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={verificationChartData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius="54%"
                    outerRadius="78%"
                    paddingAngle={3}
                  >
                    {verificationChartData.map((entry) => (
                      <Cell
                        key={entry.name}
                        fill={VERIFICATION_COLORS[entry.name] || '#94A3B8'}
                      />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ borderRadius: 10, border: '1px solid #E2E8F0', fontSize: 12 }} />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11, paddingTop: 4 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Row 2 Charts: Leads by Country, Product Category, Lead Sources */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        <div className="min-w-0 rounded-xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900">Leads by Country</h2>
            <p className="text-xs text-slate-500">Geographic export buyer distribution</p>
          </div>
          <div className="h-64 w-full">
            {charts.byCountry.length === 0 ? (
              <ChartEmpty label="No country data yet." hint="0 leads recorded in your workspace." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.byCountry.slice(0, 8)} layout="vertical" margin={{ top: 0, right: 16, left: 4, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={100}
                    tickFormatter={(v) => shortTick(v, 14)}
                    tick={{ fontSize: 11, fill: '#334155' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip contentStyle={{ borderRadius: 10, border: '1px solid #E2E8F0', fontSize: 12 }} />
                  <Bar dataKey="value" name="Buyers" fill="#2563EB" radius={[0, 6, 6, 0]} barSize={18} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="min-w-0 rounded-xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900">Leads by Product Category</h2>
            <p className="text-xs text-slate-500">Demand across export categories</p>
          </div>
          <div className="h-64 w-full">
            {charts.byCategory.length === 0 ? (
              <ChartEmpty label="No product category data yet." hint="0 leads recorded in your workspace." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.byCategory.slice(0, 8)} margin={{ top: 4, right: 8, left: -18, bottom: 34 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tickFormatter={(v) => shortTick(v, 14)}
                    tick={{ fontSize: 10, fill: '#475569' }}
                    angle={-25}
                    textAnchor="end"
                    interval={0}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: 10, border: '1px solid #E2E8F0', fontSize: 12 }} />
                  <Bar dataKey="value" name="Buyers" radius={[6, 6, 0, 0]} barSize={24}>
                    {charts.byCategory.slice(0, 8).map((entry, idx) => (
                      <Cell key={entry.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="min-w-0 rounded-xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:col-span-2 xl:col-span-1">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900">Lead Sources</h2>
            <p className="text-xs text-slate-500">Acquisition channels</p>
          </div>
          <div className="h-64 w-full">
            {charts.bySource.length === 0 ? (
              <ChartEmpty label="No lead source data yet." hint="0 leads recorded in your workspace." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={charts.bySource}
                    dataKey="value"
                    nameKey="name"
                    outerRadius="72%"
                    paddingAngle={2}
                  >
                    {charts.bySource.map((entry, idx) => (
                      <Cell key={entry.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ borderRadius: 10, border: '1px solid #E2E8F0', fontSize: 12 }} />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11, paddingTop: 4 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Row 3: Lead Acquisition + Classification Breakdown */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="min-w-0 rounded-xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900">Lead Acquisition</h2>
            <p className="text-xs text-slate-500">New leads added to your workspace (last 4 weeks)</p>
          </div>
          <div className="h-60 w-full">
            {leadAcquisition.every((p) => p.leads === 0) ? (
              <ChartEmpty label="No leads added in the last 4 weeks." hint="Zero new leads recorded this month." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={leadAcquisition} margin={{ top: 4, right: 12, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: 10, border: '1px solid #E2E8F0', fontSize: 12 }} />
                  <Bar dataKey="leads" name="New Leads" fill="#4F46E5" radius={[6, 6, 0, 0]} barSize={32} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="min-w-0 rounded-xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="mb-4 flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Lead Classification Breakdown</h2>
              <p className="text-xs text-slate-500">Buyer types across your private lead list</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('classification')}
              className="shrink-0 text-xs font-medium text-indigo-600 hover:underline"
            >
              Classify →
            </button>
          </div>
          <div className="h-60 w-full">
            {charts.byClassification.length === 0 ? (
              <ChartEmpty label="No classified leads yet." hint="0 leads recorded in your workspace." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.byClassification} layout="vertical" margin={{ top: 0, right: 16, left: 4, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={132}
                    tickFormatter={(v) => shortTick(v, 19)}
                    tick={{ fontSize: 11, fill: '#334155' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip contentStyle={{ borderRadius: 10, border: '1px solid #E2E8F0', fontSize: 12 }} />
                  <Bar dataKey="value" name="Leads" fill="#6366F1" radius={[0, 6, 6, 0]} barSize={16} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Row 4: Upcoming Follow-ups + Integration Status */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] xl:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-amber-600" />
              <h2 className="text-sm font-semibold text-slate-900">Upcoming &amp; Pending Follow-ups</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('leads')}
              className="text-xs font-medium text-indigo-600 hover:underline"
            >
              Manage in Leads →
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {upcomingFollowups.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-slate-500">
                No follow-ups scheduled. Set a follow-up date on any lead or when composing outreach.
              </div>
            ) : (
              upcomingFollowups.map((item) => {
                const overdue = Boolean(item.follow_up_date && item.follow_up_date <= todayStr);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onOpenLead(item.id)}
                    className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left transition hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-slate-900">{item.company_name}</div>
                      <p className="truncate text-xs text-slate-500">
                        {item.buyer_name || 'Contact'} · {item.country} · {item.product_interest}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Badge variant={overdue ? 'red' : 'amber'}>
                        {item.follow_up_date ? (overdue ? `Due ${item.follow_up_date}` : item.follow_up_date) : 'Pending'}
                      </Badge>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex items-start justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
            <div>
              <div className="flex items-center gap-2">
                <Plug className="h-4 w-4 text-indigo-600" />
                <h2 className="text-sm font-semibold text-slate-900">Integration Status</h2>
                {integrationEntries.length > 0 && (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 tabular-nums">
                    {configuredCount}/{integrationEntries.length}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500">
                External APIs — not configured means paused, not zero demand
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="shrink-0 text-xs font-medium text-indigo-600 hover:underline"
            >
              Settings →
            </button>
          </div>
          <div className="flex-1 divide-y divide-slate-100">
            {integrationEntries.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-slate-500">
                Open Settings to inspect API configuration.
              </div>
            ) : (
              integrationEntries.map(([key, info]) => (
                <div key={key} className="flex items-center justify-between gap-2 px-5 py-2.5 text-xs">
                  <span className="font-medium text-slate-700">{info.label}</span>
                  {info.configured ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-200/80">
                      <CheckCircle2 className="h-3 w-3" /> Configured
                    </span>
                  ) : info.previewAvailable ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700 ring-1 ring-sky-200/80">
                      <span className="h-1.5 w-1.5 rounded-full bg-sky-500" /> Preview only
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-amber-200/80">
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> Unavailable
                    </span>
                  )}
                </div>
              ))
            )}
          </div>
          <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-2 text-[10px] leading-snug text-slate-500">
            Core features (Leads, Products, RFQs, DNS MX check) work without external API keys.
          </div>
        </div>
      </div>

      {/* Bottom Tables: Recent Leads + Recent Outreach */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">Recent Buyers</h2>
            <button
              type="button"
              onClick={() => onNavigate('leads')}
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline"
            >
              View all <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {recentLeads.length === 0 ? (
              <div className="flex flex-col items-center px-5 py-10 text-center">
                <Users className="h-6 w-6 text-slate-300" />
                <p className="mt-2 text-sm font-medium text-slate-700">No buyers saved yet</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Add a lead manually or explore the Buyer Discovery tab.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('discovery')}
                  className="mt-3 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-indigo-600 hover:bg-indigo-50"
                >
                  Open Buyer Discovery →
                </button>
              </div>
            ) : (
              recentLeads.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => onOpenLead(l.id)}
                  className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left transition hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium text-slate-900">
                        {l.company_name}
                      </span>
                      <RecordTypeBadge isSample={l.is_sample} />
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {l.buyer_name || 'Unnamed contact'} · {formatLocation(l.city, l.state, l.country)}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <Badge variant={classificationVariant(l.ai_classification)}>
                      {l.ai_classification}
                    </Badge>
                    <span className="text-[11px] text-slate-400">{l.product_interest}</span>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">Recent Outreach Activity</h2>
            <button
              type="button"
              onClick={() => onNavigate('outreach')}
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline"
            >
              Open outreach <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {recentOutreach.length === 0 ? (
              <div className="flex flex-col items-center px-5 py-10 text-center">
                <Mail className="h-6 w-6 text-slate-300" />
                <p className="mt-2 text-sm font-medium text-slate-700">No outreach logged yet</p>
                <p className="mt-0.5 max-w-xs text-xs text-slate-500">
                  {gmailConfigured
                    ? 'Draft and send personalized emails from Email Outreach.'
                    : 'Zero drafts or sends recorded. Live Gmail sending is paused until configured in Settings.'}
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('outreach')}
                  className="mt-3 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-indigo-600 hover:bg-indigo-50"
                >
                  Compose Draft →
                </button>
              </div>
            ) : (
              recentOutreach.map((em) => (
                <div key={em.id} className="flex items-start justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium text-slate-900">
                        {em.company_name}
                      </span>
                      <RecordTypeBadge isSample={em.is_sample} />
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-600">{em.subject}</p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      To: {em.recipient_name} · {formatDate(em.sent_at || em.created_at)}
                    </p>
                  </div>
                  <Badge variant={outreachVariant(em.status)} dot>
                    {em.status}
                  </Badge>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
