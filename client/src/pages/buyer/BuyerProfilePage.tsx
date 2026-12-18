import { useEffect, useState } from 'react';
import { Save, ShoppingBag } from 'lucide-react';
import {
  BUYER_TYPES,
  PRODUCT_CATEGORIES,
  type AuthUser,
  type BuyerProfile,
  type BuyerType,
} from '../../types';
import { api } from '../../lib/api';
import { Badge } from '../../components/ui/Badge';
import { ErrorState, LoadingState } from '../../components/ui/States';

export function BuyerProfilePage({
  onToast,
  onUserUpdated,
  onProfileSaved,
}: {
  onToast: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
  onUserUpdated: (user: AuthUser) => void;
  onProfileSaved: () => void;
}) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<BuyerProfile | null>(null);
  const [fullName, setFullName] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get<{ user: AuthUser; profile: BuyerProfile }>('/api/buyer/profile');
      setUser(res.user);
      setProfile(res.profile);
      setFullName(res.user.full_name);
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to load buyer profile.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading) return <LoadingState message="Loading your sourcing profile..." />;
  if (error || !profile || !user) return <ErrorState message={error} onRetry={load} />;

  const selectedCats = profile.interested_categories
    ? profile.interested_categories.split(',').map((s) => s.trim()).filter(Boolean)
    : [];

  const toggleCat = (cat: string) => {
    const next = selectedCats.includes(cat)
      ? selectedCats.filter((c) => c !== cat)
      : [...selectedCats, cat];
    setProfile({ ...profile, interested_categories: next.join(', ') });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (profile.website.trim() && !/^https?:\/\/.+/i.test(profile.website.trim())) {
      onToast('error', 'Website must start with http:// or https://.');
      return;
    }
    setSaving(true);
    try {
      const res = await api.put<{ user: AuthUser; profile: BuyerProfile }>('/api/buyer/profile', {
        full_name: fullName.trim(),
        company_name: profile.company_name,
        buyer_type: profile.buyer_type,
        country: profile.country,
        state: profile.state,
        city: profile.city,
        phone: profile.phone,
        website: profile.website,
        interested_categories: profile.interested_categories,
        sourcing_notes: profile.sourcing_notes,
      });
      setUser(res.user);
      setProfile(res.profile);
      onUserUpdated(res.user);
      onProfileSaved();
      onToast('success', 'Buyer sourcing profile saved.');
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Failed to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    'mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 focus:outline-none';

  return (
    <div className="max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-50 text-blue-600">
            <ShoppingBag className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-slate-900">{profile.company_name}</h2>
              <Badge variant="sky">BUYER</Badge>
            </div>
            <p className="text-xs text-slate-500">{user.email}</p>
          </div>
        </div>
      </div>

      <form onSubmit={handleSave} className="space-y-4 rounded-xl border border-slate-200/80 bg-white p-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="text-xs font-medium text-slate-700">Full Name *</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Company Name *</label>
            <input
              type="text"
              required
              value={profile.company_name}
              onChange={(e) => setProfile({ ...profile, company_name: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Buyer Type *</label>
            <select
              value={profile.buyer_type}
              onChange={(e) => setProfile({ ...profile, buyer_type: e.target.value as BuyerType })}
              className={inputCls}
            >
              {BUYER_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Phone</label>
            <input
              type="text"
              value={profile.phone}
              onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
              className={inputCls}
            />
          </div>
        </div>

        <div>
          <label className="text-xs font-medium text-slate-700">Company Website</label>
          <input
            type="text"
            value={profile.website}
            onChange={(e) => setProfile({ ...profile, website: e.target.value })}
            placeholder="https://yourstore.com"
            className={inputCls}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="text-xs font-medium text-slate-700">Country *</label>
            <input
              type="text"
              required
              value={profile.country}
              onChange={(e) => setProfile({ ...profile, country: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">State / Province</label>
            <input
              type="text"
              value={profile.state}
              onChange={(e) => setProfile({ ...profile, state: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">City</label>
            <input
              type="text"
              value={profile.city}
              onChange={(e) => setProfile({ ...profile, city: e.target.value })}
              className={inputCls}
            />
          </div>
        </div>

        <div>
          <label className="text-xs font-medium text-slate-700">
            Product Categories of Interest
          </label>
          <div className="mt-2 flex flex-wrap gap-2">
            {PRODUCT_CATEGORIES.map((cat) => {
              const active = selectedCats.includes(cat);
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => toggleCat(cat)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                    active
                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="text-xs font-medium text-slate-700">Sourcing Requirements &amp; Notes</label>
          <textarea
            rows={4}
            value={profile.sourcing_notes}
            onChange={(e) => setProfile({ ...profile, sourcing_notes: e.target.value })}
            placeholder="Target MOQ, preferred certifications (UL/CE/Fair Trade), packaging or private-label requirements..."
            className={inputCls}
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700 disabled:opacity-60"
        >
          <Save className="h-4 w-4" />
          {saving ? 'Saving...' : 'Save Sourcing Profile'}
        </button>
      </form>
    </div>
  );
}
