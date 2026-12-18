import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Calendar,
  ExternalLink,
  Mail,
  MapPin,
  Pencil,
  Phone,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type { Lead, LeadDetail } from '../../types';
import { api } from '../../lib/api';
import { formatDateTime, formatLocation, safeHttpUrl } from '../../lib/utils';
import {
  Badge,
  EmailStatusBadge,
  ProvenanceBadge,
  RecordTypeBadge,
  classificationVariant,
  outreachVariant,
} from '../ui/Badge';
import { ErrorState, LoadingState } from '../ui/States';

export function LeadDetailDrawer({
  leadId,
  onClose,
  onEdit,
  onComposeEmail,
  onVerifyEmail,
}: {
  leadId: number | null;
  onClose: () => void;
  onEdit: (lead: Lead) => void;
  onComposeEmail: (lead: Lead) => void;
  onVerifyEmail: (leadId: number) => Promise<void>;
}) {
  const [detail, setDetail] = useState<LeadDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [livePlace, setLivePlace] = useState<{
    companyName: string;
    address: string;
    website: string;
    phone: string;
    googleMapsUri: string;
    industry: string;
    businessStatus: string;
    fetchedAt: string;
    attribution: string;
  } | null>(null);
  const [loadingPlace, setLoadingPlace] = useState(false);
  const [placeErr, setPlaceErr] = useState('');

  const load = async (id: number) => {
    setLoading(true);
    setError('');
    try {
      const data = await api.get<LeadDetail>(`/api/leads/${id}`);
      setDetail(data);
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to load lead details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLivePlace(null);
    setPlaceErr('');
    if (leadId !== null) {
      load(leadId);
    } else {
      setDetail(null);
    }
  }, [leadId]);

  useEffect(() => {
    if (leadId === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [leadId, onClose]);

  if (leadId === null) return null;

  const todayStr = new Date().toISOString().slice(0, 10);
  const followUpDate = detail?.follow_up_date ? detail.follow_up_date.slice(0, 10) : '';
  const followUpState = !followUpDate
    ? null
    : followUpDate < todayStr
      ? 'overdue'
      : followUpDate === todayStr
        ? 'today'
        : 'upcoming';

  const ACTIVITY_LABELS: Record<string, { label: string; dot: string }> = {
    created: { label: 'Created', dot: 'bg-emerald-500' },
    updated: { label: 'Updated', dot: 'bg-slate-400' },
    stage_changed: { label: 'Stage Updated', dot: 'bg-indigo-500' },
    follow_up: { label: 'Follow-up', dot: 'bg-amber-500' },
    classified: { label: 'Classified', dot: 'bg-violet-500' },
    verified: { label: 'Email Check', dot: 'bg-sky-500' },
    email_drafted: { label: 'Draft Saved', dot: 'bg-slate-500' },
    email_sent: { label: 'Email Sent', dot: 'bg-blue-600' },
  };

  const handleVerify = async () => {
    if (!detail) return;
    setVerifying(true);
    try {
      await onVerifyEmail(detail.id);
      await load(detail.id);
    } finally {
      setVerifying(false);
    }
  };

  const handleLoadLivePlace = async () => {
    if (!detail) return;
    setLoadingPlace(true);
    setPlaceErr('');
    try {
      const res = await api.get<NonNullable<typeof livePlace>>(
        `/api/leads/${detail.id}/place-details`
      );
      setLivePlace(res);
    } catch (err: unknown) {
      setPlaceErr((err as Error).message || 'Could not load live Google Maps details.');
    } finally {
      setLoadingPlace(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="truncate text-lg font-semibold text-slate-900">
                {detail?.buyer_name || detail?.company_name || 'Buyer Profile'}
              </h2>
              {detail && <RecordTypeBadge isSample={detail.is_sample} />}
              {detail?.provenance && detail.provenance !== 'manual' && detail.provenance !== 'sample_demo' && (
                <ProvenanceBadge provenance={detail.provenance} />
              )}
            </div>
            {detail && (
              <p className="mt-0.5 truncate text-sm text-slate-500">
                {detail.designation ? `${detail.designation} · ` : ''}
                {detail.company_name}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close drawer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {loading ? (
            <LoadingState message="Loading buyer profile..." />
          ) : error ? (
            <ErrorState message={error} onRetry={() => load(leadId)} />
          ) : detail ? (
            <div className="space-y-6">
              {/* Quick Actions */}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onEdit(detail)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit Lead
                </button>
                <button
                  type="button"
                  onClick={handleVerify}
                  disabled={verifying || !detail.email}
                  title={!detail.email ? 'No email address on file to verify' : undefined}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                  {verifying ? 'Checking...' : 'Verify Email'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onComposeEmail(detail);
                  }}
                  disabled={!detail.email}
                  title={!detail.email ? 'Add an email address before drafting outreach' : undefined}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Mail className="h-3.5 w-3.5" />
                  Draft Outreach
                </button>
              </div>

              {/* Status Pills */}
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:grid-cols-4">
                <div>
                  <div className="text-[11px] font-medium text-slate-500">Email Status</div>
                  <div className="mt-1">
                    <EmailStatusBadge
                      status={detail.email_verification_status}
                      isSample={detail.is_sample}
                    />
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-medium text-slate-500">Classification</div>
                  <div className="mt-1">
                    <Badge variant={classificationVariant(detail.ai_classification)}>
                      {detail.ai_classification}
                    </Badge>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-medium text-slate-500">Lead Stage</div>
                  <div className="mt-1">
                    <Badge variant={outreachVariant(detail.outreach_status)} dot>
                      {detail.outreach_status}
                    </Badge>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-medium text-slate-500">Follow-up</div>
                  <div className="mt-1">
                    {followUpState === 'overdue' ? (
                      <Badge variant="red" title="Overdue follow-up">
                        <AlertCircle className="h-3 w-3" /> {followUpDate}
                      </Badge>
                    ) : followUpState === 'today' ? (
                      <Badge variant="amber" title="Due today">
                        Today
                      </Badge>
                    ) : followUpState === 'upcoming' ? (
                      <Badge variant="sky" title="Upcoming follow-up">
                        <Calendar className="h-3 w-3" /> {followUpDate}
                      </Badge>
                    ) : detail.outreach_status === 'Follow-up Pending' ? (
                      <Badge variant="amber">Pending</Badge>
                    ) : (
                      <span className="text-xs text-slate-400">Not scheduled</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Google Places On-Demand Live Details (ephemeral — not stored permanently) */}
              {detail.external_source === 'google_places' && detail.external_id && (
                <div className="space-y-2.5 rounded-xl border border-blue-200/80 bg-blue-50/40 p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                      <MapPin className="h-3.5 w-3.5 text-blue-600" />
                      Google Maps Reference
                    </div>
                    <button
                      type="button"
                      disabled={loadingPlace}
                      onClick={handleLoadLivePlace}
                      className="rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                    >
                      {loadingPlace ? 'Loading...' : livePlace ? 'Refresh Live Details' : 'Load Live Details (Google Maps)'}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-600">
                    Only <code className="font-mono">place_id</code> (
                    <code className="break-all font-mono">{detail.external_id}</code>) is stored
                    permanently per Google Maps Platform terms. Load live details on demand to view
                    current name, address, phone, or website (not saved to the database).
                  </p>
                  {placeErr && <p className="text-[11px] text-amber-800">{placeErr}</p>}
                  {livePlace && (
                    <div className="space-y-1 rounded-lg border border-slate-200 bg-white p-3 text-slate-700">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">{livePlace.companyName}</span>
                        <span className="text-[10px] font-semibold text-blue-700">Google Maps</span>
                      </div>
                      {livePlace.industry && <div className="text-[11px] text-slate-500">{livePlace.industry}</div>}
                      {livePlace.address && <div>{livePlace.address}</div>}
                      {livePlace.phone && <div>{livePlace.phone}</div>}
                      {safeHttpUrl(livePlace.website) && (
                        <a
                          href={safeHttpUrl(livePlace.website)!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block truncate text-indigo-600 hover:underline"
                        >
                          {livePlace.website}
                        </a>
                      )}
                      {safeHttpUrl(livePlace.googleMapsUri) && (
                        <a
                          href={safeHttpUrl(livePlace.googleMapsUri)!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-block text-[11px] text-blue-700 hover:underline"
                        >
                          Open in Google Maps →
                        </a>
                      )}
                      <div className="pt-1 text-[10px] text-slate-400">
                        {livePlace.attribution} Fetched {formatDateTime(livePlace.fetchedAt)}.
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Contact Info */}
              <div className="space-y-3 rounded-xl border border-slate-200 p-4 text-sm">
                <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                  Contact &amp; Company
                </h3>
                <div className="flex items-center gap-2.5 text-slate-700">
                  <Building2 className="h-4 w-4 text-slate-400" />
                  <span>{detail.company_name}</span>
                </div>
                <div className="flex items-center gap-2.5 text-slate-700">
                  <Mail className="h-4 w-4 text-slate-400" />
                  {detail.email ? (
                    <span className="break-all">{detail.email}</span>
                  ) : (
                    <span className="italic text-slate-400">No email on file</span>
                  )}
                </div>
                {detail.phone && (
                  <div className="flex items-center gap-2.5 text-slate-700">
                    <Phone className="h-4 w-4 text-slate-400" />
                    <span>{detail.phone}</span>
                  </div>
                )}
                <div className="flex items-center gap-2.5 text-slate-700">
                  <MapPin className="h-4 w-4 text-slate-400" />
                  <span>{formatLocation(detail.city, detail.state, detail.country)}</span>
                </div>
                {safeHttpUrl(detail.website) && (
                  <div className="flex items-center gap-2.5 text-slate-700">
                    <ExternalLink className="h-4 w-4 text-slate-400" />
                    <a
                      href={safeHttpUrl(detail.website)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="truncate text-indigo-600 hover:underline"
                    >
                      {detail.website}
                    </a>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 text-xs">
                  <div>
                    <span className="text-slate-500">Product Interest:</span>
                    <div className="mt-0.5 font-medium text-slate-900">
                      {detail.product_interest}
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-500">Lead Source:</span>
                    <div className="mt-0.5 font-medium text-slate-900">{detail.lead_source}</div>
                  </div>
                  {detail.hs_code && (
                    <div>
                      <span className="text-slate-500">HS Code:</span>
                      <div className="mt-0.5 font-mono font-medium text-slate-900">{detail.hs_code}</div>
                    </div>
                  )}
                  {detail.industry && (
                    <div>
                      <span className="text-slate-500">Industry:</span>
                      <div className="mt-0.5 font-medium text-slate-900">{detail.industry}</div>
                    </div>
                  )}
                  {detail.follow_up_date && (
                    <div>
                      <span className="text-slate-500">Follow-up Date:</span>
                      <div
                        className={`mt-0.5 font-medium ${
                          followUpState === 'overdue'
                            ? 'text-rose-700'
                            : followUpState === 'today'
                              ? 'text-amber-700'
                              : 'text-sky-700'
                        }`}
                      >
                        {followUpDate}
                        {followUpState === 'overdue'
                          ? ' (Overdue)'
                          : followUpState === 'today'
                            ? ' (Due today)'
                            : ' (Upcoming)'}
                      </div>
                    </div>
                  )}
                  <div>
                    <span className="text-slate-500">Buyer Type:</span>
                    <div className="mt-0.5 font-medium text-slate-900">
                      {detail.buyer_type || <span className="font-normal text-slate-400">—</span>}
                    </div>
                  </div>
                  <div className="col-span-2">
                    <span className="text-slate-500">Original Source URL:</span>
                    {detail.source_url && safeHttpUrl(detail.source_url) ? (
                      <a
                        href={safeHttpUrl(detail.source_url)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-0.5 inline-flex max-w-full items-center gap-1 truncate font-medium text-indigo-600 hover:underline"
                      >
                        <span className="truncate">{detail.source_url}</span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    ) : (
                      <div className="mt-0.5 text-slate-400">Not recorded</div>
                    )}
                  </div>
                </div>
              </div>

              {/* Verification & AI Insights */}
              {(detail.email_verification_reason ||
                detail.ai_reasoning ||
                (detail.relevance_score !== undefined && detail.relevance_score !== null)) && (
                <div className="space-y-3 rounded-xl border border-slate-200 p-4 text-xs">
                  <h3 className="font-semibold tracking-wide text-slate-500 uppercase">
                    Verification &amp; Classification Notes
                  </h3>
                  {detail.email_verification_reason && (
                    <div className="rounded-lg bg-slate-50 p-3 text-slate-700">
                      <div className="font-semibold text-slate-800">Email Check</div>
                      <p className="mt-0.5 leading-relaxed">{detail.email_verification_reason}</p>
                    </div>
                  )}
                  {detail.ai_reasoning && (
                    <div className="rounded-lg bg-indigo-50/60 p-3 text-slate-700">
                      <div className="flex items-center gap-1.5 font-semibold text-indigo-900">
                        <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                        Classification ({detail.ai_provider || 'manual'}
                        {detail.ai_confidence !== null
                          ? ` · ${Math.round(detail.ai_confidence * 100)}%`
                          : detail.ai_provider === 'local-rule-preview'
                            ? ' · no AI confidence'
                            : ''}
                        )
                      </div>
                      <p className="mt-0.5 leading-relaxed">{detail.ai_reasoning}</p>
                      {detail.ai_next_action && (
                        <p className="mt-1.5 font-medium text-indigo-900">
                          Suggested next action: <span className="font-normal text-slate-700">{detail.ai_next_action}</span>
                        </p>
                      )}
                    </div>
                  )}
                  {detail.relevance_score !== undefined && detail.relevance_score !== null && (
                    <div className="rounded-lg bg-emerald-50/60 p-3 text-slate-700">
                      <div className="font-semibold text-emerald-900">
                        Discovery Match Score: {detail.relevance_score}/100
                      </div>
                      {detail.relevance_explanation && (
                        <p className="mt-0.5 leading-relaxed">{detail.relevance_explanation}</p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Research Notes */}
              <div className="rounded-xl border border-slate-200 p-4">
                <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                  Research Notes &amp; Remarks
                </h3>
                {detail.notes ? (
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                    {detail.notes}
                  </p>
                ) : (
                  <p className="mt-2 text-xs text-slate-400">
                    No research notes recorded yet. Click Edit Lead to add remarks.
                  </p>
                )}
              </div>

              {/* Campaigns */}
              {detail.campaigns.length > 0 && (
                <div className="rounded-xl border border-slate-200 p-4">
                  <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                    Campaigns ({detail.campaigns.length})
                  </h3>
                  <div className="mt-2.5 space-y-2">
                    {detail.campaigns.map((c) => (
                      <div
                        key={c.id}
                        className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs"
                      >
                        <span className="font-medium text-slate-800">{c.name}</span>
                        <Badge variant={outreachVariant(c.recipient_status)}>
                          {c.recipient_status}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Activity History */}
              <div className="rounded-xl border border-slate-200 p-4">
                <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                  Activity History ({detail.activities?.length || 0})
                </h3>
                {!detail.activities || detail.activities.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">
                    No recorded activity yet. Updates, classifications, checks, and emails appear here.
                  </p>
                ) : (
                  <ol className="mt-3 space-y-3 border-l-2 border-slate-200 pl-3.5 text-xs">
                    {detail.activities.map((act) => {
                      const meta = ACTIVITY_LABELS[act.type] || {
                        label: act.type.replace(/_/g, ' '),
                        dot: 'bg-indigo-500',
                      };
                      return (
                        <li key={act.id} className="relative">
                          <span
                            className={`absolute top-1.5 -left-[19px] h-2 w-2 rounded-full ring-2 ring-white ${meta.dot}`}
                          />
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-slate-700">{meta.label}</span>
                            <span className="text-[10px] text-slate-400">
                              · {formatDateTime(act.created_at)}
                            </span>
                          </div>
                          <p className="mt-0.5 leading-relaxed text-slate-600">{act.summary}</p>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>

              {/* Email History */}
              <div className="rounded-xl border border-slate-200 p-4">
                <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                  Email History ({detail.emails.length})
                </h3>
                {detail.emails.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">
                    No emails logged for this buyer yet.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2.5">
                    {detail.emails.map((em) => (
                      <div
                        key={em.id}
                        className="rounded-lg border border-slate-100 bg-slate-50/80 p-3 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-semibold text-slate-900">{em.subject}</span>
                          <Badge variant={outreachVariant(em.status)}>{em.status}</Badge>
                        </div>
                        <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-slate-600">
                          {em.body}
                        </p>
                        <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
                          <span>{formatDateTime(em.sent_at || em.created_at)}</span>
                          {em.attachment_name && <span>PDF: {em.attachment_name}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
