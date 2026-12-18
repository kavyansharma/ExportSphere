import { useState } from 'react';
import { AlertCircle, ArrowLeft, CheckCircle2, Globe, Loader2, Mail } from 'lucide-react';
import { api } from '../../lib/api';

export function ForgotPasswordPage({
  onNavigatePath,
}: {
  onNavigatePath: (path: string) => void;
}) {
  const params = new URLSearchParams(window.location.search);
  const roleHint = params.get('role') === 'buyer' ? 'buyer' : 'exporter';
  const backPath = roleHint === 'buyer' ? '/login/buyer' : '/login/exporter';

  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ emailSent: boolean; message: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setResult(null);
    if (!email.trim()) {
      setError('Please enter your registered email address.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post<{ ok: boolean; emailSent: boolean; message: string }>(
        '/api/auth/forgot-password',
        { email: email.trim() }
      );
      setResult({ emailSent: res.emailSent, message: res.message });
    } catch (err: unknown) {
      setError((err as Error).message || 'Could not process password reset request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-md">
        <button
          type="button"
          onClick={() => onNavigatePath(backPath)}
          className="mb-6 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to {roleHint === 'buyer' ? 'Buyer' : 'Exporter'} Sign In
        </button>

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="bg-[#0B1221] px-6 py-6 text-white">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600">
                <Globe className="h-5 w-5 text-white" />
              </div>
              <div>
                <div className="text-sm font-bold">ExportSphere</div>
                <div className="text-[11px] font-medium text-indigo-300">Password Recovery</div>
              </div>
            </div>
            <h1 className="mt-4 text-xl font-semibold">Reset your password</h1>
            <p className="mt-1 text-xs text-slate-300">
              Enter the email address linked to your Exporter or Buyer account to request a
              single-use 30-minute reset link.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 p-6">
            {error && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{error}</span>
              </div>
            )}

            {result && (
              <div
                className={`flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
                  result.emailSent
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : 'border-amber-200 bg-amber-50 text-amber-900'
                }`}
              >
                {result.emailSent ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                )}
                <span>{result.message}</span>
              </div>
            )}

            <div>
              <label htmlFor="forgot-email" className="text-xs font-medium text-slate-700">
                Registered Email Address
              </label>
              <input
                id="forgot-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
              {submitting ? 'Sending...' : 'Request Reset Link'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
