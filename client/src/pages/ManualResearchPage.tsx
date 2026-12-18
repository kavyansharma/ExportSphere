import { useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type { ManualResearchRecord, NavPage } from '../types';
import { api } from '../lib/api';
import { Badge } from '../components/ui/Badge';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States';

const SOURCE_PLATFORMS = [
  'LinkedIn',
  'Google Search',
  'Google Maps',
  'ImportYeti',
  'Trade Directory',
  'Trade Show Exhibitor',
  'Kompass',
  'Thomasnet',
  'Company Website',
  'Other',
];

const EMPTY_FORM = {
  company_name: '',
  country: 'United States',
  city: '',
  website: '',
  business_category: '',
  public_business_email: '',
  public_business_phone: '',
  source_platform: 'LinkedIn',
  original_source_url: '',
  research_notes: '',
};

export function ManualResearchPage({
  onToast,
  onDataChanged,
  onNavigate,
  refreshKey,
}: {
  onToast: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
  onDataChanged: () => void;
  onNavigate: (page: NavPage) => void;
  refreshKey: number;
}) {
  const [items, setItems] = useState<ManualResearchRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [platformFilter, setPlatformFilter] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [promotingId, setPromotingId] = useState<number | null>(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('q', search.trim());
      if (platformFilter) qs.set('platform', platformFilter);
      const res = await api.get<{ items: ManualResearchRecord[] }>(`/api/research?${qs.toString()}`);
      setItems(res.items);
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to load manual research records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshKey, platformFilter]);

  const openNew = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormOpen(true);
  };

  const openEdit = (rec: ManualResearchRecord) => {
    setEditingId(rec.id);
    setForm({
      company_name: rec.company_name,
      country: rec.country,
      city: rec.city,
      website: rec.website,
      business_category: rec.business_category,
      public_business_email: rec.public_business_email,
      public_business_phone: rec.public_business_phone,
      source_platform: rec.source_platform || 'LinkedIn',
      original_source_url: rec.original_source_url,
      research_notes: rec.research_notes,
    });
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.company_name.trim() || !form.country.trim()) {
      onToast('warning', 'Company name and country are required.');
      return;
    }
    setSaving(true);
    try {
      if (editingId) {
        await api.put(`/api/research/${editingId}`, form);
        onToast('success', 'Research record updated.');
      } else {
        await api.post('/api/research', form);
        onToast('success', 'Company saved to Manual Research workspace.');
      }
      setFormOpen(false);
      setEditingId(null);
      setForm(EMPTY_FORM);
      await load();
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Failed to save research record.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number, name: string) => {
    if (!window.confirm(`Delete research record for "${name}"?`)) return;
    try {
      await api.delete(`/api/research/${id}`);
      onToast('info', 'Research record deleted.');
      await load();
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Failed to delete record.');
    }
  };

  const handleSaveToLeads = async (rec: ManualResearchRecord) => {
    setPromotingId(rec.id);
    try {
      await api.post(`/api/research/${rec.id}/save-lead`, {
        product_interest: rec.business_category || 'Handmade Home Decor',
      });
      onToast('success', `Saved "${rec.company_name}" into Lead Management.`);
      onDataChanged();
      await load();
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Could not save to leads.');
    } finally {
      setPromotingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Compliance & Purpose Notice */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200/80 bg-indigo-50/60 p-4">
        <div className="flex items-start gap-3">
          <BookOpen className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600" />
          <div className="text-xs leading-relaxed text-slate-700">
            <span className="font-semibold text-slate-900">Manual Research Workspace:</span> Record
            prospective buyers you find yourself on LinkedIn, Google, Google Maps, ImportYeti, or
            trade directories. ExportSphere does <strong>not</strong> scrape third-party platforms
            or bypass login walls. Only enter publicly available business contact information.
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('discovery')}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Directory Links →
          </button>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Research Record
          </button>
        </div>
      </div>

      {/* Add / Edit Form */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-sm font-semibold text-slate-900">
              {editingId ? 'Edit Research Record' : 'New Manual Research Record'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setEditingId(null);
              }}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Company Name *</label>
              <input
                type="text"
                required
                value={form.company_name}
                onChange={(e) => setForm({ ...form, company_name: e.target.value })}
                placeholder="e.g. Pacific Home Imports LLC"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Country *</label>
              <input
                type="text"
                required
                value={form.country}
                onChange={(e) => setForm({ ...form, country: e.target.value })}
                placeholder="e.g. United States"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">City</label>
              <input
                type="text"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                placeholder="e.g. Houston"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Website</label>
              <input
                type="url"
                value={form.website}
                onChange={(e) => setForm({ ...form, website: e.target.value })}
                placeholder="https://example.com"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Business Category</label>
              <input
                type="text"
                value={form.business_category}
                onChange={(e) => setForm({ ...form, business_category: e.target.value })}
                placeholder="e.g. Home Decor Wholesaler"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Source Platform *</label>
              <select
                value={form.source_platform}
                onChange={(e) => setForm({ ...form, source_platform: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              >
                {SOURCE_PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Public Business Email</label>
              <input
                type="email"
                value={form.public_business_email}
                onChange={(e) => setForm({ ...form, public_business_email: e.target.value })}
                placeholder="buyers@company.com"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Public Business Phone</label>
              <input
                type="text"
                value={form.public_business_phone}
                onChange={(e) => setForm({ ...form, public_business_phone: e.target.value })}
                placeholder="+1 713-555-0100"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Original Source URL</label>
              <input
                type="url"
                value={form.original_source_url}
                onChange={(e) => setForm({ ...form, original_source_url: e.target.value })}
                placeholder="https://www.linkedin.com/company/..."
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="mb-1 block text-xs font-medium text-slate-700">Research Notes</label>
              <textarea
                rows={2}
                value={form.research_notes}
                onChange={(e) => setForm({ ...form, research_notes: e.target.value })}
                placeholder="Key products they carry, past Indian imports observed, best angle for outreach..."
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setEditingId(null);
              }}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {saving ? 'Saving...' : editingId ? 'Update Record' : 'Save Research'}
            </button>
          </div>
        </form>
      )}

      {/* Search & Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200/80 bg-white p-3.5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            load();
          }}
          className="relative flex-1 min-w-[200px]"
        >
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search company, city, category, email, notes..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-9 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none"
          />
        </form>
        <select
          value={platformFilter}
          onChange={(e) => setPlatformFilter(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700"
        >
          <option value="">All Platforms</option>
          {SOURCE_PLATFORMS.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={load}
          className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
        >
          Search
        </button>
      </div>

      {/* Records Table */}
      {loading ? (
        <LoadingState message="Loading research records..." />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : items.length === 0 ? (
        <EmptyState
          title="No manual research records yet"
          description="Log companies you find manually on LinkedIn, Google Maps, ImportYeti, or trade directories, then promote qualified ones straight into Lead Management."
          action={
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" /> Add First Record
            </button>
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">Company &amp; Category</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">Public Contact</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((rec) => (
                <tr key={rec.id} className="hover:bg-slate-50/60">
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{rec.company_name}</div>
                    {rec.business_category && (
                      <div className="text-xs text-slate-500">{rec.business_category}</div>
                    )}
                    {rec.website && (
                      <a
                        href={rec.website}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-indigo-600 hover:underline"
                      >
                        Website <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {[rec.city, rec.country].filter(Boolean).join(', ')}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {rec.public_business_email || <span className="text-slate-400">No email</span>}
                    {rec.public_business_phone && (
                      <div className="text-[11px] text-slate-400">{rec.public_business_phone}</div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <Badge variant="slate">{rec.source_platform}</Badge>
                    {rec.original_source_url && (
                      <div className="mt-1">
                        <a
                          href={rec.original_source_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-indigo-600 hover:underline"
                        >
                          Source link <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {rec.saved_lead_id ? (
                      <Badge variant="emerald">
                        <CheckCircle2 className="h-3 w-3" /> Saved to Leads
                      </Badge>
                    ) : (
                      <Badge variant="sky">Research only</Badge>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {!rec.saved_lead_id && (
                        <button
                          type="button"
                          disabled={promotingId === rec.id}
                          onClick={() => handleSaveToLeads(rec)}
                          className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
                        >
                          <UserPlus className="h-3.5 w-3.5" />
                          {promotingId === rec.id ? 'Saving...' : 'Save to Leads'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEdit(rec)}
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                        title="Edit"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(rec.id, rec.company_name)}
                        className="rounded-lg border border-slate-200 p-1.5 text-rose-600 hover:bg-rose-50"
                        title="Delete"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
