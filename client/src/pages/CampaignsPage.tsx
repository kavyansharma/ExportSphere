import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  Globe,
  Info,
  Mail,
  Megaphone,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  PRODUCT_CATEGORIES,
  type AppSettings,
  type Campaign,
  type CampaignDetail,
  type EmailTemplate,
  type ExporterProduct,
  type Lead,
} from '../types';
import { api } from '../lib/api';
import { formatDate, formatLocation } from '../lib/utils';
import { Badge, EmailStatusBadge, RecordTypeBadge, outreachVariant } from '../components/ui/Badge';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States';
import { Modal } from '../components/ui/Modal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { SampleDataBanner } from '../components/ui/SampleDataBanner';

const TARGET_COUNTRIES = [
  'United States',
  'United Kingdom',
  'Canada',
  'Australia',
  'Germany',
  'France',
  'Netherlands',
  'Italy',
  'Spain',
  'United Arab Emirates',
  'Saudi Arabia',
  'Singapore',
  'Japan',
  'South Korea',
  'Switzerland',
  'Sweden',
  'Norway',
  'Denmark',
  'Belgium',
  'Austria',
  'Ireland',
  'New Zealand',
  'Poland',
  'Portugal',
  'Qatar',
  'Kuwait',
  'Oman',
  'Bahrain',
  'Israel',
  'South Africa',
  'Brazil',
  'Mexico',
  'Chile',
  'Colombia',
  'Argentina',
  'Malaysia',
  'Thailand',
  'Vietnam',
  'Indonesia',
  'Philippines',
  'Hong Kong',
  'Taiwan',
  'Turkey',
  'Greece',
  'Czech Republic',
  'Finland',
  'Hungary',
  'Romania',
  'Egypt',
  'Kenya',
  'Nigeria',
  'Morocco',
  'India',
  'European Union (Region)',
  'North America (Region)',
  'Middle East (Region)',
  'Global',
];

const CAMPAIGN_MERGE_VARS = [
  { key: 'buyer_name', tag: '{{buyer_name}}', label: 'Buyer Name' },
  { key: 'company_name', tag: '{{company_name}}', label: 'Company Name' },
  { key: 'product_interest', tag: '{{product_interest}}', label: 'Product Interest' },
  { key: 'city', tag: '{{city}}', label: 'City' },
  { key: 'sender_company', tag: '{{sender_company}}', label: 'Sender Company' },
] as const;

const STATUS_EXPLANATIONS: Record<Campaign['status'], { label: string; text: string; tone: string }> = {
  Draft: {
    label: 'Draft',
    text: 'Saved privately for planning. No emails are sent automatically — add recipients and compose drafts in Email Outreach when ready.',
    tone: 'border-slate-200 bg-slate-50 text-slate-700',
  },
  Active: {
    label: 'Active',
    text: 'Marks this campaign as currently running for tracking. Still does NOT send emails automatically; every email requires manual review and approval in Email Outreach.',
    tone: 'border-emerald-200 bg-emerald-50/70 text-emerald-900',
  },
  Paused: {
    label: 'Paused',
    text: 'Temporarily on hold. Existing recipients, drafts, and send history remain intact.',
    tone: 'border-amber-200 bg-amber-50/70 text-amber-900',
  },
  Completed: {
    label: 'Completed',
    text: 'Marked as finished. Remains visible in Campaign Management and history for reporting.',
    tone: 'border-indigo-200 bg-indigo-50/70 text-indigo-900',
  },
};

export function CampaignsPage({
  onToast,
  onDataChanged,
  onComposeForLeadIds,
  refreshKey,
}: {
  onToast: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
  onDataChanged: () => void;
  onComposeForLeadIds: (ids: number[], campaignId?: number) => void;
  refreshKey: number;
}) {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<CampaignDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Create / Edit modal
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Campaign | null>(null);
  const [form, setForm] = useState({
    name: '',
    description: '',
    product_focus: 'Singing Bowls',
    target_region: 'United States',
    status: 'Draft' as Campaign['status'],
    subject_template: '',
    body_template: '',
    attach_pdf: true,
  });
  const [saving, setSaving] = useState(false);
  const [formErrors, setFormErrors] = useState<
    Partial<Record<'name' | 'product_focus' | 'target_region' | 'subject_template' | 'body_template', string>>
  >({});
  const [countryOpen, setCountryOpen] = useState(false);
  const [varMenuOpen, setVarMenuOpen] = useState(false);
  const [lastFocusedField, setLastFocusedField] = useState<'subject_template' | 'body_template'>('body_template');
  const [previewOpen, setPreviewOpen] = useState(true);
  const [lastCreated, setLastCreated] = useState<{ id: number; name: string; status: string } | null>(null);
  const [products, setProducts] = useState<ExporterProduct[]>([]);
  const [senderCompany, setSenderCompany] = useState('');

  const subjectRef = useRef<HTMLInputElement | null>(null);
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);
  const countryBoxRef = useRef<HTMLDivElement | null>(null);

  // Add recipients modal
  const [addRecOpen, setAddRecOpen] = useState(false);
  const [allLeads, setAllLeads] = useState<Lead[]>([]);
  const [pickedIds, setPickedIds] = useState<number[]>([]);
  const [qualifiedOnly, setQualifiedOnly] = useState(false);
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState<Campaign | null>(null);

  const loadList = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get<{ items: Campaign[] }>('/api/campaigns');
      setCampaigns(res.items);
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to load campaigns.');
    } finally {
      setLoading(false);
    }
  };

  const loadDetail = async (id: number) => {
    try {
      const res = await api.get<CampaignDetail>(`/api/campaigns/${id}`);
      setDetail(res);
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Failed to load campaign.');
    }
  };

  useEffect(() => {
    loadList();
    api
      .get<{ items: EmailTemplate[] }>('/api/outreach/templates')
      .then((res) => setTemplates(res.items))
      .catch(() => {});
    api
      .get<{ items: ExporterProduct[] }>('/api/exporter/products')
      .then((res) => setProducts(res.items))
      .catch(() => {});
    api
      .get<AppSettings>('/api/settings')
      .then((res) => setSenderCompany(res.company?.name || ''))
      .catch(() => {});
  }, [refreshKey]);

  useEffect(() => {
    if (!countryOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (countryBoxRef.current && !countryBoxRef.current.contains(e.target as Node)) {
        setCountryOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [countryOpen]);

  const filteredCountries = useMemo(() => {
    const q = form.target_region.trim().toLowerCase();
    if (!q) return TARGET_COUNTRIES;
    return TARGET_COUNTRIES.filter((c) => c.toLowerCase().includes(q));
  }, [form.target_region]);

  const hasCustomProductFocus = useMemo(() => {
    if (!form.product_focus) return false;
    const inCats = PRODUCT_CATEGORIES.includes(form.product_focus);
    const inProds = products.some((p) => p.name === form.product_focus);
    return !inCats && !inProds;
  }, [form.product_focus, products]);

  const renderSamplePreview = (tpl: string) =>
    tpl
      .replace(/\{\{\s*buyer_name\s*\}\}/gi, 'Alex Morgan')
      .replace(/\{\{\s*first_name\s*\}\}/gi, 'Alex')
      .replace(/\{\{\s*company_name\s*\}\}/gi, 'Sample Retail Group')
      .replace(/\{\{\s*product_interest\s*\}\}/gi, form.product_focus.trim() || 'Handicrafts')
      .replace(/\{\{\s*city\s*\}\}/gi, 'Houston')
      .replace(/\{\{\s*state\s*\}\}/gi, 'Texas')
      .replace(/\{\{\s*country\s*\}\}/gi, form.target_region.trim() || 'United States')
      .replace(/\{\{\s*sender_company\s*\}\}/gi, senderCompany.trim() || 'Your Export Company');

  const insertCampaignVariable = (tag: string) => {
    setVarMenuOpen(false);
    const field = lastFocusedField;
    const el = field === 'subject_template' ? subjectRef.current : bodyRef.current;
    const current = form[field];
    if (el) {
      const start = el.selectionStart ?? current.length;
      const end = el.selectionEnd ?? current.length;
      const next = current.slice(0, start) + tag + current.slice(end);
      setForm((prev) => ({ ...prev, [field]: next }));
      setFormErrors((prev) => ({ ...prev, [field]: undefined }));
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(start + tag.length, start + tag.length);
      });
      return;
    }
    setForm((prev) => ({
      ...prev,
      [field]: `${current}${current.endsWith(' ') || current === '' ? '' : ' '}${tag}`,
    }));
  };

  useEffect(() => {
    if (selectedId !== null) loadDetail(selectedId);
    else setDetail(null);
  }, [selectedId]);

  const openCreate = () => {
    setEditing(null);
    setFormErrors({});
    setCountryOpen(false);
    setVarMenuOpen(false);
    setPreviewOpen(true);
    setForm({
      name: '',
      description: '',
      product_focus: products[0]?.name || 'Singing Bowls',
      target_region: 'United States',
      status: 'Draft',
      subject_template: 'Handcrafted {{product_interest}} for {{company_name}}',
      body_template:
        'Hi {{buyer_name}},\n\nWe manufacture and export {{product_interest}} directly from India. Please review our attached catalog PDF.',
      attach_pdf: true,
    });
    setFormOpen(true);
  };

  const openEdit = (c: Campaign) => {
    setEditing(c);
    setFormErrors({});
    setCountryOpen(false);
    setVarMenuOpen(false);
    setPreviewOpen(true);
    setForm({
      name: c.name,
      description: c.description || '',
      product_focus: c.product_focus || 'Singing Bowls',
      target_region: c.target_region || 'United States',
      status: c.status,
      subject_template: c.subject_template || '',
      body_template: c.body_template || '',
      attach_pdf: Boolean(c.attach_pdf),
    });
    setFormOpen(true);
  };

  const validateCampaignForm = () => {
    const errs: typeof formErrors = {};
    if (!form.name.trim()) errs.name = 'Campaign name is required.';
    else if (form.name.trim().length > 200) errs.name = 'Must be 200 characters or fewer.';
    if (!form.product_focus.trim()) errs.product_focus = 'Select a product or category.';
    else if (form.product_focus.trim().length > 120) errs.product_focus = 'Must be 120 characters or fewer.';
    if (!form.target_region.trim()) errs.target_region = 'Target country or region is required.';
    else if (form.target_region.trim().length > 200) errs.target_region = 'Must be 200 characters or fewer.';
    if (!form.subject_template.trim()) errs.subject_template = 'Default subject template is required.';
    else if (form.subject_template.trim().length > 300) errs.subject_template = 'Must be 300 characters or fewer.';
    if (!form.body_template.trim()) errs.body_template = 'Default body template is required.';
    setFormErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const saveCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateCampaignForm()) {
      onToast('warning', 'Please fix the highlighted required fields before saving.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        name: form.name.trim(),
        description: form.description.trim(),
        product_focus: form.product_focus.trim(),
        target_region: form.target_region.trim(),
        subject_template: form.subject_template.trim(),
        body_template: form.body_template.trim(),
      };
      if (editing) {
        await api.put(`/api/campaigns/${editing.id}`, payload);
        onToast(
          'success',
          `Campaign "${payload.name}" updated (${payload.status}). No emails were sent automatically.`
        );
      } else {
        const created = await api.post<Campaign>('/api/campaigns', payload);
        setLastCreated({ id: created.id, name: created.name, status: created.status });
        onToast(
          'success',
          `Campaign "${created.name}" saved as ${created.status}. No emails were sent automatically.`
        );
      }
      setFormOpen(false);
      await loadList();
      if (selectedId) await loadDetail(selectedId);
      onDataChanged();
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Failed to save campaign.');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/api/campaigns/${deleteTarget.id}`);
      onToast('success', `Deleted campaign "${deleteTarget.name}".`);
      if (selectedId === deleteTarget.id) setSelectedId(null);
      setDeleteTarget(null);
      await loadList();
      onDataChanged();
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Delete failed.');
    }
  };

  const openAddRecipients = async () => {
    try {
      const res = await api.get<{ items: Lead[] }>('/api/leads?limit=200&sortBy=company_name&sortDir=asc');
      const existing = new Set((detail?.recipients || []).map((r) => r.lead_id));
      setAllLeads(res.items.filter((l) => !existing.has(l.id)));
      setPickedIds([]);
      setAddRecOpen(true);
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Failed to load leads.');
    }
  };

  const submitAddRecipients = async () => {
    if (!detail || pickedIds.length === 0) return;
    try {
      const res = await api.post<{ added: number }>(`/api/campaigns/${detail.id}/recipients`, {
        leadIds: pickedIds,
      });
      onToast('success', `Added ${res.added} recipient${res.added === 1 ? '' : 's'}.`);
      setAddRecOpen(false);
      await loadDetail(detail.id);
      await loadList();
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Failed to add recipients.');
    }
  };

  const removeRecipient = async (leadId: number) => {
    if (!detail) return;
    try {
      await api.delete(`/api/campaigns/${detail.id}/recipients/${leadId}`);
      await loadDetail(detail.id);
      await loadList();
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Failed to remove recipient.');
    }
  };

  if (loading) return <LoadingState message="Loading campaigns..." />;
  if (error) return <ErrorState message={error} onRetry={loadList} />;

  const statusColor = (s: Campaign['status']) =>
    s === 'Active' ? 'emerald' : s === 'Completed' ? 'indigo' : s === 'Paused' ? 'amber' : 'slate';

  // Detail View
  if (detail) {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSelectedId(null)}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-indigo-600"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Campaigns
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openEdit(detail)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </button>
            <button
              type="button"
              onClick={openAddRecipients}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Add Recipients
            </button>
            <button
              type="button"
              disabled={detail.recipients.length === 0}
              onClick={() =>
                onComposeForLeadIds(
                  detail.recipients.map((r) => r.lead_id),
                  detail.id
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Mail className="h-3.5 w-3.5" />
              Open in Outreach
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold text-slate-900">{detail.name}</h2>
            <Badge variant={statusColor(detail.status)} dot>
              {detail.status}
            </Badge>
            <RecordTypeBadge isSample={detail.is_sample} />
          </div>
          {detail.description && (
            <p className="mt-1.5 text-sm text-slate-600">{detail.description}</p>
          )}
          <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-500">
            <span>
              Product: <strong className="text-slate-800">{detail.product_focus}</strong>
            </span>
            <span>
              Region: <strong className="text-slate-800">{detail.target_region}</strong>
            </span>
            <span>
              Created: <strong className="text-slate-800">{formatDate(detail.created_at)}</strong>
            </span>
          </div>
          {detail.stats && (
            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-5">
              {[
                ['Recipients', detail.stats.recipients, 'text-slate-900'],
                ['Sent', detail.stats.sent, 'text-blue-600'],
                ['Drafts', detail.stats.drafts, 'text-slate-600'],
                ['Replies', detail.stats.replied, 'text-indigo-600'],
                ['Interested', detail.stats.interested, 'text-emerald-600'],
              ].map(([label, val, cls]) => (
                <div key={String(label)} className="rounded-lg bg-slate-50 px-3 py-2">
                  <div className="text-[11px] text-slate-500">{label}</div>
                  <div className={`text-lg font-bold tabular-nums ${cls}`}>{val}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recipients Table */}
        <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
            <h3 className="text-sm font-semibold text-slate-900">
              Recipients ({detail.recipients.length})
            </h3>
          </div>
          {detail.recipients.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No recipients added yet. Click &ldquo;Add Recipients&rdquo; above.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                    <th className="px-4 py-3">Buyer / Company</th>
                    <th className="px-3 py-3">Location</th>
                    <th className="px-3 py-3">Email Status</th>
                    <th className="px-3 py-3">Lead Outreach</th>
                    <th className="px-3 py-3">Campaign Status</th>
                    <th className="px-4 py-3 text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detail.recipients.map((r) => (
                    <tr key={r.lead_id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                          {r.company_name}
                          <RecordTypeBadge isSample={r.is_sample} />
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {r.buyer_name} · {r.email}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-slate-600">
                        {formatLocation(r.city, r.state, r.country)}
                      </td>
                      <td className="px-3 py-3">
                        <EmailStatusBadge
                          status={r.email_verification_status}
                          isSample={r.is_sample}
                        />
                      </td>
                      <td className="px-3 py-3">
                        <Badge variant={outreachVariant(r.outreach_status)}>
                          {r.outreach_status}
                        </Badge>
                      </td>
                      <td className="px-3 py-3">
                        <Badge variant={outreachVariant(r.campaign_status)} dot>
                          {r.campaign_status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => removeRecipient(r.lead_id)}
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          title="Remove from campaign"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <Modal
          open={addRecOpen}
          onClose={() => setAddRecOpen(false)}
          title="Add Campaign Recipients"
          subtitle={`Select leads to add to "${detail.name}"`}
          footer={
            <>
              <button
                type="button"
                onClick={() => setAddRecOpen(false)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={pickedIds.length === 0}
                onClick={submitAddRecipients}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                Add Selected ({pickedIds.length})
              </button>
            </>
          }
        >
          {allLeads.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              All leads are already in this campaign.
            </p>
          ) : (
            <div className="space-y-2.5">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={qualifiedOnly}
                  onChange={(e) => setQualifiedOnly(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
                />
                Show Qualified / B2B buyer types only (Importer, Wholesaler, Distributor, Retailer, Qualified)
              </label>
              <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                {allLeads
                  .filter((l) => {
                    if (!qualifiedOnly) return true;
                    return (
                      l.outreach_status === 'Qualified' ||
                      ['Importer', 'Wholesaler', 'Distributor', 'Retailer', 'B2B Company'].includes(
                        l.ai_classification
                      )
                    );
                  })
                  .map((l) => (
                    <label
                      key={l.id}
                      className="flex cursor-pointer items-center gap-2.5 px-3.5 py-2.5 text-xs hover:bg-slate-50"
                    >
                      <input
                        type="checkbox"
                        checked={pickedIds.includes(l.id)}
                        onChange={(e) =>
                          setPickedIds((prev) =>
                            e.target.checked ? [...prev, l.id] : prev.filter((id) => id !== l.id)
                          )
                        }
                        className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-slate-900">{l.company_name}</div>
                        <div className="text-[11px] text-slate-500">
                          {l.buyer_name} · {l.email || 'No email'} · {l.ai_classification} · {l.outreach_status}
                        </div>
                      </div>
                    </label>
                  ))}
              </div>
            </div>
          )}
        </Modal>
      </div>
    );
  }

  // Campaign List View
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-slate-600">
          <strong className="font-semibold text-slate-900">{campaigns.length}</strong> outreach
          campaign{campaigns.length === 1 ? '' : 's'}
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white shadow-sm hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          New Campaign
        </button>
      </div>

      {lastCreated && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs text-emerald-950">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              <strong>{lastCreated.name}</strong> was saved as{' '}
              <strong>{lastCreated.status}</strong>. It is now available in Campaign Management and
              in the Email Outreach campaign dropdown. No emails were sent automatically.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSelectedId(lastCreated.id);
                setLastCreated(null);
              }}
              className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1 font-semibold text-emerald-800 hover:bg-emerald-100/60"
            >
              Open Campaign →
            </button>
            <button
              type="button"
              onClick={() => setLastCreated(null)}
              aria-label="Dismiss confirmation"
              className="rounded p-1 text-emerald-700 hover:bg-emerald-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {campaigns.some((c) => c.is_sample) && <SampleDataBanner />}

      {campaigns.length === 0 ? (
        <EmptyState
          icon={<Megaphone className="h-6 w-6" />}
          title="No campaigns created yet"
          description="Group buyers by product line or target region to organize your export outreach."
          action={
            <button
              type="button"
              onClick={openCreate}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              Create First Campaign
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {campaigns.map((c) => {
            const st = c.stats || { recipients: 0, sent: 0, replied: 0, drafts: 0, interested: 0 };
            return (
              <div
                key={c.id}
                className="flex flex-col rounded-xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:border-indigo-300"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant={statusColor(c.status)} dot>
                        {c.status}
                      </Badge>
                      <RecordTypeBadge isSample={c.is_sample} />
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedId(c.id)}
                      className="mt-2 block text-left text-base font-semibold text-slate-900 hover:text-indigo-600"
                    >
                      {c.name}
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(c)}
                      className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-indigo-600"
                      title="Edit campaign"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(c)}
                      className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      title="Delete campaign"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {c.description && (
                  <p className="mt-2 line-clamp-2 flex-1 text-xs leading-relaxed text-slate-600">
                    {c.description}
                  </p>
                )}

                <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
                  <Badge variant="blue">{c.product_focus}</Badge>
                  <Badge variant="slate">{c.target_region}</Badge>
                </div>

                <div className="mt-4 grid grid-cols-4 gap-2 border-t border-slate-100 pt-3.5 text-center">
                  <div>
                    <div className="text-base font-bold text-slate-900 tabular-nums">
                      {st.recipients}
                    </div>
                    <div className="text-[10px] text-slate-500">Recipients</div>
                  </div>
                  <div>
                    <div className="text-base font-bold text-blue-600 tabular-nums">{st.sent}</div>
                    <div className="text-[10px] text-slate-500">Sent</div>
                  </div>
                  <div>
                    <div className="text-base font-bold text-indigo-600 tabular-nums">
                      {st.replied}
                    </div>
                    <div className="text-[10px] text-slate-500">Replies</div>
                  </div>
                  <div>
                    <div className="text-base font-bold text-emerald-600 tabular-nums">
                      {st.interested}
                    </div>
                    <div className="text-[10px] text-slate-500">Interested</div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 py-2 text-xs font-medium text-slate-700 hover:bg-indigo-600 hover:border-indigo-600 hover:text-white transition"
                >
                  <Users className="h-3.5 w-3.5" />
                  Manage Recipients &amp; Details
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Campaign Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        size="lg"
        title={editing ? 'Edit Outreach Campaign' : 'Create Outreach Campaign'}
        subtitle="Saving a campaign never sends emails automatically. Compose and approve sends in Email Outreach."
        footer={
          <>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="campaign-form"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving
                ? 'Saving...'
                : editing
                  ? 'Save Changes'
                  : `Save as ${form.status}`}
            </button>
          </>
        }
      >
        <form id="campaign-form" noValidate onSubmit={saveCampaign} className="space-y-4 text-sm">
          <div>
            <label className="text-xs font-semibold text-slate-700">Campaign Name *</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => {
                setForm({ ...form, name: e.target.value });
                if (formErrors.name) setFormErrors((p) => ({ ...p, name: undefined }));
              }}
              placeholder="e.g. Texas Singing Bowl Retailers Q2"
              className={`mt-1 h-10 w-full rounded-lg border px-3 text-sm focus:ring-2 focus:outline-none ${
                formErrors.name
                  ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/15'
                  : 'border-slate-200 focus:border-indigo-500 focus:ring-indigo-500/15'
              }`}
            />
            {formErrors.name && (
              <p className="mt-1 text-[11px] font-medium text-rose-600">{formErrors.name}</p>
            )}
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700">Description (optional)</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Goal, target buyer segment, or seasonal angle..."
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            {/* Product Selection from Exporter's Catalogue + Categories */}
            <div>
              <label className="text-xs font-semibold text-slate-700">
                Product / Category *
              </label>
              <select
                value={form.product_focus}
                onChange={(e) => {
                  setForm({ ...form, product_focus: e.target.value });
                  if (formErrors.product_focus) {
                    setFormErrors((p) => ({ ...p, product_focus: undefined }));
                  }
                }}
                className={`mt-1 h-10 w-full rounded-lg border bg-white px-3 text-sm focus:ring-2 focus:outline-none ${
                  formErrors.product_focus
                    ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/15'
                    : 'border-slate-200 focus:border-indigo-500 focus:ring-indigo-500/15'
                }`}
              >
                <option value="">Select a product or category...</option>
                {hasCustomProductFocus && (
                  <option value={form.product_focus}>{form.product_focus} (current)</option>
                )}
                {products.length > 0 && (
                  <optgroup label="Your Product Catalogue">
                    {products.map((p) => (
                      <option key={p.id} value={p.name}>
                        {p.name} ({p.category} · {p.status})
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label="General Export Categories">
                  {PRODUCT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </optgroup>
              </select>
              {formErrors.product_focus ? (
                <p className="mt-1 text-[11px] font-medium text-rose-600">
                  {formErrors.product_focus}
                </p>
              ) : (
                <p className="mt-1 text-[11px] text-slate-400">
                  {products.length > 0
                    ? `Pick from your ${products.length} catalogue product${products.length === 1 ? '' : 's'} or a general category.`
                    : 'Add products in Product Catalogue to choose specific items here.'}
                </p>
              )}
            </div>

            {/* Searchable Country / Region Selector */}
            <div ref={countryBoxRef} className="relative">
              <label className="text-xs font-semibold text-slate-700">
                Target Country / Region *
              </label>
              <div className="relative mt-1">
                <Globe className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={form.target_region}
                  onFocus={() => setCountryOpen(true)}
                  onChange={(e) => {
                    setForm({ ...form, target_region: e.target.value });
                    setCountryOpen(true);
                    if (formErrors.target_region) {
                      setFormErrors((p) => ({ ...p, target_region: undefined }));
                    }
                  }}
                  placeholder="Type to search country or region..."
                  className={`h-10 w-full rounded-lg border pr-8 pl-9 text-sm focus:ring-2 focus:outline-none ${
                    formErrors.target_region
                      ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/15'
                      : 'border-slate-200 focus:border-indigo-500 focus:ring-indigo-500/15'
                  }`}
                />
                {form.target_region && (
                  <button
                    type="button"
                    aria-label="Clear target country"
                    onClick={() => {
                      setForm({ ...form, target_region: '' });
                      setCountryOpen(true);
                    }}
                    className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              {countryOpen && (
                <div className="absolute z-30 mt-1 max-h-48 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
                  {filteredCountries.length === 0 ? (
                    <div className="px-3 py-2 text-xs text-slate-500">
                      <Search className="mr-1 inline h-3 w-3 text-slate-400" />
                      Using custom region: <strong>{form.target_region}</strong>
                    </div>
                  ) : (
                    filteredCountries.map((country) => (
                      <button
                        key={country}
                        type="button"
                        onClick={() => {
                          setForm({ ...form, target_region: country });
                          setCountryOpen(false);
                          setFormErrors((p) => ({ ...p, target_region: undefined }));
                        }}
                        className={`flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left text-xs transition ${
                          form.target_region === country
                            ? 'bg-indigo-50 font-semibold text-indigo-700'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {country}
                      </button>
                    ))
                  )}
                </div>
              )}
              {formErrors.target_region && (
                <p className="mt-1 text-[11px] font-medium text-rose-600">
                  {formErrors.target_region}
                </p>
              )}
            </div>
          </div>

          {/* Status Selector with Clear Explanations */}
          <div>
            <label className="text-xs font-semibold text-slate-700">Campaign Status *</label>
            <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(['Draft', 'Active', 'Paused', 'Completed'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setForm({ ...form, status: st })}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                    form.status === st
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-800 ring-1 ring-indigo-500/20'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
            <div
              className={`mt-2 flex items-start gap-2 rounded-lg border px-3 py-2 text-[11px] leading-snug ${STATUS_EXPLANATIONS[form.status].tone}`}
            >
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                <strong>{STATUS_EXPLANATIONS[form.status].label}:</strong>{' '}
                {STATUS_EXPLANATIONS[form.status].text}
              </span>
            </div>
          </div>

          {/* Optional Load Saved Template */}
          {templates.length > 0 && (
            <div>
              <label className="text-xs font-semibold text-slate-700">
                Load Saved Email Template (optional)
              </label>
              <select
                value=""
                onChange={(e) => {
                  const tpl = templates.find((t) => String(t.id) === e.target.value);
                  if (tpl) {
                    setForm((prev) => ({
                      ...prev,
                      subject_template: tpl.subject,
                      body_template: tpl.body,
                    }));
                    setFormErrors((p) => ({
                      ...p,
                      subject_template: undefined,
                      body_template: undefined,
                    }));
                  }
                }}
                className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs focus:border-indigo-500 focus:outline-none"
              >
                <option value="">Choose a saved template...</option>
                {templates.map((t) => (
                  <option key={t.id} value={String(t.id)}>
                    {t.name}
                    {t.product_name ? ` (${t.product_name})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Subject Template + Variable Insertion Menu */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700">
                Default Subject Template *
              </label>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setVarMenuOpen((o) => !o)}
                  className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  <Sparkles className="h-3 w-3" />
                  Insert variable
                  <ChevronDown className="h-3 w-3" />
                </button>
                {varMenuOpen && (
                  <div className="absolute right-0 z-30 mt-1 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
                    <div className="px-2 py-1 text-[10px] font-semibold tracking-wide text-slate-400 uppercase">
                      Insert into {lastFocusedField === 'subject_template' ? 'subject' : 'body'}
                    </div>
                    {CAMPAIGN_MERGE_VARS.map((v) => (
                      <button
                        key={v.key}
                        type="button"
                        onClick={() => insertCampaignVariable(v.tag)}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-indigo-50 hover:text-indigo-700"
                      >
                        <span className="font-medium">{v.label}</span>
                        <code className="font-mono text-[10px] text-slate-400">{v.tag}</code>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <input
              ref={subjectRef}
              type="text"
              value={form.subject_template}
              onFocus={() => setLastFocusedField('subject_template')}
              onChange={(e) => {
                setForm({ ...form, subject_template: e.target.value });
                if (formErrors.subject_template) {
                  setFormErrors((p) => ({ ...p, subject_template: undefined }));
                }
              }}
              className={`mt-1.5 h-10 w-full rounded-lg border px-3 text-sm focus:ring-2 focus:outline-none ${
                formErrors.subject_template
                  ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/15'
                  : 'border-slate-200 focus:border-indigo-500 focus:ring-indigo-500/15'
              }`}
            />
            {formErrors.subject_template && (
              <p className="mt-1 text-[11px] font-medium text-rose-600">
                {formErrors.subject_template}
              </p>
            )}
          </div>

          {/* Body Template */}
          <div>
            <label className="text-xs font-semibold text-slate-700">Default Body Template *</label>
            <textarea
              ref={bodyRef}
              rows={5}
              value={form.body_template}
              onFocus={() => setLastFocusedField('body_template')}
              onChange={(e) => {
                setForm({ ...form, body_template: e.target.value });
                if (formErrors.body_template) {
                  setFormErrors((p) => ({ ...p, body_template: undefined }));
                }
              }}
              className={`mt-1.5 w-full rounded-lg border px-3 py-2 text-sm leading-relaxed focus:ring-2 focus:outline-none ${
                formErrors.body_template
                  ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/15'
                  : 'border-slate-200 focus:border-indigo-500 focus:ring-indigo-500/15'
              }`}
            />
            {formErrors.body_template && (
              <p className="mt-1 text-[11px] font-medium text-rose-600">
                {formErrors.body_template}
              </p>
            )}
          </div>

          {/* Attach PDF default toggle */}
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={form.attach_pdf}
              onChange={(e) => setForm({ ...form, attach_pdf: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600"
            />
            Pre-select presentation PDF attachment when loading this campaign in Email Outreach
          </label>

          {/* Live Subject & Body Preview */}
          <div className="overflow-hidden rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => setPreviewOpen((o) => !o)}
              className="flex w-full items-center justify-between bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100/70"
            >
              <span className="inline-flex items-center gap-1.5">
                <Eye className="h-3.5 w-3.5 text-indigo-600" />
                Live Subject &amp; Body Preview
                <Badge variant="slate" className="text-[10px]">
                  Example placeholders
                </Badge>
              </span>
              {previewOpen ? (
                <ChevronUp className="h-4 w-4 text-slate-400" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-400" />
              )}
            </button>
            {previewOpen && (
              <div className="space-y-2 bg-white p-3.5 text-xs">
                <div className="rounded bg-slate-50 px-2.5 py-1.5 text-slate-900">
                  <strong>Subject:</strong>{' '}
                  {renderSamplePreview(form.subject_template) || (
                    <span className="italic text-slate-400">Empty subject</span>
                  )}
                </div>
                <div className="max-h-36 overflow-y-auto whitespace-pre-wrap rounded border border-slate-100 p-2.5 leading-relaxed text-slate-700">
                  {renderSamplePreview(form.body_template) || (
                    <span className="italic text-slate-400">Empty body</span>
                  )}
                </div>
                <p className="text-[10px] text-slate-400">
                  Preview substitutes sample placeholders (Alex Morgan, Sample Retail Group, Houston)
                  — actual buyer data is filled when composing in Email Outreach.
                </p>
              </div>
            )}
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title="Delete Campaign"
        message={`Delete "${deleteTarget?.name}"? Existing leads and outreach emails will remain in your database, only the campaign grouping is removed.`}
        confirmLabel="Delete Campaign"
      />
    </div>
  );
}
