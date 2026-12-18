import { useState } from 'react';
import { Copy, Eye, FileText, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { EmailTemplate, ExporterProduct } from '../../types';
import { api } from '../../lib/api';
import { Badge } from '../ui/Badge';
import { EmptyState } from '../ui/States';
import { Modal } from '../ui/Modal';

export function OutreachTemplatesTab({
  templates,
  products,
  onUseTemplate,
  onRefresh,
  onToast,
}: {
  templates: EmailTemplate[];
  products: ExporterProduct[];
  onUseTemplate: (tpl: EmailTemplate) => void;
  onRefresh: () => Promise<void>;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
}) {
  const [editingId, setEditingId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [productId, setProductId] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);
  const [previewTpl, setPreviewTpl] = useState<EmailTemplate | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setProductId('');
    setSubject('');
    setBody('');
  };

  const startEdit = (tpl: EmailTemplate) => {
    setEditingId(tpl.id);
    setName(tpl.name);
    setProductId(tpl.product_id ? String(tpl.product_id) : '');
    setSubject(tpl.subject);
    setBody(tpl.body);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !subject.trim() || !body.trim()) {
      onToast('warning', 'Template name, subject, and body are required.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        product_id: productId ? Number(productId) : null,
        subject: subject.trim(),
        body: body.trim(),
      };
      if (editingId) {
        await api.put(`/api/outreach/templates/${editingId}`, payload);
        onToast('success', 'Email template updated.');
      } else {
        await api.post('/api/outreach/templates', payload);
        onToast('success', 'Email template saved.');
      }
      resetForm();
      await onRefresh();
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Failed to save template.');
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async (tpl: EmailTemplate) => {
    try {
      await api.post('/api/outreach/templates', {
        name: `${tpl.name} (Copy)`.slice(0, 120),
        product_id: tpl.product_id ?? null,
        subject: tpl.subject,
        body: tpl.body,
        attach_product_pdf: Boolean(tpl.attach_product_pdf),
      });
      onToast('success', `Duplicated "${tpl.name}".`);
      await onRefresh();
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Failed to duplicate template.');
    }
  };

  const handleDelete = async (tpl: EmailTemplate) => {
    if (!window.confirm(`Delete template "${tpl.name}"?`)) return;
    try {
      await api.delete(`/api/outreach/templates/${tpl.id}`);
      if (editingId === tpl.id) resetForm();
      onToast('info', 'Template deleted.');
      await onRefresh();
    } catch (err: unknown) {
      onToast('error', (err as Error).message || 'Failed to delete template.');
    }
  };

  const inputCls =
    'mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none';

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      <form
        onSubmit={handleSave}
        className="space-y-3.5 rounded-xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] lg:col-span-5"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 className="text-sm font-semibold text-slate-900">
            {editingId ? 'Edit Email Template' : 'Create Reusable Template'}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
            >
              <X className="h-3.5 w-3.5" /> Cancel
            </button>
          )}
        </div>
        <div>
          <label className="text-xs font-semibold text-slate-700">Template Name *</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Singing Bowls Wholesale Intro"
            className={inputCls}
          />
        </div>
        <div>
          <label className="text-xs font-semibold text-slate-700">Linked Product (optional)</label>
          <select value={productId} onChange={(e) => setProductId(e.target.value)} className={inputCls}>
            <option value="">General (all products)</option>
            {products.map((p) => (
              <option key={p.id} value={String(p.id)}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="text-xs font-semibold text-slate-700">Subject *</label>
          <input
            type="text"
            required
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Handcrafted {{product_interest}} for {{company_name}}"
            className={inputCls}
          />
        </div>
        <div>
          <label className="text-xs font-semibold text-slate-700">Body *</label>
          <textarea
            rows={6}
            required
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Hello {{buyer_name}}, ..."
            className={inputCls}
          />
          <p className="mt-1 text-[11px] text-slate-400">
            Supports: <code className="font-mono">{'{{buyer_name}}'}</code>,{' '}
            <code className="font-mono">{'{{company_name}}'}</code>,{' '}
            <code className="font-mono">{'{{product_interest}}'}</code>,{' '}
            <code className="font-mono">{'{{city}}'}</code>,{' '}
            <code className="font-mono">{'{{sender_company}}'}</code>
          </p>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
        >
          <Plus className="h-3.5 w-3.5" />
          {saving ? 'Saving...' : editingId ? 'Update Template' : 'Save Template'}
        </button>
      </form>

      <div className="space-y-3 lg:col-span-7">
        {templates.length === 0 ? (
          <EmptyState
            icon={<FileText className="h-6 w-6" />}
            title="No saved templates yet"
            description="Create reusable outreach templates linked to specific catalogue products or buyer segments."
          />
        ) : (
          templates.map((t) => (
            <div
              key={t.id}
              className={`rounded-xl border bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition ${
                editingId === t.id ? 'border-indigo-400 ring-2 ring-indigo-500/15' : 'border-slate-200/80'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">{t.name}</h3>
                    {t.product_name && <Badge variant="indigo">{t.product_name}</Badge>}
                  </div>
                  <p className="mt-1 text-xs font-medium text-slate-700">{t.subject}</p>
                  <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-xs text-slate-500">
                    {t.body}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onUseTemplate(t)}
                    className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    Use
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTpl(t)}
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
                    title="Preview template"
                  >
                    <Eye className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => startEdit(t)}
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 hover:text-indigo-600"
                    title="Edit template"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDuplicate(t)}
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 hover:text-indigo-600"
                    title="Duplicate template"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(t)}
                    className="rounded-lg border border-slate-200 p-1.5 text-rose-600 hover:bg-rose-50"
                    title="Delete template"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      <Modal
        open={Boolean(previewTpl)}
        onClose={() => setPreviewTpl(null)}
        title={previewTpl?.name || 'Template Preview'}
        subtitle={previewTpl?.product_name ? `Linked product: ${previewTpl.product_name}` : 'General template'}
        footer={
          previewTpl ? (
            <>
              <button
                type="button"
                onClick={() => setPreviewTpl(null)}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  onUseTemplate(previewTpl);
                  setPreviewTpl(null);
                }}
                className="rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Load into Composer
              </button>
            </>
          ) : undefined
        }
      >
        {previewTpl && (
          <div className="space-y-3 text-sm">
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
              <span className="font-semibold text-slate-700">Subject:</span> {previewTpl.subject}
            </div>
            <div className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-4 leading-relaxed text-slate-800">
              {previewTpl.body}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
