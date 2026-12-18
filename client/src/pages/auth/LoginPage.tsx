import { useState } from 'react';
import { AlertCircle, ArrowLeft, Building2, Globe, Loader2, ShoppingBag } from 'lucide-react';
import type { AuthResponse, UserRole } from '../../types';
import { api, ApiError } from '../../lib/api';

export function LoginPage({
  role,
  onAuthenticated,
  onNavigatePath,
}: {
  role: UserRole;
  onAuthenticated: (data: AuthResponse) => void;
  onNavigatePath: (path: string) => void;
}) {
  const isExporter = role === 'EXPORTER';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [suggestedPath, setSuggestedPath] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuggestedPath(null);
    if (!email.trim() || !password) {
      setError('Please enter both your email and password.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post<AuthResponse>('/api/auth/login', {
        email: email.trim(),
        password,
        expectedRole: role,
      });
      onAuthenticated(res);
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setError(err.message);
        const data = err.data as { loginPath?: string } | undefined;
        if (err.code === 'WRONG_ROLE_PORTAL' && data?.loginPath) {
          setSuggestedPath(data.loginPath);
        }
      } else {
        setError((err as Error).message || 'Sign in failed.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-md">
        <button
          type="button"
          onClick={() => onNavigatePath('/')}
          className="mb-6 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to ExportSphere portals
        </button>

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="bg-[#0B1221] px-6 py-6 text-white">
            <div className="flex items-center gap-2.5">
              <div
                className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                  isExporter ? 'bg-indigo-600' : 'bg-blue-600'
                }`}
              >
                <Globe className="h-5 w-5 text-white" />
              </div>
              <div>
                <div className="text-sm font-bold">ExportSphere</div>
                <div
                  className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                    isExporter ? 'text-indigo-300' : 'text-sky-300'
                  }`}
                >
                  {isExporter ? (
                    <Building2 className="h-3 w-3" />
                  ) : (
                    <ShoppingBag className="h-3 w-3" />
                  )}
                  {isExporter ? 'Exporter Sign In' : 'International Buyer Sign In'}
                </div>
              </div>
            </div>
            <h1 className="mt-4 text-xl font-semibold">
              {isExporter ? 'Welcome back, Exporter' : 'Welcome back, Buyer'}
            </h1>
            <p className="mt-1 text-xs text-slate-300">
              {isExporter
                ? 'Sign in to access your buyer discovery, leads, and outreach workspace.'
                : 'Sign in to access your sourcing profile and buyer dashboard.'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 p-6">
            {error && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <div className="flex-1">
                  <p>{error}</p>
                  {suggestedPath && (
                    <button
                      type="button"
                      onClick={() => onNavigatePath(suggestedPath)}
                      className="mt-1.5 font-semibold text-indigo-700 underline hover:text-indigo-900"
                    >
                      Go to {suggestedPath.includes('buyer') ? 'Buyer' : 'Exporter'} Sign In →
                    </button>
                  )}
                </div>
              </div>
            )}

            <div>
              <label htmlFor="login-email" className="text-xs font-medium text-slate-700">
                Work Email
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={isExporter ? 'you@exportcompany.com' : 'buyer@company.com'}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="login-password" className="text-xs font-medium text-slate-700">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() =>
                    onNavigatePath(isExporter ? '/forgot-password?role=exporter' : '/forgot-password?role=buyer')
                  }
                  className="text-[11px] font-medium text-indigo-600 hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className={`inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition disabled:opacity-60 ${
                isExporter ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {submitting ? 'Signing in...' : isExporter ? 'Sign In as Exporter' : 'Sign In as Buyer'}
            </button>

            <div className="space-y-2 border-t border-slate-100 pt-4 text-center text-xs text-slate-600">
              <div>
                New to ExportSphere?{' '}
                <button
                  type="button"
                  onClick={() => onNavigatePath(isExporter ? '/register/exporter' : '/register/buyer')}
                  className="font-semibold text-indigo-600 hover:underline"
                >
                  Create {isExporter ? 'Exporter' : 'Buyer'} account
                </button>
              </div>
              <div>
                Looking for the {isExporter ? 'Buyer' : 'Exporter'} portal?{' '}
                <button
                  type="button"
                  onClick={() => onNavigatePath(isExporter ? '/login/buyer' : '/login/exporter')}
                  className="font-medium text-slate-700 underline hover:text-slate-900"
                >
                  Switch to {isExporter ? 'Buyer' : 'Exporter'} Sign In
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
