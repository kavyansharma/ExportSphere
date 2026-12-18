import { useState } from 'react';
import { AlertCircle, ArrowLeft, Building2, Globe, Loader2, ShoppingBag } from 'lucide-react';
import {
  BUYER_TYPES,
  PRODUCT_CATEGORIES,
  type AuthResponse,
  type BuyerType,
  type UserRole,
} from '../../types';
import { api } from '../../lib/api';

export function RegisterPage({
  role,
  onAuthenticated,
  onNavigatePath,
}: {
  role: UserRole;
  onAuthenticated: (data: AuthResponse) => void;
  onNavigatePath: (path: string) => void;
}) {
  const isExporter = role === 'EXPORTER';
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [country, setCountry] = useState(isExporter ? 'India' : 'United States');
  const [state, setState] = useState('');
  const [city, setCity] = useState('');
  const [phone, setPhone] = useState('');
  const [iecCode, setIecCode] = useState('');
  const [buyerType, setBuyerType] = useState<BuyerType>('Retailer');
  const [selectedCategories, setSelectedCategories] = useState<string[]>([
    'Singing Bowls',
    'Handmade Home Decor',
  ]);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const toggleCategory = (cat: string) => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (fullName.trim().length < 2) {
      setError('Full name must be at least 2 characters.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (companyName.trim().length < 2) {
      setError('Company name is required.');
      return;
    }
    if (country.trim().length < 2) {
      setError('Country is required.');
      return;
    }

    setSubmitting(true);
    try {
      const catStr = selectedCategories.join(', ');
      const payload = isExporter
        ? {
            role: 'EXPORTER' as const,
            full_name: fullName.trim(),
            email: email.trim(),
            password,
            company_name: companyName.trim(),
            country: country.trim(),
            state: state.trim(),
            city: city.trim(),
            phone: phone.trim(),
            iec_code: iecCode.trim(),
            product_categories: catStr,
          }
        : {
            role: 'BUYER' as const,
            full_name: fullName.trim(),
            email: email.trim(),
            password,
            company_name: companyName.trim(),
            buyer_type: buyerType,
            country: country.trim(),
            state: state.trim(),
            city: city.trim(),
            phone: phone.trim(),
            interested_categories: catStr,
          };

      const res = await api.post<AuthResponse>('/api/auth/register', payload);
      onAuthenticated(res);
    } catch (err: unknown) {
      setError((err as Error).message || 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const inputCls =
    'mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none';

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-2xl">
        <button
          type="button"
          onClick={() => onNavigatePath('/')}
          className="mb-5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800"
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
                  {isExporter ? 'Exporter Registration' : 'International Buyer Registration'}
                </div>
              </div>
            </div>
            <h1 className="mt-4 text-xl font-semibold">
              {isExporter ? 'Create your Exporter account' : 'Create your Buyer account'}
            </h1>
            <p className="mt-1 text-xs text-slate-300">
              {isExporter
                ? 'Set up your Indian export company profile to discover and reach global buyers.'
                : 'Set up your B2B sourcing profile to connect with Indian manufacturers and exporters.'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 p-6">
            {error && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{error}</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="text-xs font-medium text-slate-700">Full Name *</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={isExporter ? 'e.g. Aarav Sharma' : 'e.g. Jordan Taylor'}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">Work Email *</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={isExporter ? 'you@exportcompany.com' : 'buyer@company.com'}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">
                  Password * <span className="font-normal text-slate-400">(min 8 chars)</span>
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create a strong password"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">Confirm Password *</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className={inputCls}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2">
              <div>
                <label className="text-xs font-medium text-slate-700">Company Name *</label>
                <input
                  type="text"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder={
                    isExporter ? 'e.g. Rajasthan Craft Exports' : 'e.g. Lone Star Home LLC'
                  }
                  className={inputCls}
                />
              </div>
              {isExporter ? (
                <div>
                  <label className="text-xs font-medium text-slate-700">
                    IEC Code <span className="font-normal text-slate-400">(optional)</span>
                  </label>
                  <input
                    type="text"
                    value={iecCode}
                    onChange={(e) => setIecCode(e.target.value)}
                    placeholder="Import Export Code"
                    className={inputCls}
                  />
                </div>
              ) : (
                <div>
                  <label className="text-xs font-medium text-slate-700">Buyer Type *</label>
                  <select
                    value={buyerType}
                    onChange={(e) => setBuyerType(e.target.value as BuyerType)}
                    className={inputCls}
                  >
                    {BUYER_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="text-xs font-medium text-slate-700">Country *</label>
                <input
                  type="text"
                  required
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">State / Province</label>
                <input
                  type="text"
                  value={state}
                  onChange={(e) => setState(e.target.value)}
                  placeholder={isExporter ? 'Rajasthan' : 'Texas'}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">City</label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder={isExporter ? 'Jaipur' : 'Houston'}
                  className={inputCls}
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-slate-700">Phone (optional)</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={isExporter ? '+91-141-...' : '+1-713-...'}
                className={inputCls}
              />
            </div>

            <div>
              <label className="text-xs font-medium text-slate-700">
                {isExporter ? 'Export Product Categories' : 'Product Categories of Interest'}
              </label>
              <div className="mt-2 flex flex-wrap gap-2">
                {PRODUCT_CATEGORIES.map((cat) => {
                  const active = selectedCategories.includes(cat);
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => toggleCategory(cat)}
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                        active
                          ? isExporter
                            ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                            : 'border-blue-600 bg-blue-50 text-blue-700'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className={`inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition disabled:opacity-60 ${
                isExporter ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {submitting
                ? 'Creating account...'
                : isExporter
                  ? 'Register Exporter Account'
                  : 'Register Buyer Account'}
            </button>

            <div className="space-y-1.5 border-t border-slate-100 pt-4 text-center text-xs text-slate-600">
              <div>
                Already have an {isExporter ? 'Exporter' : 'Buyer'} account?{' '}
                <button
                  type="button"
                  onClick={() => onNavigatePath(isExporter ? '/login/exporter' : '/login/buyer')}
                  className="font-semibold text-indigo-600 hover:underline"
                >
                  Sign In
                </button>
              </div>
              <div>
                Want to register as a {isExporter ? 'Buyer' : 'Exporter'} instead?{' '}
                <button
                  type="button"
                  onClick={() =>
                    onNavigatePath(isExporter ? '/register/buyer' : '/register/exporter')
                  }
                  className="font-medium text-slate-700 underline hover:text-slate-900"
                >
                  Switch to {isExporter ? 'Buyer' : 'Exporter'} Registration
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
