import { useEffect, useState } from 'react';
import {
  AI_CLASSIFICATIONS,
  EMAIL_VERIFICATION_STATUSES,
  LEAD_SOURCES,
  OUTREACH_STATUSES,
  PRODUCT_CATEGORIES,
  type AiClassification,
  type EmailVerificationStatus,
  type Lead,
  type OutreachStatus,
} from '../../types';
import { api } from '../../lib/api';
import { Modal } from '../ui/Modal';

interface LeadFormState {
  buyer_name: string;
  company_name: string;
  designation: string;
  country: string;
  state: string;
  city: string;
  website: string;
  email: string;
  phone: string;
  product_interest: string;
  lead_source: string;
  email_verification_status: EmailVerificationStatus;
  ai_classification: AiClassification;
  outreach_status: OutreachStatus;
  hs_code: string;
  industry: string;
  follow_up_date: string;
  buyer_type: string;
  source_url: string;
  notes: string;
  is_sample: boolean;
}

const EMPTY_FORM: LeadFormState = {
  buyer_name: '',
  company_name: '',
  designation: '',
  country: 'United States',
  state: '',
  city: '',
  website: '',
  email: '',
  phone: '',
  product_interest: 'Singing Bowls',
  lead_source: 'Manual Entry',
  email_verification_status: 'Pending',
  ai_classification: 'Unclassified',
  outreach_status: 'New',
  hs_code: '',
  industry: '',
  follow_up_date: '',
  buyer_type: '',
  source_url: '',
  notes: '',
  is_sample: false,
};

export function LeadFormModal({
  open,
  onClose,
  lead,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  lead?: Lead | null;
  onSaved: (saved: Lead, isEdit: boolean) => void;
}) {
  const [form, setForm] = useState<LeadFormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<Partial<Record<keyof LeadFormState, string>>>({});
  const [serverError, setServerError] = useState('');
  const [saving, setSaving] = useState(false);

  const isEdit = Boolean(lead);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setServerError('');
    if (lead) {
      setForm({
        buyer_name: lead.buyer_name,
        company_name: lead.company_name,
        designation: lead.designation || '',
        country: lead.country || 'United States',
        state: lead.state || '',
        city: lead.city || '',
        website: lead.website || '',
        email: lead.email,
        phone: lead.phone || '',
        product_interest: lead.product_interest || 'Singing Bowls',
        lead_source: lead.lead_source || 'Manual Entry',
        email_verification_status: lead.email_verification_status,
        ai_classification: lead.ai_classification,
        outreach_status: lead.outreach_status,
        hs_code: lead.hs_code || '',
        industry: lead.industry || '',
        follow_up_date: lead.follow_up_date ? lead.follow_up_date.slice(0, 10) : '',
        buyer_type: lead.buyer_type || '',
        source_url: lead.source_url || '',
        notes: lead.notes || '',
        is_sample: Boolean(lead.is_sample),
      });
    } else {
      setForm(EMPTY_FORM);
    }
  }, [open, lead]);

  const setField = <K extends keyof LeadFormState>(key: K, value: LeadFormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const validate = (): boolean => {
    const next: Partial<Record<keyof LeadFormState, string>> = {};
    if (!isEdit && !form.buyer_name.trim()) next.buyer_name = 'Buyer name is required.';
    if (!form.company_name.trim()) next.company_name = 'Company name is required.';
    if (!form.country.trim()) next.country = 'Country is required.';
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      next.email = 'Enter a valid email address (or leave blank if unavailable).';
    }
    if (form.website.trim() && !/^https?:\/\/.+/i.test(form.website.trim())) {
      next.website = 'Include http:// or https:// in the website URL.';
    }
    if (!form.product_interest.trim()) next.product_interest = 'Product interest is required.';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    setSaving(true);
    setServerError('');
    try {
      const saved = isEdit && lead
        ? await api.put<Lead>(`/api/leads/${lead.id}`, form)
        : await api.post<Lead>('/api/leads', form);
      onSaved(saved, isEdit);
      onClose();
    } catch (err: unknown) {
      setServerError((err as Error).message || 'Failed to save lead.');
    } finally {
      setSaving(false);
    }
  };

  const inputClass = (hasErr?: boolean) =>
    `mt-1 w-full rounded-lg border px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
      hasErr
        ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/15'
        : 'border-slate-200 focus:border-indigo-500 focus:ring-indigo-500/15'
    }`;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit Buyer Lead' : 'Add New Buyer Lead'}
      subtitle={
        isEdit
          ? `Updating ${lead?.company_name}`
          : 'New leads are saved as Real records by default.'
      }
      size="lg"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="lead-form"
            disabled={saving}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
          >
            {saving ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Lead'}
          </button>
        </>
      }
    >
      <form id="lead-form" onSubmit={handleSubmit} className="space-y-4">
        {serverError && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
            {serverError}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="text-xs font-medium text-slate-700">
              Buyer Name {isEdit ? '' : '*'}
            </label>
            <input
              type="text"
              value={form.buyer_name}
              onChange={(e) => setField('buyer_name', e.target.value)}
              placeholder="e.g. Jordan Taylor"
              className={inputClass(Boolean(errors.buyer_name))}
            />
            {errors.buyer_name && <p className="mt-1 text-xs text-rose-600">{errors.buyer_name}</p>}
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700">Company Name *</label>
            <input
              type="text"
              value={form.company_name}
              onChange={(e) => setField('company_name', e.target.value)}
              placeholder="e.g. Gulf Coast Decor LLC"
              className={inputClass(Boolean(errors.company_name))}
            />
            {errors.company_name && (
              <p className="mt-1 text-xs text-rose-600">{errors.company_name}</p>
            )}
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700">Designation</label>
            <input
              type="text"
              value={form.designation}
              onChange={(e) => setField('designation', e.target.value)}
              placeholder="e.g. Director of Sourcing"
              className={inputClass()}
            />
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700">
              Email <span className="font-normal text-slate-400">(optional if unavailable)</span>
            </label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setField('email', e.target.value)}
              placeholder="buyer@company.com"
              className={inputClass(Boolean(errors.email))}
            />
            {errors.email && <p className="mt-1 text-xs text-rose-600">{errors.email}</p>}
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700">Phone Number</label>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => setField('phone', e.target.value)}
              placeholder="+1-713-555-0100"
              className={inputClass()}
            />
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700">Website</label>
            <input
              type="text"
              value={form.website}
              onChange={(e) => setField('website', e.target.value)}
              placeholder="https://company.com"
              className={inputClass(Boolean(errors.website))}
            />
            {errors.website && <p className="mt-1 text-xs text-rose-600">{errors.website}</p>}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="text-xs font-medium text-slate-700">Country *</label>
            <input
              type="text"
              value={form.country}
              onChange={(e) => setField('country', e.target.value)}
              placeholder="United States"
              className={inputClass(Boolean(errors.country))}
            />
            {errors.country && <p className="mt-1 text-xs text-rose-600">{errors.country}</p>}
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">State / Province</label>
            <input
              type="text"
              value={form.state}
              onChange={(e) => setField('state', e.target.value)}
              placeholder="Texas"
              className={inputClass()}
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">City</label>
            <input
              type="text"
              value={form.city}
              onChange={(e) => setField('city', e.target.value)}
              placeholder="Houston"
              className={inputClass()}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="text-xs font-medium text-slate-700">Product Interest *</label>
            <select
              value={form.product_interest}
              onChange={(e) => setField('product_interest', e.target.value)}
              className={inputClass(Boolean(errors.product_interest))}
            >
              {form.product_interest && !PRODUCT_CATEGORIES.includes(form.product_interest) && (
                <option value={form.product_interest}>{form.product_interest}</option>
              )}
              {PRODUCT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Lead Source</label>
            <select
              value={form.lead_source}
              onChange={(e) => setField('lead_source', e.target.value)}
              className={inputClass()}
            >
              {form.lead_source && !LEAD_SOURCES.includes(form.lead_source) && (
                <option value={form.lead_source}>{form.lead_source}</option>
              )}
              {LEAD_SOURCES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="text-xs font-medium text-slate-700">Email Verification</label>
            <select
              value={form.email_verification_status}
              onChange={(e) =>
                setField('email_verification_status', e.target.value as EmailVerificationStatus)
              }
              className={inputClass()}
            >
              {EMAIL_VERIFICATION_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">AI Classification</label>
            <select
              value={form.ai_classification}
              onChange={(e) => setField('ai_classification', e.target.value as AiClassification)}
              className={inputClass()}
            >
              {AI_CLASSIFICATIONS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Outreach Status</label>
            <select
              value={form.outreach_status}
              onChange={(e) => setField('outreach_status', e.target.value as OutreachStatus)}
              className={inputClass()}
            >
              {OUTREACH_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="text-xs font-medium text-slate-700">HS Code (optional)</label>
            <input
              type="text"
              value={form.hs_code}
              onChange={(e) => setField('hs_code', e.target.value)}
              placeholder="e.g. 830610"
              className={inputClass()}
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Industry (optional)</label>
            <input
              type="text"
              value={form.industry}
              onChange={(e) => setField('industry', e.target.value)}
              placeholder="e.g. Home Goods Store, Importer"
              className={inputClass()}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="text-xs font-medium text-slate-700">Follow-up Date</label>
            <input
              type="date"
              value={form.follow_up_date}
              onChange={(e) => setField('follow_up_date', e.target.value)}
              className={inputClass()}
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Buyer Type (optional)</label>
            <input
              type="text"
              value={form.buyer_type}
              onChange={(e) => setField('buyer_type', e.target.value)}
              placeholder="e.g. Importer, Wholesaler"
              className={inputClass()}
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Source URL (optional)</label>
            <input
              type="url"
              value={form.source_url}
              onChange={(e) => setField('source_url', e.target.value)}
              placeholder="https://..."
              className={inputClass()}
            />
          </div>
        </div>

        <div>
          <label className="text-xs font-medium text-slate-700">Notes</label>
          <textarea
            rows={3}
            value={form.notes}
            onChange={(e) => setField('notes', e.target.value)}
            placeholder="MOQ preferences, certifications requested, follow-up reminders..."
            className={inputClass()}
          />
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-600">
          <input
            type="checkbox"
            checked={form.is_sample}
            onChange={(e) => setField('is_sample', e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
          Mark this record as synthetic <strong>Sample</strong> data (leave unchecked for real
          buyers)
        </label>
      </form>
    </Modal>
  );
}
