import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  FilePlus2,
  FileText,
  FolderOpen,
  Mail,
  Paperclip,
  Pencil,
  Save,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  AI_CLASSIFICATIONS,
  OUTREACH_STATUSES,
  type AppSettings,
  type Campaign,
  type EmailTemplate,
  type ExporterProduct,
  type Lead,
  type NavPage,
  type OutreachEmail,
  type SuppressedEmail,
} from '../types';
import { api, ApiError } from '../lib/api';
import { formatBytes, formatDateTime } from '../lib/utils';
import { Badge, EmailStatusBadge, RecordTypeBadge, outreachVariant } from '../components/ui/Badge';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States';
import { Modal } from '../components/ui/Modal';
import { OutreachTemplatesTab } from '../components/outreach/OutreachTemplatesTab';
import { OutreachSuppressionTab } from '../components/outreach/OutreachSuppressionTab';

interface DuplicateInfo {
  lead_id: number;
  recipient_email: string;
  company_name: string;
  status: string;
  subject: string;
}

const MERGE_VARIABLES = [
  { key: 'buyer_name', tag: '{{buyer_name}}', label: 'Buyer Name' },
  { key: 'company_name', tag: '{{company_name}}', label: 'Company Name' },
  { key: 'product_interest', tag: '{{product_interest}}', label: 'Product Interest' },
  { key: 'city', tag: '{{city}}', label: 'City' },
  { key: 'sender_company', tag: '{{sender_company}}', label: 'Sender Company' },
] as const;

const KNOWN_VAR_KEYS = new Set([
  'buyer_name',
  'first_name',
  'company_name',
  'product_interest',
  'city',
  'state',
  'country',
  'sender_company',
]);

const BUYER_TYPE_OPTIONS = [
  'Importer',
  'Wholesaler',
  'Distributor',
  'Retailer',
  'Manufacturer',
  'B2B Company',
  'Individual Buyer',
];

const DEFAULT_SUBJECT =
  'Handcrafted {{product_interest}} – Wholesale Export Inquiry for {{company_name}}';
const DEFAULT_BODY =
  'Hello {{buyer_name}},\n\nI am reaching out from {{sender_company}} in India. We specialize in exporting artisan {{product_interest}} to international retailers, wholesalers, and importers.\n\nI have attached our catalogue PDF for {{company_name}}. Would you be open to reviewing our wholesale options and MOQ?';

type AttachmentMode = 'none' | 'company' | 'product';

export function EmailOutreachPage({
  preselectedLeadIds,
  preselectedCampaignId,
  onClearPreselected,
  onNavigate,
  onToast,
  onDataChanged,
  refreshKey,
}: {
  preselectedLeadIds: number[];
  preselectedCampaignId?: number | null;
  onClearPreselected: () => void;
  onNavigate: (page: NavPage) => void;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
  onDataChanged: () => void;
  refreshKey: number;
}) {
  const [tab, setTab] = useState<'compose' | 'history' | 'templates' | 'suppression'>('compose');
  const [gmailStatus, setGmailStatus] = useState<{
    configured: boolean;
    senderEmail: string | null;
    missing: string[];
  }>({ configured: false, senderEmail: null, missing: [] });
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [products, setProducts] = useState<ExporterProduct[]>([]);
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [suppressed, setSuppressed] = useState<SuppressedEmail[]>([]);
  const [history, setHistory] = useState<OutreachEmail[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Buyer selection & filters
  const [selectedLeadIds, setSelectedLeadIds] = useState<number[]>([]);
  const [buyerSearch, setBuyerSearch] = useState('');
  const [filterCountry, setFilterCountry] = useState('');
  const [filterBuyerType, setFilterBuyerType] = useState('');
  const [filterClassification, setFilterClassification] = useState('');
  const [filterStage, setFilterStage] = useState('');

  // Composer state
  const [editingDraftId, setEditingDraftId] = useState<number | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [lastSavedLabel, setLastSavedLabel] = useState('');
  const [campaignId, setCampaignId] = useState<string>('');
  const [attachmentMode, setAttachmentMode] = useState<AttachmentMode>('company');
  const [productId, setProductId] = useState<string>('');
  const [subject, setSubject] = useState(DEFAULT_SUBJECT);
  const [body, setBody] = useState(DEFAULT_BODY);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [appendSignature, setAppendSignature] = useState(true);
  const [approvedToSend, setApprovedToSend] = useState(false);
  const [followUpAt, setFollowUpAt] = useState('');
  const [varMenuOpen, setVarMenuOpen] = useState(false);
  const [lastFocusedField, setLastFocusedField] = useState<'subject' | 'body'>('body');
  const [livePreviewOpen, setLivePreviewOpen] = useState(true);
  const [previewLeadIdx, setPreviewLeadIdx] = useState(0);

  const subjectRef = useRef<HTMLInputElement | null>(null);
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);

  const [duplicates, setDuplicates] = useState<DuplicateInfo[]>([]);
  const [submitting, setSubmitting] = useState<'draft' | 'send' | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);

  // History state
  const [historyFilter, setHistoryFilter] = useState('');
  const [historySearch, setHistorySearch] = useState('');
  const [inspectEmail, setInspectEmail] = useState<OutreachEmail | null>(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [statusRes, settingsRes, leadsRes, campRes, histRes, prodRes, tplRes, suppRes] =
        await Promise.all([
          api.get<{ configured: boolean; senderEmail: string | null; missing: string[] }>(
            '/api/outreach/status'
          ),
          api.get<AppSettings>('/api/settings'),
          api.get<{ items: Lead[] }>('/api/leads?limit=200&sortBy=company_name&sortDir=asc'),
          api.get<{ items: Campaign[] }>('/api/campaigns'),
          api.get<{ items: OutreachEmail[] }>('/api/outreach/history'),
          api.get<{ items: ExporterProduct[] }>('/api/exporter/products').catch(() => ({ items: [] })),
          api.get<{ items: EmailTemplate[] }>('/api/outreach/templates').catch(() => ({ items: [] })),
          api.get<{ items: SuppressedEmail[] }>('/api/outreach/suppression').catch(() => ({ items: [] })),
        ]);
      setGmailStatus(statusRes);
      setSettings(settingsRes);
      setLeads(leadsRes.items);
      setCampaigns(campRes.items);
      setHistory(histRes.items);
      setProducts(prodRes.items);
      setTemplates(tplRes.items);
      setSuppressed(suppRes.items);
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to load outreach module.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshKey]);

  const suppressedByEmail = useMemo(() => {
    const map = new Map<string, SuppressedEmail>();
    for (const s of suppressed) {
      map.set(s.email.trim().toLowerCase(), s);
    }
    return map;
  }, [suppressed]);

  // Preselect leads/campaign passed from Leads or Campaigns pages (filtering out suppressed contacts)
  useEffect(() => {
    if (loading) return;
    if (preselectedLeadIds.length > 0 || preselectedCampaignId) {
      if (preselectedLeadIds.length > 0) {
        const eligible = preselectedLeadIds.filter((id) => {
          const l = leads.find((x) => x.id === id);
          if (!l || !l.email?.trim()) return false;
          return !suppressedByEmail.has(l.email.trim().toLowerCase());
        });
        setSelectedLeadIds(eligible);
        if (eligible.length < preselectedLeadIds.length) {
          onToast(
            'info',
            `${preselectedLeadIds.length - eligible.length} suppressed or email-less contact(s) excluded.`
          );
        }
      }
      if (preselectedCampaignId) {
        setCampaignId(String(preselectedCampaignId));
        const camp = campaigns.find((c) => c.id === preselectedCampaignId);
        if (camp) {
          if (camp.subject_template) setSubject(camp.subject_template);
          if (camp.body_template) setBody(camp.body_template);
          setAttachmentMode(camp.attach_pdf ? 'company' : 'none');
        }
      }
      setEditingDraftId(null);
      setIsDirty(true);
      setTab('compose');
      onClearPreselected();
    }
  }, [
    loading,
    preselectedLeadIds,
    preselectedCampaignId,
    campaigns,
    leads,
    suppressedByEmail,
    onClearPreselected,
    onToast,
  ]);

  // Check duplicates whenever selected leads or campaign changes
  useEffect(() => {
    if (selectedLeadIds.length === 0) {
      setDuplicates([]);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const res = await api.post<{ duplicates: DuplicateInfo[] }>(
          '/api/outreach/check-duplicates',
          {
            leadIds: selectedLeadIds,
            campaignId: campaignId ? Number(campaignId) : null,
          }
        );
        setDuplicates(res.duplicates);
      } catch {
        // non-fatal
      }
    }, 200);
    return () => clearTimeout(t);
  }, [selectedLeadIds, campaignId]);

  const availableCountries = useMemo(
    () => Array.from(new Set(leads.map((l) => l.country).filter(Boolean))).sort(),
    [leads]
  );

  const filteredLeads = useMemo(() => {
    const q = buyerSearch.trim().toLowerCase();
    return leads.filter((l) => {
      if (filterCountry && l.country !== filterCountry) return false;
      if (filterBuyerType && (l.buyer_type || '').toLowerCase() !== filterBuyerType.toLowerCase()) {
        return false;
      }
      if (filterClassification && l.ai_classification !== filterClassification) return false;
      if (filterStage && l.outreach_status !== filterStage) return false;
      if (!q) return true;
      return (
        l.company_name.toLowerCase().includes(q) ||
        l.buyer_name.toLowerCase().includes(q) ||
        (l.email || '').toLowerCase().includes(q) ||
        (l.country || '').toLowerCase().includes(q) ||
        (l.city || '').toLowerCase().includes(q)
      );
    });
  }, [leads, buyerSearch, filterCountry, filterBuyerType, filterClassification, filterStage]);

  const isLeadSelectable = (l: Lead) =>
    Boolean(l.email && l.email.trim() && !suppressedByEmail.has(l.email.trim().toLowerCase()));

  const selectableFilteredLeads = useMemo(
    () => filteredLeads.filter(isLeadSelectable),
    [filteredLeads, suppressedByEmail]
  );

  const suppressedInListCount = useMemo(
    () =>
      filteredLeads.filter(
        (l) => l.email && suppressedByEmail.has(l.email.trim().toLowerCase())
      ).length,
    [filteredLeads, suppressedByEmail]
  );

  const selectedLeads = useMemo(
    () => leads.filter((l) => selectedLeadIds.includes(l.id)),
    [leads, selectedLeadIds]
  );

  useEffect(() => {
    if (previewLeadIdx >= selectedLeads.length) setPreviewLeadIdx(0);
  }, [selectedLeads.length, previewLeadIdx]);

  const savedDrafts = useMemo(
    () => history.filter((h) => h.status === 'draft'),
    [history]
  );

  const selectedProduct = useMemo(
    () => products.find((p) => String(p.id) === productId) || null,
    [products, productId]
  );

  const activeAttachment = useMemo((): {
    included: boolean;
    name: string;
    size: number | null;
    missingHint?: string;
  } => {
    if (attachmentMode === 'none') {
      return { included: false, name: '', size: null };
    }
    if (attachmentMode === 'product') {
      if (selectedProduct?.catalogue_url) {
        return {
          included: true,
          name: selectedProduct.catalogue_original_name || `${selectedProduct.name}.pdf`,
          size: selectedProduct.catalogue_size ?? null,
        };
      }
      return {
        included: false,
        name: '',
        size: null,
        missingHint: selectedProduct
          ? `"${selectedProduct.name}" has no uploaded catalogue PDF.`
          : 'Select a product with an uploaded catalogue PDF.',
      };
    }
    if (settings?.presentationPdf) {
      return {
        included: true,
        name: settings.presentationPdf.originalName,
        size: settings.presentationPdf.size,
      };
    }
    return {
      included: false,
      name: '',
      size: null,
      missingHint: 'No company presentation PDF uploaded in Settings.',
    };
  }, [attachmentMode, selectedProduct, settings]);

  const renderPreviewText = (tpl: string, lead?: Lead) => {
    if (!lead) return tpl;
    return tpl
      .replace(/\{\{\s*buyer_name\s*\}\}/gi, lead.buyer_name || '')
      .replace(/\{\{\s*first_name\s*\}\}/gi, (lead.buyer_name || '').split(' ')[0] || '')
      .replace(/\{\{\s*company_name\s*\}\}/gi, lead.company_name || '')
      .replace(/\{\{\s*product_interest\s*\}\}/gi, lead.product_interest || '')
      .replace(/\{\{\s*city\s*\}\}/gi, lead.city || '')
      .replace(/\{\{\s*state\s*\}\}/gi, lead.state || '')
      .replace(/\{\{\s*country\s*\}\}/gi, lead.country || '')
      .replace(/\{\{\s*sender_company\s*\}\}/gi, settings?.company.name || '');
  };

  // Detect missing variable values for selected leads and unrecognized tags
  const variableWarnings = useMemo(() => {
    const combined = `${subject}\n${body}`;
    const matches = Array.from(combined.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g));
    const usedKeys = Array.from(new Set(matches.map((m) => m[1].toLowerCase())));
    const warnings: string[] = [];

    for (const key of usedKeys) {
      if (!KNOWN_VAR_KEYS.has(key)) {
        warnings.push(`Unknown variable {{${key}}} will appear unchanged in the email.`);
        continue;
      }
      if (key === 'sender_company') {
        if (!settings?.company.name?.trim()) {
          warnings.push('{{sender_company}} is empty — set your Company Name in Settings.');
        }
        continue;
      }
      if (selectedLeads.length === 0) continue;
      let missingCount = 0;
      for (const l of selectedLeads) {
        const val =
          key === 'buyer_name' || key === 'first_name'
            ? l.buyer_name
            : key === 'company_name'
              ? l.company_name
              : key === 'product_interest'
                ? l.product_interest
                : key === 'city'
                  ? l.city
                  : key === 'state'
                    ? l.state
                    : l.country;
        if (!val || !val.trim()) missingCount += 1;
      }
      if (missingCount > 0) {
        warnings.push(
          `{{${key}}} is missing for ${missingCount} of ${selectedLeads.length} selected buyer${
            selectedLeads.length === 1 ? '' : 's'
          } (will render blank).`
        );
      }
    }
    return warnings;
  }, [subject, body, selectedLeads, settings]);

  const insertVariable = (tag: string) => {
    setVarMenuOpen(false);
    setIsDirty(true);
    setApprovedToSend(false);
    if (lastFocusedField === 'subject' && subjectRef.current) {
      const el = subjectRef.current;
      const start = el.selectionStart ?? subject.length;
      const end = el.selectionEnd ?? subject.length;
      const next = subject.slice(0, start) + tag + subject.slice(end);
      setSubject(next);
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(start + tag.length, start + tag.length);
      });
      return;
    }
    if (bodyRef.current) {
      const el = bodyRef.current;
      const start = el.selectionStart ?? body.length;
      const end = el.selectionEnd ?? body.length;
      const next = body.slice(0, start) + tag + body.slice(end);
      setBody(next);
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(start + tag.length, start + tag.length);
      });
      return;
    }
    setBody((b) => `${b}${b.endsWith(' ') || b === '' ? '' : ' '}${tag}`);
  };

  const applyCampaignTemplate = (idStr: string) => {
    setCampaignId(idStr);
    setIsDirty(true);
    const camp = campaigns.find((c) => String(c.id) === idStr);
    if (camp) {
      if (camp.subject_template) setSubject(camp.subject_template);
      if (camp.body_template) setBody(camp.body_template);
      if (camp.attach_pdf) setAttachmentMode('company');
    }
  };

  const handleLoadDraft = (draft: OutreachEmail) => {
    setEditingDraftId(draft.id);
    setSubject(draft.subject);
    setBody(draft.body);
    setCampaignId(draft.campaign_id ? String(draft.campaign_id) : '');
    if (draft.product_id) {
      setProductId(String(draft.product_id));
      setAttachmentMode(draft.attachment_name ? 'product' : 'none');
    } else {
      setProductId('');
      setAttachmentMode(draft.attachment_name ? 'company' : 'none');
    }
    setFollowUpAt(draft.follow_up_at ? draft.follow_up_at.slice(0, 10) : '');
    const matchingLead = leads.find((l) => l.id === draft.lead_id);
    if (matchingLead && isLeadSelectable(matchingLead)) {
      setSelectedLeadIds([matchingLead.id]);
    } else {
      setSelectedLeadIds([]);
    }
    setAppendSignature(false); // Draft body already contains signature if previously saved with one
    setApprovedToSend(false);
    setIsDirty(false);
    setLastSavedLabel(`Loaded draft #${draft.id}`);
    setInspectEmail(null);
    setTab('compose');
    onToast('info', `Reopened draft for ${draft.company_name}.`);
  };

  const handleNewDraft = () => {
    setEditingDraftId(null);
    setSubject(DEFAULT_SUBJECT);
    setBody(DEFAULT_BODY);
    setCampaignId('');
    setProductId('');
    setAttachmentMode('company');
    setFollowUpAt('');
    setAppendSignature(true);
    setApprovedToSend(false);
    setIsDirty(false);
    setLastSavedLabel('');
  };

  const handleSaveDraft = async () => {
    if (!subject.trim() || !body.trim()) {
      onToast('warning', 'Subject and email body are required.');
      return;
    }
    // Updating an existing single reopened draft in place
    if (editingDraftId && selectedLeadIds.length <= 1) {
      setSubmitting('draft');
      try {
        await api.put(`/api/outreach/${editingDraftId}`, {
          subject: subject.trim(),
          body: body.trim(),
          campaignId: campaignId ? Number(campaignId) : null,
          productId: attachmentMode === 'product' && productId ? Number(productId) : null,
          attachmentName: activeAttachment.included ? activeAttachment.name : null,
          followUpAt: followUpAt || null,
        });
        setIsDirty(false);
        setLastSavedLabel(`Saved ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
        onToast('success', `Updated draft #${editingDraftId}.`);
        await load();
        onDataChanged();
      } catch (err: unknown) {
        onToast('error', (err as Error).message || 'Failed to update draft.');
      } finally {
        setSubmitting(null);
      }
      return;
    }

    if (selectedLeadIds.length === 0) {
      onToast('warning', 'Select at least one buyer recipient to save a draft.');
      return;
    }
    setSubmitting('draft');
    try {
      const res = await api.post<{
        summary: {
          drafted: number;
          skippedDuplicates: number;
          skippedSuppressed?: number;
          skippedNoEmail?: number;
        };
      }>('/api/outreach/compose', {
        leadIds: selectedLeadIds,
        campaignId: campaignId ? Number(campaignId) : null,
        productId: attachmentMode === 'product' && productId ? Number(productId) : null,
        subject,
        body,
        attachPdf: attachmentMode !== 'none' && activeAttachment.included,
        skipDuplicates,
        appendSignature,
        approved: false,
        followUpAt: followUpAt || null,
        action: 'draft',
      });
      const s = res.summary;
      const notes: string[] = [];
      if (s.skippedDuplicates) notes.push(`${s.skippedDuplicates} duplicate skipped`);
      if (s.skippedSuppressed) notes.push(`${s.skippedSuppressed} suppressed skipped`);
      if (s.skippedNoEmail) notes.push(`${s.skippedNoEmail} without email skipped`);
      const extra = notes.length > 0 ? ` (${notes.join(', ')})` : '';
      onToast('success', `Saved ${s.drafted} draft${s.drafted === 1 ? '' : 's'}${extra}.`);
      setIsDirty(false);
      setLastSavedLabel(`Saved ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
      setEditingDraftId(null);
      await load();
      onDataChanged();
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Failed to save draft.');
    } finally {
      setSubmitting(null);
    }
  };

  const handleConfirmSend = async () => {
    if (!gmailStatus.configured) {
      onToast('warning', 'Gmail OAuth2 is not connected. Live sending is disabled.');
      return;
    }
    if (!approvedToSend) {
      onToast('warning', 'Tick the approval checkbox before sending.');
      return;
    }
    if (selectedLeadIds.length === 0) {
      onToast('warning', 'Select at least one buyer recipient first.');
      return;
    }
    setSubmitting('send');
    try {
      const res = await api.post<{
        summary: {
          sent: number;
          failed: number;
          skippedDuplicates: number;
          skippedSuppressed?: number;
          skippedNoEmail?: number;
        };
      }>('/api/outreach/compose', {
        leadIds: selectedLeadIds,
        campaignId: campaignId ? Number(campaignId) : null,
        productId: attachmentMode === 'product' && productId ? Number(productId) : null,
        subject,
        body,
        attachPdf: attachmentMode !== 'none' && activeAttachment.included,
        skipDuplicates,
        appendSignature,
        approved: true,
        followUpAt: followUpAt || null,
        action: 'send',
      });
      const s = res.summary;
      const notes: string[] = [];
      if (s.skippedDuplicates) notes.push(`${s.skippedDuplicates} duplicate skipped`);
      if (s.skippedSuppressed) notes.push(`${s.skippedSuppressed} suppressed skipped`);
      if (s.skippedNoEmail) notes.push(`${s.skippedNoEmail} without email skipped`);
      const extra = notes.length > 0 ? ` (${notes.join(', ')})` : '';
      const failedNote = s.failed ? `, ${s.failed} failed` : '';
      onToast(
        s.failed > 0 ? 'warning' : 'success',
        `Sent ${s.sent} email${s.sent === 1 ? '' : 's'} via Gmail${failedNote}${extra}.`
      );
      setReviewOpen(false);
      setApprovedToSend(false);
      setSelectedLeadIds([]);
      setEditingDraftId(null);
      setIsDirty(false);
      await load();
      onDataChanged();
      setTab('history');
    } catch (err: unknown) {
      if (err instanceof ApiError && err.code === 'GMAIL_NOT_CONFIGURED') {
        onToast('warning', 'Gmail is not connected. No emails were sent.');
      } else {
        onToast('error', (err as Error).message || 'Send failed.');
      }
    } finally {
      setSubmitting(null);
    }
  };

  const updateEmailStatus = async (id: number, status: 'replied' | 'bounced') => {
    try {
      await api.patch(`/api/outreach/${id}/status`, { status });
      onToast('success', `Marked email as ${status}.`);
      setInspectEmail(null);
      await load();
      onDataChanged();
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Update failed.');
    }
  };

  const deleteEmail = async (id: number) => {
    try {
      await api.delete(`/api/outreach/${id}`);
      if (editingDraftId === id) setEditingDraftId(null);
      onToast('success', 'Email record deleted.');
      setInspectEmail(null);
      await load();
      onDataChanged();
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Delete failed.');
    }
  };

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return history.filter((h) => {
      if (historyFilter && h.status !== historyFilter) return false;
      if (!q) return true;
      return (
        h.recipient_name.toLowerCase().includes(q) ||
        h.recipient_email.toLowerCase().includes(q) ||
        h.company_name.toLowerCase().includes(q) ||
        h.subject.toLowerCase().includes(q) ||
        (h.campaign_name || '').toLowerCase().includes(q)
      );
    });
  }, [history, historyFilter, historySearch]);

  if (loading) return <LoadingState message="Loading email outreach studio..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  const previewLead = selectedLeads[previewLeadIdx] || selectedLeads[0];
  const smallSelectCls =
    'h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 focus:border-indigo-500 focus:outline-none';

  return (
    <div className="space-y-4">
      {/* Compact Gmail Connection Status Banner */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2.5 rounded-lg border px-3.5 py-2 text-xs ${
          gmailStatus.configured
            ? 'border-emerald-200 bg-emerald-50/75 text-emerald-950'
            : 'border-amber-200 bg-amber-50/85 text-amber-950'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          {gmailStatus.configured ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
          )}
          <p className="leading-snug">
            {gmailStatus.configured ? (
              <>
                <strong className="font-semibold">Gmail Connected</strong> ({gmailStatus.senderEmail})
                — approved sends dispatch via your Gmail OAuth2 account.
              </>
            ) : (
              <>
                <strong className="font-semibold">Gmail API Not Connected — Live Sending Disabled.</strong>{' '}
                Save personalized drafts now; configure Gmail OAuth2 in Settings to enable sending.
                Delivery is never simulated.
              </>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('settings')}
          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 shadow-2xs hover:bg-slate-50"
        >
          <Settings className="h-3 w-3" />
          Configure Gmail
        </button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200">
        {[
          { id: 'compose' as const, label: 'Compose & Personalize' },
          { id: 'history' as const, label: 'Email History', count: history.length },
          { id: 'templates' as const, label: 'Templates', count: templates.length },
          { id: 'suppression' as const, label: 'Suppression List', count: suppressed.length },
        ].map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-medium whitespace-nowrap transition ${
                active
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {t.label}
              {t.count !== undefined && (
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600 tabular-nums">
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {tab === 'compose' ? (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* 1. BUYER SELECTION PANEL */}
          <div className="flex min-w-0 flex-col rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] xl:col-span-5">
            <div className="space-y-2.5 border-b border-slate-100 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900">
                  1. Select Buyers{' '}
                  <span className="font-normal text-slate-500 tabular-nums">
                    ({selectedLeadIds.length} selected)
                  </span>
                </h2>
                <div className="flex items-center gap-2 text-xs">
                  {selectableFilteredLeads.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const ids = new Set(selectedLeadIds);
                        selectableFilteredLeads.forEach((l) => ids.add(l.id));
                        setSelectedLeadIds(Array.from(ids));
                        setIsDirty(true);
                      }}
                      className="font-medium text-indigo-600 hover:underline"
                    >
                      Select All ({selectableFilteredLeads.length})
                    </button>
                  )}
                  {selectedLeadIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedLeadIds([]);
                        setApprovedToSend(false);
                      }}
                      className="font-medium text-slate-500 hover:text-slate-800 hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={buyerSearch}
                  onChange={(e) => setBuyerSearch(e.target.value)}
                  placeholder="Search company, buyer, email, city..."
                  className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pr-3 pl-8 text-xs focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </div>

              {/* 4 Compact Recipient Filters */}
              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Filter recipients by country"
                  value={filterCountry}
                  onChange={(e) => setFilterCountry(e.target.value)}
                  className={smallSelectCls}
                >
                  <option value="">All Countries</option>
                  {availableCountries.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter recipients by buyer type"
                  value={filterBuyerType}
                  onChange={(e) => setFilterBuyerType(e.target.value)}
                  className={smallSelectCls}
                >
                  <option value="">All Buyer Types</option>
                  {BUYER_TYPE_OPTIONS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter recipients by AI classification"
                  value={filterClassification}
                  onChange={(e) => setFilterClassification(e.target.value)}
                  className={smallSelectCls}
                >
                  <option value="">All Classifications</option>
                  {AI_CLASSIFICATIONS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter recipients by lead stage"
                  value={filterStage}
                  onChange={(e) => setFilterStage(e.target.value)}
                  className={smallSelectCls}
                >
                  <option value="">All Lead Stages</option>
                  {OUTREACH_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              {suppressedInListCount > 0 && (
                <div className="flex items-center gap-1.5 text-[11px] text-rose-700">
                  <Ban className="h-3 w-3 shrink-0" />
                  <span>
                    {suppressedInListCount} suppressed contact{suppressedInListCount === 1 ? '' : 's'}{' '}
                    shown below {suppressedInListCount === 1 ? 'is' : 'are'} excluded from selection.
                  </span>
                </div>
              )}
            </div>

            {/* Recipient List */}
            <div className="max-h-[540px] flex-1 divide-y divide-slate-100 overflow-y-auto">
              {filteredLeads.length === 0 ? (
                <div className="px-4 py-10 text-center text-xs text-slate-500">
                  {leads.length === 0
                    ? 'No leads in your workspace yet. Add leads first.'
                    : 'No buyers match the selected filters.'}
                </div>
              ) : (
                filteredLeads.map((l) => {
                  const suppEntry = l.email
                    ? suppressedByEmail.get(l.email.trim().toLowerCase())
                    : undefined;
                  const noEmail = !l.email || !l.email.trim();
                  const disabled = Boolean(suppEntry || noEmail);
                  const checked = selectedLeadIds.includes(l.id);
                  return (
                    <label
                      key={l.id}
                      title={
                        suppEntry
                          ? `Excluded: ${suppEntry.reason || 'On suppression list'}`
                          : noEmail
                            ? 'No email address on file'
                            : undefined
                      }
                      className={`flex items-start gap-2.5 px-4 py-3 text-xs transition ${
                        disabled
                          ? 'cursor-not-allowed bg-slate-50/70 opacity-65'
                          : checked
                            ? 'cursor-pointer bg-indigo-50/45'
                            : 'cursor-pointer hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        disabled={disabled}
                        checked={checked}
                        onChange={(e) => {
                          setSelectedLeadIds((prev) =>
                            e.target.checked ? [...prev, l.id] : prev.filter((id) => id !== l.id)
                          );
                          setApprovedToSend(false);
                          setIsDirty(true);
                        }}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 disabled:opacity-50"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate font-semibold text-slate-900">
                            {l.company_name}
                          </span>
                          <RecordTypeBadge isSample={l.is_sample} />
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-slate-600">
                          {l.buyer_name || 'Unnamed contact'} · {l.country || '—'}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center justify-between gap-1.5">
                          <span className="truncate font-mono text-[10px] text-slate-500">
                            {noEmail ? <em className="not-italic text-slate-400">No email on file</em> : l.email}
                          </span>
                          {suppEntry ? (
                            <Badge variant="red" className="px-1.5 py-0 text-[10px]">
                              <Ban className="h-2.5 w-2.5" /> Suppressed
                            </Badge>
                          ) : (
                            <EmailStatusBadge
                              status={l.email_verification_status}
                              isSample={l.is_sample}
                              className="px-1.5 py-0 text-[10px]"
                            />
                          )}
                        </div>
                      </div>
                    </label>
                  );
                })
              )}
            </div>
          </div>

          {/* 2. EMAIL COMPOSER PANEL */}
          <div className="min-w-0 space-y-4 rounded-xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] xl:col-span-7">
            {/* Composer Header + Draft Status & Load Draft */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-100 pb-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-900">2. Compose &amp; Personalize</h2>
                {editingDraftId && (
                  <Badge variant="indigo" className="text-[10px]">
                    Editing Draft #{editingDraftId}
                  </Badge>
                )}
                {isDirty ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800 ring-1 ring-amber-200">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                    Unsaved changes
                  </span>
                ) : lastSavedLabel ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700 ring-1 ring-emerald-200">
                    <CheckCircle2 className="h-3 w-3" />
                    {lastSavedLabel}
                  </span>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {savedDrafts.length > 0 && (
                  <div className="relative flex items-center">
                    <FolderOpen className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
                    <select
                      aria-label="Load saved draft"
                      value=""
                      onChange={(e) => {
                        const d = savedDrafts.find((x) => String(x.id) === e.target.value);
                        if (d) handleLoadDraft(d);
                      }}
                      className="h-8 rounded-lg border border-slate-200 bg-slate-50 pr-2.5 pl-8 text-xs font-medium text-slate-700 hover:bg-white focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="">Load Draft ({savedDrafts.length})</option>
                      {savedDrafts.map((d) => (
                        <option key={d.id} value={String(d.id)}>
                          #{d.id} · {d.company_name} — {d.subject.slice(0, 32)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                {editingDraftId && (
                  <button
                    type="button"
                    onClick={handleNewDraft}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    <FilePlus2 className="h-3.5 w-3.5" /> New
                  </button>
                )}
              </div>
            </div>

            {/* Duplicate & Missing-Variable Warnings */}
            {duplicates.length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
                <strong>Duplicate outreach detected:</strong> {duplicates.length} selected buyer
                {duplicates.length === 1 ? ' has' : 's have'} already been contacted (
                {duplicates.map((d) => d.company_name).join(', ')}).
                {skipDuplicates ? ' They will be skipped automatically.' : ' Duplicate skip is OFF.'}
              </div>
            )}

            {variableWarnings.length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-950">
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                  Personalization variable warning
                </div>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-amber-900">
                  {variableWarnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Campaign & Template Selectors */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-semibold text-slate-700">Campaign (optional)</label>
                <select
                  value={campaignId}
                  onChange={(e) => applyCampaignTemplate(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">No campaign (one-off)</option>
                  {campaigns.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.name} ({c.status})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">Load Template (optional)</label>
                <select
                  value=""
                  onChange={(e) => {
                    const tpl = templates.find((t) => String(t.id) === e.target.value);
                    if (tpl) {
                      setSubject(tpl.subject);
                      setBody(tpl.body);
                      if (tpl.product_id) {
                        setProductId(String(tpl.product_id));
                        setAttachmentMode('product');
                      }
                      setIsDirty(true);
                      setApprovedToSend(false);
                    }
                  }}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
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
            </div>

            {/* Subject + Variable Insertion Menu */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700">Subject Line *</label>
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
                    <div className="absolute right-0 z-20 mt-1 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
                      <div className="px-2 py-1 text-[10px] font-semibold tracking-wide text-slate-400 uppercase">
                        Insert into {lastFocusedField}
                      </div>
                      {MERGE_VARIABLES.map((v) => (
                        <button
                          key={v.key}
                          type="button"
                          onClick={() => insertVariable(v.tag)}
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
                value={subject}
                onFocus={() => setLastFocusedField('subject')}
                onChange={(e) => {
                  setSubject(e.target.value);
                  setIsDirty(true);
                  setApprovedToSend(false);
                }}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
              />
            </div>

            {/* Body Editor */}
            <div>
              <label className="text-xs font-semibold text-slate-700">Email Body *</label>
              <textarea
                ref={bodyRef}
                rows={7}
                value={body}
                onFocus={() => setLastFocusedField('body')}
                onChange={(e) => {
                  setBody(e.target.value);
                  setIsDirty(true);
                  setApprovedToSend(false);
                }}
                className="mt-1.5 w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
              />
            </div>

            {/* 3. PRODUCT ATTACHMENTS CARD */}
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                  <Paperclip className="h-3.5 w-3.5 text-indigo-600" />
                  PDF Attachment
                </div>
                {activeAttachment.included ? (
                  <Badge variant="emerald">
                    <FileText className="h-3 w-3" />
                    Included: {activeAttachment.name}
                    {activeAttachment.size !== null ? ` (${formatBytes(activeAttachment.size)})` : ''}
                  </Badge>
                ) : (
                  <Badge variant="slate">No attachment included</Badge>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {(
                  [
                    { id: 'none', label: 'No attachment' },
                    { id: 'company', label: 'Company PDF' },
                    { id: 'product', label: 'Product Catalogue PDF' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setAttachmentMode(opt.id);
                      setIsDirty(true);
                    }}
                    className={`rounded-lg border px-3 py-2 text-left text-xs font-medium transition ${
                      attachmentMode === opt.id
                        ? 'border-indigo-500 bg-indigo-50 text-indigo-800 ring-1 ring-indigo-500/20'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {attachmentMode === 'product' && (
                <select
                  value={productId}
                  onChange={(e) => {
                    setProductId(e.target.value);
                    setIsDirty(true);
                  }}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">Select a product...</option>
                  {products.map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      {p.name}{' '}
                      {p.catalogue_url
                        ? `— ${p.catalogue_original_name || 'catalogue.pdf'} (${formatBytes(
                            p.catalogue_size || 0
                          )})`
                        : '— (no PDF uploaded)'}
                    </option>
                  ))}
                </select>
              )}

              {activeAttachment.missingHint && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-800">
                  <span>{activeAttachment.missingHint}</span>
                  <button
                    type="button"
                    onClick={() => onNavigate(attachmentMode === 'product' ? 'products' : 'settings')}
                    className="font-semibold text-indigo-600 hover:underline"
                  >
                    Upload PDF →
                  </button>
                </div>
              )}

              {/* Follow-up & Safety Options */}
              <div className="grid grid-cols-1 gap-3 border-t border-slate-200/80 pt-3 sm:grid-cols-2">
                <div>
                  <label className="font-medium text-slate-700">Follow-up Reminder (optional)</label>
                  <input
                    type="date"
                    value={followUpAt}
                    onChange={(e) => {
                      setFollowUpAt(e.target.value);
                      setIsDirty(true);
                    }}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800"
                  />
                </div>
                <div className="flex flex-col justify-center gap-1.5">
                  <label className="flex items-center gap-2 text-slate-700">
                    <input
                      type="checkbox"
                      checked={skipDuplicates}
                      onChange={(e) => setSkipDuplicates(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
                    />
                    Skip already sent/replied buyers
                  </label>
                  <label className="flex items-center gap-2 text-slate-700">
                    <input
                      type="checkbox"
                      checked={appendSignature}
                      onChange={(e) => {
                        setAppendSignature(e.target.checked);
                        setIsDirty(true);
                      }}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
                    />
                    Append company signature
                  </label>
                </div>
              </div>
            </div>

            {/* Inline Live Preview */}
            <div className="overflow-hidden rounded-xl border border-slate-200">
              <button
                type="button"
                onClick={() => setLivePreviewOpen((o) => !o)}
                className="flex w-full items-center justify-between bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100/70"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Eye className="h-3.5 w-3.5 text-indigo-600" />
                  Live Personalized Preview
                  {previewLead && (
                    <span className="font-normal text-slate-500">
                      — {previewLead.company_name}
                    </span>
                  )}
                </span>
                {livePreviewOpen ? (
                  <ChevronUp className="h-4 w-4 text-slate-400" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-slate-400" />
                )}
              </button>
              {livePreviewOpen && (
                <div className="space-y-2.5 bg-white p-4 text-xs">
                  {selectedLeads.length > 1 && (
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500">Preview as:</span>
                      <select
                        value={previewLeadIdx}
                        onChange={(e) => setPreviewLeadIdx(Number(e.target.value))}
                        className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs"
                      >
                        {selectedLeads.map((l, idx) => (
                          <option key={l.id} value={idx}>
                            {l.company_name} ({l.buyer_name || l.email})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="rounded-lg border border-slate-100 bg-slate-50/80 px-3 py-2">
                    <div>
                      <span className="font-semibold text-slate-600">To:</span>{' '}
                      {previewLead ? (
                        <span className="font-mono text-slate-800">{previewLead.email}</span>
                      ) : (
                        <span className="italic text-slate-400">Select a buyer on the left to personalize</span>
                      )}
                    </div>
                    <div className="mt-1">
                      <span className="font-semibold text-slate-600">Subject:</span>{' '}
                      <span className="text-slate-900">{renderPreviewText(subject, previewLead)}</span>
                    </div>
                  </div>
                  <div className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-100 p-3 leading-relaxed text-slate-700">
                    {renderPreviewText(body, previewLead)}
                    {appendSignature && settings?.company.signature
                      ? `\n\n${settings.company.signature}`
                      : ''}
                  </div>
                </div>
              )}
            </div>

            {/* Composer Action Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3.5">
              <span className="text-[11px] text-slate-500">
                {!gmailStatus.configured
                  ? 'Gmail disconnected — live sending is disabled.'
                  : 'Review and approve on the next screen before sending.'}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={submitting !== null || (!editingDraftId && selectedLeadIds.length === 0)}
                  onClick={handleSaveDraft}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-4 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  {submitting === 'draft'
                    ? 'Saving...'
                    : editingDraftId
                      ? 'Update Draft'
                      : 'Save Draft'}
                </button>
                <button
                  type="button"
                  disabled={
                    submitting !== null ||
                    selectedLeadIds.length === 0 ||
                    !subject.trim() ||
                    !body.trim()
                  }
                  onClick={() => {
                    setApprovedToSend(false);
                    setReviewOpen(true);
                  }}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-5 text-xs font-semibold text-white shadow-sm shadow-indigo-600/20 transition hover:from-indigo-700 hover:to-violet-700 disabled:opacity-50"
                >
                  <ShieldCheck className="h-4 w-4" />
                  Review &amp; Approve ({selectedLeadIds.length})
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : tab === 'history' ? (
        /* 6. EMAIL HISTORY TAB */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Search company, recipient, email, subject, campaign..."
                className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pr-3 pl-9 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>
            <select
              value={historyFilter}
              onChange={(e) => setHistoryFilter(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700"
            >
              <option value="">All Statuses</option>
              <option value="draft">Draft</option>
              <option value="sent">Sent</option>
              <option value="replied">Replied</option>
              <option value="bounced">Bounced</option>
              <option value="failed">Failed</option>
            </select>
          </div>

          {filteredHistory.length === 0 ? (
            <EmptyState
              icon={<Mail className="h-6 w-6" />}
              title="No outreach records found"
              description="Save a draft in Compose & Personalize or adjust your status filter."
            />
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[960px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                      <th className="px-4 py-3">Company</th>
                      <th className="px-3 py-3">Recipient</th>
                      <th className="px-3 py-3">Subject</th>
                      <th className="px-3 py-3">Campaign</th>
                      <th className="px-3 py-3">Timestamp</th>
                      <th className="px-3 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredHistory.map((em) => (
                      <tr key={em.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                            {em.company_name}
                            <RecordTypeBadge isSample={em.is_sample} />
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-medium text-slate-800">{em.recipient_name || '—'}</div>
                          <div className="font-mono text-[10px] text-slate-500">
                            {em.recipient_email}
                          </div>
                        </td>
                        <td className="max-w-xs px-3 py-3">
                          <button
                            type="button"
                            onClick={() => setInspectEmail(em)}
                            className="block max-w-xs truncate text-left font-medium text-slate-800 hover:text-indigo-600 hover:underline"
                          >
                            {em.subject}
                          </button>
                          {em.attachment_name && (
                            <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                              <Paperclip className="h-3 w-3" /> {em.attachment_name}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-slate-600">{em.campaign_name || 'One-off'}</td>
                        <td className="px-3 py-3 whitespace-nowrap text-slate-500">
                          {formatDateTime(em.sent_at || em.created_at)}
                        </td>
                        <td className="px-3 py-3">
                          <Badge variant={outreachVariant(em.status)} dot>
                            {em.status}
                          </Badge>
                          <div className="mt-0.5 text-[10px] text-slate-400">
                            {em.provider === 'none' ? 'not sent' : em.provider}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-0.5">
                            {em.status === 'draft' && (
                              <button
                                type="button"
                                onClick={() => handleLoadDraft(em)}
                                className="rounded-md p-1.5 text-indigo-600 hover:bg-indigo-50"
                                title="Reopen and edit draft"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setInspectEmail(em)}
                              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-indigo-600"
                              title="View message"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteEmail(em.id)}
                              className="rounded-md p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                              title="Delete record"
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
            </div>
          )}
        </div>
      ) : tab === 'templates' ? (
        <OutreachTemplatesTab
          templates={templates}
          products={products}
          onUseTemplate={(tpl) => {
            setSubject(tpl.subject);
            setBody(tpl.body);
            if (tpl.product_id) {
              setProductId(String(tpl.product_id));
              setAttachmentMode('product');
            }
            setIsDirty(true);
            setApprovedToSend(false);
            setTab('compose');
            onToast('info', `Loaded template "${tpl.name}".`);
          }}
          onRefresh={load}
          onToast={onToast}
        />
      ) : (
        <OutreachSuppressionTab suppressed={suppressed} onRefresh={load} onToast={onToast} />
      )}

      {/* 5. FINAL REVIEW & APPROVAL MODAL */}
      <Modal
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        size="lg"
        title="Final Review & Approval"
        subtitle={`Review ${selectedLeads.length} recipient${selectedLeads.length === 1 ? '' : 's'}, message preview, and attachment before sending.`}
        footer={
          <>
            <button
              type="button"
              onClick={() => setReviewOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Back to Editor
            </button>
            <button
              type="button"
              disabled={submitting !== null}
              onClick={async () => {
                setReviewOpen(false);
                await handleSaveDraft();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
            >
              <Save className="h-3.5 w-3.5" /> Save as Draft
            </button>
            <button
              type="button"
              disabled={
                !gmailStatus.configured ||
                !approvedToSend ||
                submitting !== null ||
                selectedLeadIds.length === 0
              }
              onClick={handleConfirmSend}
              title={
                !gmailStatus.configured
                  ? 'Gmail OAuth2 is not connected — live sending is disabled'
                  : !approvedToSend
                    ? 'Tick the approval checkbox first'
                    : undefined
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {submitting === 'send'
                ? 'Sending...'
                : gmailStatus.configured
                  ? `Send via Gmail (${selectedLeads.length})`
                  : 'Send Disabled (Gmail Disconnected)'}
            </button>
          </>
        }
      >
        <div className="space-y-4 text-xs">
          {!gmailStatus.configured && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-950">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div>
                <strong>Gmail OAuth2 is disconnected.</strong> Live sending is locked and ExportSphere
                will never simulate delivery. You can still review and click <strong>Save as Draft</strong>.
              </div>
            </div>
          )}

          {variableWarnings.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50/80 p-3 text-amber-950">
              <div className="font-semibold">Missing / unknown variables:</div>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px]">
                {variableWarnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Recipients Summary */}
          <div className="rounded-xl border border-slate-200 p-3.5">
            <div className="flex items-center justify-between font-semibold text-slate-800">
              <span>Recipients ({selectedLeads.length})</span>
              {followUpAt && <span className="text-[11px] font-normal text-amber-700">Follow-up: {followUpAt}</span>}
            </div>
            <div className="mt-2 max-h-28 space-y-1 overflow-y-auto">
              {selectedLeads.map((l) => (
                <div key={l.id} className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                  <span className="truncate font-medium text-slate-800">
                    {l.company_name} ({l.buyer_name || 'Contact'})
                  </span>
                  <span className="shrink-0 font-mono text-slate-500">{l.email}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Attachment Summary */}
          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <span className="font-semibold text-slate-700">Attachment</span>
            {activeAttachment.included ? (
              <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                <Paperclip className="h-3.5 w-3.5" />
                {activeAttachment.name}
                {activeAttachment.size !== null ? ` (${formatBytes(activeAttachment.size)})` : ''}
              </span>
            ) : (
              <span className="text-slate-500">None</span>
            )}
          </div>

          {/* Rendered Preview */}
          <div className="space-y-2 rounded-xl border border-slate-200 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-800">Message Preview</span>
              {selectedLeads.length > 1 && (
                <select
                  value={previewLeadIdx}
                  onChange={(e) => setPreviewLeadIdx(Number(e.target.value))}
                  className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px]"
                >
                  {selectedLeads.map((l, idx) => (
                    <option key={l.id} value={idx}>
                      {l.company_name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="rounded bg-slate-50 px-2.5 py-1.5 text-slate-900">
              <strong>Subject:</strong> {renderPreviewText(subject, previewLead)}
            </div>
            <div className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded border border-slate-100 bg-white p-3 leading-relaxed text-slate-700">
              {renderPreviewText(body, previewLead)}
              {appendSignature && settings?.company.signature
                ? `\n\n${settings.company.signature}`
                : ''}
            </div>
          </div>

          {/* Explicit Approval Checkbox */}
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5 font-medium text-slate-800">
            <input
              type="checkbox"
              checked={approvedToSend}
              disabled={!gmailStatus.configured}
              onChange={(e) => setApprovedToSend(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 disabled:opacity-50"
            />
            <span>
              I have verified the recipient list, personalization, message content, and attachment,
              and I approve sending this email via Gmail (suppressed contacts are excluded and
              duplicates are skipped per settings).
            </span>
          </label>
        </div>
      </Modal>

      {/* Inspect Email Modal */}
      <Modal
        open={Boolean(inspectEmail)}
        onClose={() => setInspectEmail(null)}
        size="lg"
        title={inspectEmail?.subject || 'Email Details'}
        subtitle={
          inspectEmail
            ? `To: ${inspectEmail.recipient_name} <${inspectEmail.recipient_email}> · ${inspectEmail.company_name}`
            : ''
        }
        footer={
          inspectEmail ? (
            <>
              <button
                type="button"
                onClick={() => deleteEmail(inspectEmail.id)}
                className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
              >
                Delete
              </button>
              {inspectEmail.status === 'draft' && (
                <button
                  type="button"
                  onClick={() => handleLoadDraft(inspectEmail)}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <Pencil className="h-3.5 w-3.5" /> Reopen &amp; Edit Draft
                </button>
              )}
              {inspectEmail.status === 'sent' && (
                <>
                  <button
                    type="button"
                    onClick={() => updateEmailStatus(inspectEmail.id, 'replied')}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    Mark Replied
                  </button>
                  <button
                    type="button"
                    onClick={() => updateEmailStatus(inspectEmail.id, 'bounced')}
                    className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                  >
                    Mark Bounced
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setInspectEmail(null)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700"
              >
                Close
              </button>
            </>
          ) : undefined
        }
      >
        {inspectEmail && (
          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={outreachVariant(inspectEmail.status)} dot>
                {inspectEmail.status}
              </Badge>
              <RecordTypeBadge isSample={inspectEmail.is_sample} />
              <span className="text-slate-500">Provider: {inspectEmail.provider}</span>
              <span className="text-slate-400">
                · {formatDateTime(inspectEmail.sent_at || inspectEmail.created_at)}
              </span>
            </div>
            {inspectEmail.attachment_name && (
              <div className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-1 text-slate-700">
                <Paperclip className="h-3 w-3" /> {inspectEmail.attachment_name}
              </div>
            )}
            {inspectEmail.error_message && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-rose-800">
                <strong>Error:</strong> {inspectEmail.error_message}
              </div>
            )}
            <div className="max-h-80 overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-sm leading-relaxed text-slate-800">
              {inspectEmail.body}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
