import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Globe, Loader2 } from 'lucide-react';
import { api } from '../../lib/api';

export function VerifyEmailPage({
  onVerified,
  onNavigatePath,
}: {
  onVerified?: () => void;
  onNavigatePath: (path: string) => void;
}) {
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('Verifying your email address...');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = (params.get('token') || '').trim();
    if (!token) {
      setStatus('error');
      setMessage('No verification token was provided in this link.');
      return;
    }

    let active = true;
    api
      .post<{ verified: boolean; message: string }>('/api/auth/verify-email', { token })
      .then((res) => {
        if (!active) return;
        setStatus('success');
        setMessage(res.message || 'Your email address has been verified.');
        onVerified?.();
      })
      .catch((err: unknown) => {
        if (!active) return;
        setStatus('error');
        setMessage((err as Error).message || 'Verification failed. The link may be invalid or expired.');
      });
    return () => {
      active = false;
    };
  }, [onVerified]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="bg-[#0B1221] px-6 py-6 text-white">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600">
              <Globe className="h-5 w-5 text-white" />
            </div>
            <div>
              <div className="text-sm font-bold">ExportSphere</div>
              <div className="text-[11px] font-medium text-indigo-300">Email Verification</div>
            </div>
          </div>
        </div>

        <div className="space-y-4 p-6 text-center">
          {status === 'loading' && (
            <div className="flex flex-col items-center gap-3 py-4 text-sm text-slate-600">
              <Loader2 className="h-7 w-7 animate-spin text-indigo-600" />
              <p>{message}</p>
            </div>
          )}

          {status === 'success' && (
            <div className="flex flex-col items-center gap-3 py-2">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <h1 className="text-lg font-semibold text-slate-900">Email Verified</h1>
              <p className="text-xs text-slate-600">{message}</p>
            </div>
          )}

          {status === 'error' && (
            <div className="flex flex-col items-center gap-3 py-2">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 text-rose-600">
                <AlertCircle className="h-6 w-6" />
              </div>
              <h1 className="text-lg font-semibold text-slate-900">Verification Failed</h1>
              <p className="text-xs text-slate-600">{message}</p>
            </div>
          )}

          {status !== 'loading' && (
            <button
              type="button"
              onClick={() => onNavigatePath('/')}
              className="w-full rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              Continue to ExportSphere
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
