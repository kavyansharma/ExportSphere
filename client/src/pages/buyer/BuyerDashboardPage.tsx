import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  CheckCircle2,
  Clock,
  FileText,
  MapPin,
  Store,
  Tag,
  UserCheck,
} from 'lucide-react';
import type { BuyerDashboardData, BuyerNavPage } from '../../types';
import { api } from '../../lib/api';
import { formatLocation } from '../../lib/utils';
import { KpiCard } from '../../components/ui/KpiCard';
import { Badge } from '../../components/ui/Badge';
import { ErrorState, LoadingState } from '../../components/ui/States';

export function BuyerDashboardPage({
  onNavigate,
  refreshKey,
}: {
  onNavigate: (page: BuyerNavPage) => void;
  refreshKey: number;
}) {
  const [data, setData] = useState<BuyerDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get<BuyerDashboardData>('/api/buyer/dashboard');
      setData(res);
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to load buyer dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshKey]);

  if (loading) return <LoadingState message="Loading your buyer dashboard..." />;
  if (error || !data) return <ErrorState message={error} onRetry={load} />;

  const { user, profile, summary, roadmap } = data;

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="sky" dot>
                Buyer Portal
              </Badge>
              <Badge variant="blue">{profile.buyer_type}</Badge>
            </div>
            <h2 className="mt-2.5 text-xl font-bold tracking-tight text-slate-900">
              Welcome, {user.full_name}
            </h2>
            <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600">
              <span className="font-medium text-slate-800">{profile.company_name}</span>
              <span>·</span>
              <MapPin className="h-3.5 w-3.5 text-slate-400" />
              <span>{formatLocation(profile.city, profile.state, profile.country)}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('profile')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700"
          >
            <UserCheck className="h-4 w-4" />
            {summary.profileCompletion < 100 ? 'Complete Sourcing Profile' : 'Edit Sourcing Profile'}
          </button>
        </div>

        {/* Profile Completion Progress */}
        <div className="mt-5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-600">Sourcing Profile Completion</span>
            <span className="font-semibold text-slate-900 tabular-nums">
              {summary.profileCompletion}%
            </span>
          </div>
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-blue-600 transition-all"
              style={{ width: `${summary.profileCompletion}%` }}
            />
          </div>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Profile Completion"
          value={`${summary.profileCompletion}%`}
          subtext="Higher completion improves supplier matching"
          icon={<UserCheck className="h-5 w-5" />}
          accent="blue"
          onClick={() => onNavigate('profile')}
        />
        <KpiCard
          label="Product Categories"
          value={summary.interestedCategoriesCount}
          subtext="Selected sourcing categories"
          icon={<Tag className="h-5 w-5" />}
          accent="indigo"
          onClick={() => onNavigate('profile')}
        />
        <KpiCard
          label="Saved Products"
          value={summary.savedSuppliers}
          subtext="Bookmarked in Marketplace"
          icon={<Bookmark className="h-5 w-5" />}
          accent="sky"
          onClick={() => onNavigate('marketplace')}
        />
        <KpiCard
          label="Open RFQs"
          value={summary.openRfqs}
          subtext={`${summary.activeInquiries} total ${summary.activeInquiries === 1 ? 'inquiry' : 'inquiries'} submitted`}
          icon={<FileText className="h-5 w-5" />}
          accent="amber"
          onClick={() => onNavigate('rfqs')}
        />
      </div>

      {/* Sourcing Interests & Roadmap */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="min-w-0 rounded-xl border border-slate-200/80 bg-white p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Your Sourcing Interests</h3>
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
            >
              Update <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          {summary.interestedCategories.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">
              No product categories selected yet. Add categories in your Sourcing Profile so
              exporters know what you source.
            </p>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              {summary.interestedCategories.map((cat) => (
                <Badge key={cat} variant="blue">
                  {cat}
                </Badge>
              ))}
            </div>
          )}

          {profile.sourcing_notes && (
            <div className="mt-4 rounded-lg border border-slate-100 bg-slate-50 p-3.5 text-xs text-slate-700">
              <div className="font-semibold text-slate-800">Sourcing Notes</div>
              <p className="mt-1 whitespace-pre-wrap leading-relaxed">{profile.sourcing_notes}</p>
            </div>
          )}
        </div>

        <div className="min-w-0 rounded-xl border border-slate-200/80 bg-white p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">ExportSphere Marketplace Rollout</h3>
            <button
              type="button"
              onClick={() => onNavigate('marketplace')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
            >
              <Store className="h-3.5 w-3.5" /> Browse
            </button>
          </div>
          <div className="mt-3.5 space-y-3">
            {roadmap.map((item) => (
              <div
                key={item.id}
                className="flex items-start gap-3 rounded-lg border border-slate-100 bg-slate-50/70 p-3"
              >
                {item.status === 'active' ? (
                  <CheckCircle2 className="mt-0.5 h-4.5 w-4.5 shrink-0 text-emerald-600" />
                ) : (
                  <Clock className="mt-0.5 h-4.5 w-4.5 shrink-0 text-amber-500" />
                )}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-slate-900">{item.title}</span>
                    <Badge variant={item.status === 'active' ? 'emerald' : 'amber'}>
                      {item.status === 'active' ? 'Active' : 'Upcoming'}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">{item.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
