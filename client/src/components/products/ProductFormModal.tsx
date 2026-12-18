import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  DollarSign,
  Download,
  ExternalLink,
  Eye,
  Factory,
  FileEdit,
  FileText,
  Globe2,
  ImagePlus,
  Info,
  Package,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  CURRENCIES,
  PRODUCT_AVAILABILITIES,
  PRODUCT_CATEGORIES,
  type Currency,
  type ExporterProduct,
  type HsCodeSuggestion,
  type ProductAvailability,
  type ProductStatus,
} from '../../types';
import { api } from '../../lib/api';
import { formatBytes } from '../../lib/utils';
import { Modal } from '../ui/Modal';
import { ConfirmDialog } from '../ui/ConfirmDialog';

export interface ProductFormState {
  name: string;
  category: string;
  hs_code: string;
  description: string;
  price: string;
  currency: Currency;
  price_range: string;
  payment_terms: string;
  moq: string;
  moq_unit: string;
  production_capacity: string;
  capacity_unit: string;
  country_of_origin: string;
  availability: ProductAvailability;
  lead_time: string;
  status: ProductStatus;
}

const EMPTY_FORM: ProductFormState = {
  name: '',
  category: 'Singing Bowls',
  hs_code: '',
  description: '',
  price: '',
  currency: 'USD',
  price_range: '',
  payment_terms: '',
  moq: '10',
  moq_unit: 'pieces',
  production_capacity: '',
  capacity_unit: '',
  country_of_origin: 'India',
  availability: 'In Stock',
  lead_time: '',
  status: 'draft',
};

const MAX_IMAGES = 8;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_PDF_BYTES = 15 * 1024 * 1024; // 15 MB
const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const ALLOWED_IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.webp'];

const MOQ_UNITS = ['pieces', 'sets', 'units', 'kg', 'pairs', 'boxes', 'cartons', 'meters'];
const CAPACITY_UNITS = [
  '',
  'pieces / month',
  'sets / month',
  'units / month',
  'kg / month',
  'cartons / month',
  'pieces / week',
  'containers / month',
];

function productToForm(p: ExporterProduct): ProductFormState {
  return {
    name: p.name,
    category: p.category,
    hs_code: p.hs_code || '',
    description: p.description,
    price: String(p.price),
    currency: p.currency,
    price_range: p.price_range || '',
    payment_terms: p.payment_terms || '',
    moq: String(p.moq),
    moq_unit: p.moq_unit || 'pieces',
    production_capacity: p.production_capacity || '',
    capacity_unit: p.capacity_unit || '',
    country_of_origin: p.country_of_origin || 'India',
    availability: p.availability,
    lead_time: p.lead_time || '',
    status: p.status,
  };
}

// Sends multipart FormData with real upload progress events using XMLHttpRequest.
// Uses withCredentials so the HttpOnly ExportSphere session cookie is included.
function uploadWithProgress<T>(
  url: string,
  formData: FormData,
  onProgress: (percent: number) => void
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.withCredentials = true;

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        onProgress(Math.min(100, Math.round((evt.loaded / evt.total) * 100)));
      }
    };

    xhr.onload = () => {
      let data: unknown = null;
      try {
        data = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        data = null;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve(data as T);
      } else {
        const msg =
          data && typeof data === 'object' && 'error' in data
            ? String((data as { error: unknown }).error)
            : `Upload failed (HTTP ${xhr.status}).`;
        reject(new Error(msg));
      }
    };

    xhr.onerror = () => reject(new Error('Network error during upload. Please try again.'));
    xhr.onabort = () => reject(new Error('Upload was cancelled.'));
    xhr.send(formData);
  });
}

type FormErrors = Partial<Record<keyof ProductFormState, string>>;

function validateForm(form: ProductFormState): FormErrors {
  const errs: FormErrors = {};
  if (form.name.trim().length < 2) {
    errs.name = 'Enter a product name (at least 2 characters).';
  }
  if (form.category.trim().length < 2) {
    errs.category = 'Select or enter a product category.';
  }
  const hs = form.hs_code.trim();
  if (hs && !/^\d{2,6}$/.test(hs)) {
    errs.hs_code = 'HS code must be 2 to 6 digits with no letters or spaces (e.g. 830610).';
  }
  if (form.description.trim().length < 5) {
    errs.description = 'Enter a description of at least 5 characters.';
  }
  const priceNum = Number(form.price);
  if (form.price.trim() === '' || !Number.isFinite(priceNum) || priceNum <= 0) {
    errs.price = 'Enter a positive unit price greater than 0.';
  } else if (priceNum > 10_000_000) {
    errs.price = 'Unit price cannot exceed 10,000,000.';
  }
  if (!CURRENCIES.includes(form.currency)) {
    errs.currency = 'Select a supported currency.';
  }
  const moqNum = Number(form.moq);
  if (form.moq.trim() === '' || !Number.isInteger(moqNum) || moqNum < 1) {
    errs.moq = 'MOQ must be a whole number of at least 1.';
  } else if (moqNum > 10_000_000) {
    errs.moq = 'MOQ cannot exceed 10,000,000.';
  }
  if (!form.moq_unit.trim()) {
    errs.moq_unit = 'Enter an MOQ unit (e.g. pieces, sets).';
  }
  const cap = form.production_capacity.trim();
  if (cap) {
    if (cap.length > 150) {
      errs.production_capacity = 'Keep production capacity under 150 characters.';
    } else if (/^-?\d+(\.\d+)?$/.test(cap) && Number(cap) <= 0) {
      errs.production_capacity = 'Production capacity must be a positive number.';
    }
  }
  if (form.country_of_origin.trim().length < 2) {
    errs.country_of_origin = 'Enter the country of origin (e.g. India).';
  }
  return errs;
}

const inputBase =
  'mt-1 h-10 w-full rounded-lg border bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 transition focus:outline-none focus:ring-2';
const inputOk = `${inputBase} border-slate-200 focus:border-indigo-500 focus:ring-indigo-500/15`;
const inputErr = `${inputBase} border-rose-300 bg-rose-50/30 focus:border-rose-500 focus:ring-rose-500/15`;

function FieldLabel({
  label,
  required,
  htmlFor,
}: {
  label: string;
  required?: boolean;
  htmlFor?: string;
}) {
  return (
    <label htmlFor={htmlFor} className="block text-xs font-semibold text-slate-700">
      {label}
      {required && <span className="ml-0.5 text-rose-500">*</span>}
    </label>
  );
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-rose-600">
      <AlertCircle className="h-3 w-3 shrink-0" />
      {message}
    </p>
  );
}

export function ProductFormModal({
  open,
  product,
  onClose,
  onSaved,
  onPreview,
  onToast,
}: {
  open: boolean;
  product: ExporterProduct | null;
  onClose: () => void;
  onSaved: (saved: ExporterProduct) => Promise<void> | void;
  onPreview?: (product: ExporterProduct) => void;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
}) {
  const [editing, setEditing] = useState<ExporterProduct | null>(product);
  const [form, setForm] = useState<ProductFormState>(EMPTY_FORM);
  const [initialSnapshot, setInitialSnapshot] = useState<string>(JSON.stringify(EMPTY_FORM));
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitError, setSubmitError] = useState('');
  const [saving, setSaving] = useState(false);

  // HS Code AI suggestions
  const [suggestingHs, setSuggestingHs] = useState(false);
  const [hsSuggestions, setHsSuggestions] = useState<HsCodeSuggestion[]>([]);
  const [hsDisclaimer, setHsDisclaimer] = useState('');
  const [hsError, setHsError] = useState('');

  // Media uploads
  const [imgProgress, setImgProgress] = useState<number | null>(null);
  const [pdfProgress, setPdfProgress] = useState<number | null>(null);
  const [reordering, setReordering] = useState(false);
  const [imgError, setImgError] = useState('');
  const [pdfError, setPdfError] = useState('');
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  const imgInputRef = useRef<HTMLInputElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setEditing(product);
    const nextForm = product ? productToForm(product) : EMPTY_FORM;
    setForm(nextForm);
    setInitialSnapshot(JSON.stringify(nextForm));
    setErrors({});
    setSubmitError('');
    setHsSuggestions([]);
    setHsDisclaimer('');
    setHsError('');
    setImgProgress(null);
    setPdfProgress(null);
    setImgError('');
    setPdfError('');
    setConfirmDiscardOpen(false);
  }, [open, product]);

  const isDirty = useMemo(
    () => JSON.stringify(form) !== initialSnapshot,
    [form, initialSnapshot]
  );

  const updateField = <K extends keyof ProductFormState>(key: K, value: ProductFormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
    if (submitError) setSubmitError('');
  };

  const handleRequestClose = useCallback(() => {
    if (confirmDiscardOpen || saving || imgProgress !== null || pdfProgress !== null) return;
    if (isDirty) {
      setConfirmDiscardOpen(true);
      return;
    }
    onClose();
  }, [confirmDiscardOpen, isDirty, saving, imgProgress, pdfProgress, onClose]);

  const refreshEditing = async (id: number) => {
    const fresh = await api.get<ExporterProduct>(`/api/exporter/products/${id}`);
    setEditing(fresh);
    await onSaved(fresh);
  };

  const handleSuggestHs = async () => {
    if (form.name.trim().length < 2) {
      setHsError('Enter a product name first so AI can suggest an HS code.');
      return;
    }
    setSuggestingHs(true);
    setHsError('');
    try {
      const res = await api.post<{ suggestions: HsCodeSuggestion[]; disclaimer: string }>(
        '/api/discovery/suggest-hs',
        { name: form.name, category: form.category, description: form.description }
      );
      setHsSuggestions(res.suggestions || []);
      setHsDisclaimer(res.disclaimer || '');
      if (!res.suggestions || res.suggestions.length === 0) {
        setHsError('No HS code suggestions returned for this product.');
      }
    } catch (err: unknown) {
      setHsError((err as Error).message || 'AI HS code suggestion is currently unavailable.');
    } finally {
      setSuggestingHs(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    const errs = validateForm(form);
    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      setSubmitError('Please fix the highlighted fields before saving.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        category: form.category.trim(),
        hs_code: form.hs_code.trim(),
        description: form.description.trim(),
        price: Number(form.price),
        currency: form.currency,
        price_range: form.price_range.trim(),
        payment_terms: form.payment_terms.trim(),
        moq: Number(form.moq),
        moq_unit: form.moq_unit.trim(),
        production_capacity: form.production_capacity.trim(),
        capacity_unit: form.capacity_unit.trim(),
        country_of_origin: form.country_of_origin.trim(),
        availability: form.availability,
        lead_time: form.lead_time.trim(),
        status: form.status,
      };

      if (editing) {
        const updated = await api.put<ExporterProduct>(
          `/api/exporter/products/${editing.id}`,
          payload
        );
        setEditing(updated);
        const synced = productToForm(updated);
        setForm(synced);
        setInitialSnapshot(JSON.stringify(synced));
        onToast('success', `Saved changes to "${updated.name}".`);
        await onSaved(updated);
      } else {
        const created = await api.post<ExporterProduct>('/api/exporter/products', payload);
        setEditing(created);
        const synced = productToForm(created);
        setForm(synced);
        setInitialSnapshot(JSON.stringify(synced));
        onToast(
          'success',
          `Created "${created.name}". You can now upload product images or a PDF catalogue below.`
        );
        await onSaved(created);
      }
    } catch (err: unknown) {
      const msg = (err as Error).message || 'Failed to save product.';
      setSubmitError(msg);
      onToast('error', msg);
    } finally {
      setSaving(false);
    }
  };

  const handleUploadImages = async (fileList: FileList | null) => {
    if (!editing || !fileList || fileList.length === 0) return;
    setImgError('');

    const files = Array.from(fileList);
    const remaining = MAX_IMAGES - editing.images.length;
    if (remaining <= 0) {
      setImgError(`Maximum ${MAX_IMAGES} images reached. Remove an image to upload another.`);
      if (imgInputRef.current) imgInputRef.current.value = '';
      return;
    }
    if (files.length > remaining) {
      setImgError(
        `You can upload at most ${remaining} more image${remaining === 1 ? '' : 's'} (${MAX_IMAGES} max per product).`
      );
      if (imgInputRef.current) imgInputRef.current.value = '';
      return;
    }

    for (const file of files) {
      const lower = file.name.toLowerCase();
      const extOk = ALLOWED_IMAGE_EXTS.some((ext) => lower.endsWith(ext));
      if (!extOk || (file.type && !ALLOWED_IMAGE_TYPES.has(file.type))) {
        setImgError(`"${file.name}" is not supported. Only PNG, JPEG, and WebP images are allowed.`);
        if (imgInputRef.current) imgInputRef.current.value = '';
        return;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        setImgError(
          `"${file.name}" is ${formatBytes(file.size)}. Each image must be 5 MB or smaller.`
        );
        if (imgInputRef.current) imgInputRef.current.value = '';
        return;
      }
    }

    setImgProgress(5);
    try {
      const fd = new FormData();
      files.forEach((f) => fd.append('images', f));
      await uploadWithProgress(
        `/api/exporter/products/${editing.id}/images`,
        fd,
        (pct) => setImgProgress(pct)
      );
      onToast('success', `Uploaded ${files.length} image${files.length === 1 ? '' : 's'}.`);
      await refreshEditing(editing.id);
    } catch (err: unknown) {
      setImgError((err as Error).message || 'Image upload failed.');
    } finally {
      setImgProgress(null);
      if (imgInputRef.current) imgInputRef.current.value = '';
    }
  };

  const handleMoveImage = async (index: number, direction: -1 | 1) => {
    if (!editing || reordering) return;
    const target = index + direction;
    if (target < 0 || target >= editing.images.length) return;

    const nextImages = [...editing.images];
    const [moved] = nextImages.splice(index, 1);
    nextImages.splice(target, 0, moved);
    const imageIds = nextImages.map((img) => img.id);

    setReordering(true);
    setImgError('');
    try {
      await api.put(`/api/exporter/products/${editing.id}/images/reorder`, { imageIds });
      await refreshEditing(editing.id);
    } catch (err: unknown) {
      setImgError((err as Error).message || 'Could not reorder images.');
    } finally {
      setReordering(false);
    }
  };

  const handleDeleteImage = async (imageId: number) => {
    if (!editing) return;
    setImgError('');
    try {
      await api.delete(`/api/exporter/products/${editing.id}/images/${imageId}`);
      onToast('info', 'Image removed.');
      await refreshEditing(editing.id);
    } catch (err: unknown) {
      setImgError((err as Error).message || 'Failed to remove image.');
    }
  };

  const handleUploadPdf = async (file: File | undefined) => {
    if (!editing || !file) return;
    setPdfError('');

    const isPdf = file.name.toLowerCase().endsWith('.pdf');
    if (!isPdf || (file.type && file.type !== 'application/pdf')) {
      setPdfError(`"${file.name}" is not a PDF file. Only .pdf catalogues are allowed.`);
      if (pdfInputRef.current) pdfInputRef.current.value = '';
      return;
    }
    if (file.size > MAX_PDF_BYTES) {
      setPdfError(`"${file.name}" is ${formatBytes(file.size)}. Maximum PDF size is 15 MB.`);
      if (pdfInputRef.current) pdfInputRef.current.value = '';
      return;
    }

    setPdfProgress(5);
    try {
      const fd = new FormData();
      fd.append('file', file);
      await uploadWithProgress(
        `/api/exporter/products/${editing.id}/catalogue`,
        fd,
        (pct) => setPdfProgress(pct)
      );
      onToast('success', 'Product catalogue PDF uploaded.');
      await refreshEditing(editing.id);
    } catch (err: unknown) {
      setPdfError((err as Error).message || 'Catalogue PDF upload failed.');
    } finally {
      setPdfProgress(null);
      if (pdfInputRef.current) pdfInputRef.current.value = '';
    }
  };

  const handleDeletePdf = async () => {
    if (!editing) return;
    setPdfError('');
    try {
      await api.delete(`/api/exporter/products/${editing.id}/catalogue`);
      onToast('info', 'Catalogue PDF removed.');
      await refreshEditing(editing.id);
    } catch (err: unknown) {
      setPdfError((err as Error).message || 'Failed to remove catalogue PDF.');
    }
  };

  // Preserve custom category from an existing product without losing it
  const categoryOptions = useMemo(() => {
    const base = [...PRODUCT_CATEGORIES] as string[];
    if (form.category && !base.includes(form.category)) {
      base.unshift(form.category);
    }
    return base;
  }, [form.category]);

  const capacityUnitOptions = useMemo(() => {
    const base = [...CAPACITY_UNITS];
    if (form.capacity_unit && !base.includes(form.capacity_unit)) {
      base.push(form.capacity_unit);
    }
    return base;
  }, [form.capacity_unit]);

  const busy = saving || imgProgress !== null || pdfProgress !== null;

  return (
    <>
      <Modal
        open={open}
        onClose={handleRequestClose}
        title={editing ? `Edit Product — ${editing.name}` : 'Add New Product'}
        subtitle={
          editing
            ? 'Update specifications, pricing, media, and marketplace visibility. Existing details are preserved.'
            : 'Create an export-ready product listing. Save first to attach product images and a PDF catalogue.'
        }
        size="xl"
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            <div className="text-xs">
              {isDirty ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-amber-700">
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  Unsaved changes
                </span>
              ) : editing ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  All changes saved
                </span>
              ) : (
                <span className="text-slate-400">Fields marked * are required</span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {editing && onPreview && !isDirty && (
                <button
                  type="button"
                  onClick={() => onPreview(editing)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Eye className="h-3.5 w-3.5" />
                  Preview
                </button>
              )}
              <button
                type="button"
                onClick={handleRequestClose}
                disabled={busy}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {editing && !isDirty ? 'Close' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => formRef.current?.requestSubmit()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
              >
                {saving
                  ? 'Saving...'
                  : editing
                    ? 'Save Changes'
                    : 'Create Product'}
              </button>
            </div>
          </div>
        }
      >
        <form ref={formRef} onSubmit={handleSubmit} noValidate className="space-y-6">
          {submitError && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{submitError}</span>
            </div>
          )}

          {/* 1. Basic Information */}
          <section className="rounded-xl border border-slate-200/80 bg-white p-4 sm:p-5">
            <div className="mb-4 flex items-center gap-2 border-b border-slate-100 pb-3">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                <Package className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">1. Basic Information</h3>
                <p className="text-[11px] text-slate-500">
                  Core product identity, export classification, and buyer-facing specifications.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <FieldLabel label="Product Name" required htmlFor="prod-name" />
                <input
                  id="prod-name"
                  type="text"
                  value={form.name}
                  onChange={(e) => updateField('name', e.target.value)}
                  placeholder="e.g. Hand-Hammered Tibetan Brass Singing Bowl Set"
                  className={errors.name ? inputErr : inputOk}
                />
                <FieldError message={errors.name} />
              </div>

              <div>
                <FieldLabel label="Product Category" required htmlFor="prod-category" />
                <select
                  id="prod-category"
                  value={form.category}
                  onChange={(e) => updateField('category', e.target.value)}
                  className={errors.category ? inputErr : inputOk}
                >
                  {categoryOptions.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <FieldError message={errors.category} />
              </div>

              <div>
                <FieldLabel label="HS Code (2–6 digits)" htmlFor="prod-hs" />
                <div className="mt-1 flex gap-2">
                  <input
                    id="prod-hs"
                    type="text"
                    value={form.hs_code}
                    onChange={(e) => updateField('hs_code', e.target.value.replace(/\s+/g, ''))}
                    placeholder="e.g. 830610"
                    maxLength={20}
                    className={`h-10 min-w-0 flex-1 rounded-lg border bg-white px-3 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:ring-2 focus:outline-none ${
                      errors.hs_code
                        ? 'border-rose-300 bg-rose-50/30 focus:border-rose-500 focus:ring-rose-500/15'
                        : 'border-slate-200 focus:border-indigo-500 focus:ring-indigo-500/15'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={handleSuggestHs}
                    disabled={suggestingHs}
                    className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-60"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {suggestingHs ? 'Suggesting...' : 'Suggest AI'}
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Optional. Used for Trade Intelligence &amp; customs classification (e.g. 830610 for brass bells/bowls).
                </p>
                <FieldError message={errors.hs_code} />
                {hsError && (
                  <p className="mt-1 text-[11px] font-medium text-amber-700">{hsError}</p>
                )}
              </div>

              {hsSuggestions.length > 0 && (
                <div className="rounded-lg border border-indigo-100 bg-indigo-50/60 p-3 sm:col-span-2">
                  <div className="text-[11px] font-semibold text-indigo-900">
                    AI-Suggested HS Codes (click to apply)
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {hsSuggestions.map((s) => (
                      <button
                        key={s.hsCode}
                        type="button"
                        onClick={() => updateField('hs_code', s.hsCode)}
                        title={s.rationale}
                        className="rounded-md border border-indigo-200 bg-white px-2.5 py-1 text-left text-xs text-slate-800 hover:border-indigo-400 hover:bg-indigo-50"
                      >
                        <span className="font-mono font-semibold text-indigo-700">{s.hsCode}</span>
                        <span className="ml-1.5 text-slate-600">{s.description}</span>
                      </button>
                    ))}
                  </div>
                  {hsDisclaimer && (
                    <p className="mt-1.5 text-[10px] text-indigo-700/80">{hsDisclaimer}</p>
                  )}
                </div>
              )}

              <div className="sm:col-span-2">
                <div className="flex items-center justify-between">
                  <FieldLabel label="Product Description & Specifications" required htmlFor="prod-desc" />
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    {form.description.length} / 5000
                  </span>
                </div>
                <textarea
                  id="prod-desc"
                  rows={4}
                  maxLength={5000}
                  value={form.description}
                  onChange={(e) => updateField('description', e.target.value)}
                  placeholder="Include materials, dimensions, weight, finish, packaging, certifications, and included accessories (e.g. cushion and wooden mallet)."
                  className={`mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:ring-2 focus:outline-none ${
                    errors.description
                      ? 'border-rose-300 bg-rose-50/30 focus:border-rose-500 focus:ring-rose-500/15'
                      : 'border-slate-200 focus:border-indigo-500 focus:ring-indigo-500/15'
                  }`}
                />
                <FieldError message={errors.description} />
              </div>
            </div>
          </section>

          {/* 2. Pricing and Order Details */}
          <section className="rounded-xl border border-slate-200/80 bg-white p-4 sm:p-5">
            <div className="mb-4 flex items-center gap-2 border-b border-slate-100 pb-3">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                <DollarSign className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">2. Pricing &amp; Order Details</h3>
                <p className="text-[11px] text-slate-500">
                  Indicative export pricing, minimum order requirements, and commercial terms.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <FieldLabel label="Unit Price" required htmlFor="prod-price" />
                <input
                  id="prod-price"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={form.price}
                  onChange={(e) => updateField('price', e.target.value)}
                  placeholder="e.g. 24.50"
                  className={errors.price ? inputErr : inputOk}
                />
                <FieldError message={errors.price} />
              </div>

              <div>
                <FieldLabel label="Currency" required htmlFor="prod-currency" />
                <select
                  id="prod-currency"
                  value={form.currency}
                  onChange={(e) => updateField('currency', e.target.value as Currency)}
                  className={errors.currency ? inputErr : inputOk}
                >
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <FieldError message={errors.currency} />
              </div>

              <div>
                <FieldLabel label="MOQ" required htmlFor="prod-moq" />
                <input
                  id="prod-moq"
                  type="number"
                  step="1"
                  min="1"
                  value={form.moq}
                  onChange={(e) => updateField('moq', e.target.value)}
                  placeholder="e.g. 25"
                  className={errors.moq ? inputErr : inputOk}
                />
                <FieldError message={errors.moq} />
              </div>

              <div>
                <FieldLabel label="MOQ Unit" required htmlFor="prod-moq-unit" />
                <input
                  id="prod-moq-unit"
                  type="text"
                  list="moq-unit-options"
                  value={form.moq_unit}
                  onChange={(e) => updateField('moq_unit', e.target.value)}
                  placeholder="pieces"
                  maxLength={40}
                  className={errors.moq_unit ? inputErr : inputOk}
                />
                <datalist id="moq-unit-options">
                  {MOQ_UNITS.map((u) => (
                    <option key={u} value={u} />
                  ))}
                </datalist>
                <FieldError message={errors.moq_unit} />
              </div>

              <div className="sm:col-span-2">
                <FieldLabel label="Price Range (Optional)" htmlFor="prod-price-range" />
                <input
                  id="prod-price-range"
                  type="text"
                  maxLength={120}
                  value={form.price_range}
                  onChange={(e) => updateField('price_range', e.target.value)}
                  placeholder="e.g. USD 19.50–24.50 depending on order volume"
                  className={inputOk}
                />
                <p className="mt-1 text-[11px] text-slate-400">
                  Helpful for tiered wholesale pricing before a buyer requests a formal quote.
                </p>
              </div>

              <div className="sm:col-span-2">
                <FieldLabel label="Payment Terms (Optional)" htmlFor="prod-payment-terms" />
                <input
                  id="prod-payment-terms"
                  type="text"
                  maxLength={240}
                  value={form.payment_terms}
                  onChange={(e) => updateField('payment_terms', e.target.value)}
                  placeholder="e.g. 30% advance, 70% against Bill of Lading (T/T, L/C)"
                  className={inputOk}
                />
                <p className="mt-1 text-[11px] text-slate-400">
                  Accepted export payment methods or Incoterms (FOB, CIF, EXW).
                </p>
              </div>
            </div>
          </section>

          {/* 3. Production and Availability */}
          <section className="rounded-xl border border-slate-200/80 bg-white p-4 sm:p-5">
            <div className="mb-4 flex items-center gap-2 border-b border-slate-100 pb-3">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
                <Factory className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">3. Production &amp; Availability</h3>
                <p className="text-[11px] text-slate-500">
                  Supply capacity, origin, stock status, and typical dispatch lead time.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <FieldLabel label="Production Capacity" htmlFor="prod-capacity" />
                <input
                  id="prod-capacity"
                  type="text"
                  maxLength={150}
                  value={form.production_capacity}
                  onChange={(e) => updateField('production_capacity', e.target.value)}
                  placeholder="e.g. 5000"
                  className={errors.production_capacity ? inputErr : inputOk}
                />
                <FieldError message={errors.production_capacity} />
              </div>

              <div>
                <FieldLabel label="Capacity Unit" htmlFor="prod-cap-unit" />
                <select
                  id="prod-cap-unit"
                  value={form.capacity_unit}
                  onChange={(e) => updateField('capacity_unit', e.target.value)}
                  className={inputOk}
                >
                  {capacityUnitOptions.map((u) => (
                    <option key={u || 'none'} value={u}>
                      {u || 'Select unit (optional)'}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <FieldLabel label="Country of Origin" required htmlFor="prod-origin" />
                <input
                  id="prod-origin"
                  type="text"
                  maxLength={100}
                  value={form.country_of_origin}
                  onChange={(e) => updateField('country_of_origin', e.target.value)}
                  placeholder="e.g. India"
                  className={errors.country_of_origin ? inputErr : inputOk}
                />
                <FieldError message={errors.country_of_origin} />
              </div>

              <div>
                <FieldLabel label="Availability" required htmlFor="prod-availability" />
                <select
                  id="prod-availability"
                  value={form.availability}
                  onChange={(e) => updateField('availability', e.target.value as ProductAvailability)}
                  className={inputOk}
                >
                  {PRODUCT_AVAILABILITIES.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <FieldLabel label="Estimated Production Lead Time" htmlFor="prod-lead-time" />
                <input
                  id="prod-lead-time"
                  type="text"
                  maxLength={120}
                  value={form.lead_time}
                  onChange={(e) => updateField('lead_time', e.target.value)}
                  placeholder="e.g. 2–3 weeks after order confirmation"
                  className={inputOk}
                />
                <p className="mt-1 text-[11px] text-slate-400">
                  Typical time from deposit/PO to dispatch readiness.
                </p>
              </div>
            </div>
          </section>

          {/* 4. Product Media */}
          <section className="rounded-xl border border-slate-200/80 bg-white p-4 sm:p-5">
            <div className="mb-4 flex items-center gap-2 border-b border-slate-100 pb-3">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-50 text-violet-600">
                <ImagePlus className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">4. Product Media</h3>
                <p className="text-[11px] text-slate-500">
                  Up to 8 images (PNG, JPEG, WebP · max 5 MB each) and 1 PDF catalogue (max 15 MB). Files are verified on the server.
                </p>
              </div>
            </div>

            {!editing ? (
              <div className="flex items-start gap-2.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-xs text-slate-600">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" />
                <div>
                  <span className="font-semibold text-slate-800">
                    Save this product first to upload images and a PDF catalogue.
                  </span>{' '}
                  Clicking <strong>Create Product</strong> keeps this modal open so you can immediately attach photos, reorder the primary image, and upload your spec sheet.
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                {/* Product Images */}
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-semibold text-slate-700">
                        Product Images ({editing.images.length} / {MAX_IMAGES})
                      </span>
                      <p className="text-[11px] text-slate-400">
                        The first image is used as the primary marketplace thumbnail. Use arrows to reorder.
                      </p>
                    </div>
                    <div>
                      <input
                        ref={imgInputRef}
                        type="file"
                        multiple
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => handleUploadImages(e.target.files)}
                      />
                      <button
                        type="button"
                        disabled={imgProgress !== null || editing.images.length >= MAX_IMAGES}
                        onClick={() => imgInputRef.current?.click()}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        {imgProgress !== null ? `Uploading ${imgProgress}%` : 'Upload Images'}
                      </button>
                    </div>
                  </div>

                  {imgProgress !== null && (
                    <div className="mt-2.5 space-y-1">
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-indigo-600 transition-all duration-150"
                          style={{ width: `${imgProgress}%` }}
                        />
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Uploading &amp; verifying image files... {imgProgress}%
                      </p>
                    </div>
                  )}

                  {imgError && (
                    <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{imgError}</span>
                    </div>
                  )}

                  {editing.images.length === 0 ? (
                    <div className="mt-3 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 py-6 text-center">
                      <ImagePlus className="h-6 w-6 text-slate-300" />
                      <p className="mt-1.5 text-xs font-medium text-slate-600">
                        No product images uploaded yet
                      </p>
                      <p className="text-[11px] text-slate-400">
                        PNG, JPEG, or WebP up to 5 MB each.
                      </p>
                    </div>
                  ) : (
                    <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                      {editing.images.map((img, idx) => (
                        <div
                          key={img.id}
                          className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white"
                        >
                          <div className="relative aspect-square bg-slate-100">
                            <img
                              src={img.url}
                              alt={img.original_name}
                              className="h-full w-full object-cover"
                            />
                            {idx === 0 && (
                              <span className="absolute top-1.5 left-1.5 rounded bg-indigo-600 px-1.5 py-0.5 text-[10px] font-semibold text-white shadow-sm">
                                Primary
                              </span>
                            )}
                          </div>
                          <div className="flex items-center justify-between gap-1 border-t border-slate-100 px-2 py-1.5">
                            <div className="flex items-center gap-0.5">
                              <button
                                type="button"
                                disabled={idx === 0 || reordering}
                                onClick={() => handleMoveImage(idx, -1)}
                                title="Move left"
                                aria-label="Move image left"
                                className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-30"
                              >
                                <ArrowLeft className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === editing.images.length - 1 || reordering}
                                onClick={() => handleMoveImage(idx, 1)}
                                title="Move right"
                                aria-label="Move image right"
                                className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-30"
                              >
                                <ArrowRight className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            <span
                              className="truncate text-[10px] text-slate-400"
                              title={img.original_name}
                            >
                              {img.size ? formatBytes(img.size) : ''}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleDeleteImage(img.id)}
                              title="Remove image"
                              aria-label="Remove image"
                              className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Product Catalogue PDF */}
                <div className="border-t border-slate-100 pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-semibold text-slate-700">
                        Product Catalogue / Spec Sheet (PDF)
                      </span>
                      <p className="text-[11px] text-slate-400">
                        Optional. Buyers can view or download this PDF directly from your product listing (max 15 MB).
                      </p>
                    </div>
                    <div>
                      <input
                        ref={pdfInputRef}
                        type="file"
                        accept="application/pdf,.pdf"
                        className="hidden"
                        onChange={(e) => handleUploadPdf(e.target.files?.[0])}
                      />
                      <button
                        type="button"
                        disabled={pdfProgress !== null}
                        onClick={() => pdfInputRef.current?.click()}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        {pdfProgress !== null
                          ? `Uploading ${pdfProgress}%`
                          : editing.catalogue_url
                            ? 'Replace PDF'
                            : 'Upload PDF'}
                      </button>
                    </div>
                  </div>

                  {pdfProgress !== null && (
                    <div className="mt-2.5 space-y-1">
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-indigo-600 transition-all duration-150"
                          style={{ width: `${pdfProgress}%` }}
                        />
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Uploading &amp; verifying PDF header... {pdfProgress}%
                      </p>
                    </div>
                  )}

                  {pdfError && (
                    <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{pdfError}</span>
                    </div>
                  )}

                  {editing.catalogue_url ? (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
                          <FileText className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-slate-900">
                            {editing.catalogue_original_name || 'catalogue.pdf'}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            PDF · {formatBytes(editing.catalogue_size)}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <a
                          href={editing.catalogue_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Preview
                        </a>
                        <a
                          href={editing.catalogue_url}
                          download={editing.catalogue_original_name || 'catalogue.pdf'}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download
                        </a>
                        <button
                          type="button"
                          onClick={handleDeletePdf}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Remove
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-slate-400">No catalogue PDF attached.</p>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* 5. Marketplace Publishing */}
          <section className="rounded-xl border border-slate-200/80 bg-white p-4 sm:p-5">
            <div className="mb-4 flex items-center gap-2 border-b border-slate-100 pb-3">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                <Globe2 className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">5. Marketplace Publishing</h3>
                <p className="text-[11px] text-slate-500">
                  Only <strong>Published</strong> products appear in the Buyer Marketplace. Draft and Archived listings stay private.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {(
                [
                  {
                    value: 'draft',
                    label: 'Draft',
                    desc: 'Private working copy. Hidden from buyers while you finish details or media.',
                    icon: FileEdit,
                    active: 'border-amber-400 bg-amber-50/70 ring-2 ring-amber-400/20',
                    badge: 'text-amber-700',
                  },
                  {
                    value: 'published',
                    label: 'Published',
                    desc: 'Live in Buyer Marketplace. Buyers can view, favourite, and submit RFQs.',
                    icon: Globe2,
                    active: 'border-emerald-500 bg-emerald-50/70 ring-2 ring-emerald-500/20',
                    badge: 'text-emerald-700',
                  },
                  {
                    value: 'archived',
                    label: 'Archived',
                    desc: 'Hidden from new buyers while preserving your product and RFQ records.',
                    icon: Archive,
                    active: 'border-slate-400 bg-slate-100/80 ring-2 ring-slate-400/20',
                    badge: 'text-slate-700',
                  },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                const selected = form.status === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => updateField('status', opt.value)}
                    className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition ${
                      selected
                        ? opt.active
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/50'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between">
                      <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${selected ? opt.badge : 'text-slate-800'}`}>
                        <Icon className="h-3.5 w-3.5" />
                        {opt.label}
                      </span>
                      <span
                        className={`h-4 w-4 rounded-full border-2 ${
                          selected ? 'border-indigo-600 bg-indigo-600 shadow-[inset_0_0_0_3px_white]' : 'border-slate-300'
                        }`}
                      />
                    </div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">{opt.desc}</p>
                  </button>
                );
              })}
            </div>
          </section>
        </form>
      </Modal>

      <ConfirmDialog
        open={confirmDiscardOpen}
        onClose={() => setConfirmDiscardOpen(false)}
        onConfirm={() => {
          setConfirmDiscardOpen(false);
          onClose();
        }}
        title="Discard unsaved changes?"
        message="You have unsaved edits in this product form. Closing now will discard them. Previously saved images and PDFs are unaffected."
        confirmLabel="Discard Changes"
        danger
      />
    </>
  );
}
