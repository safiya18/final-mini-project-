import { useState, type FormEvent } from 'react';
import { ArrowRight, Store } from 'lucide-react';
import { apiFetch, setSessionToken } from '../lib/api.ts';
import { signInWithGoogle } from '../lib/firebase.ts';
import { LANGUAGE_LABELS } from '../lib/i18n.ts';
import type { AuthUser, LanguageCode, ShopProfile } from '../lib/types.ts';

interface AuthScreenProps {
  existingUser?: AuthUser | null; // Set when signed in via Google but shop profile not created yet
  onAuthenticated: (user: AuthUser, shop: ShopProfile) => void;
  onSignOut: () => void;
}

const SHOP_CATEGORIES = [
  'Kirana & Grocery',
  'General Store',
  'Provision Store',
  'Stationery & Gifts',
  'Dairy & Bakery',
  'Other Small Retail',
];

export default function AuthScreen({ existingUser, onAuthenticated, onSignOut }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [shopName, setShopName] = useState('');
  const [category, setCategory] = useState('Kirana & Grocery');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState<LanguageCode>('en');
  const [loadSampleData, setLoadSampleData] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const data = await apiFetch<{ token: string; user: AuthUser; shop: ShopProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setSessionToken(data.token);
      if (data.shop) {
        onAuthenticated(data.user, data.shop);
      } else {
        setError('Please complete your shop profile to continue.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const data = await apiFetch<{ token: string; user: AuthUser; shop: ShopProfile }>(
        '/api/auth/register',
        {
          method: 'POST',
          body: JSON.stringify({
            fullName,
            email,
            password,
            shopName,
            category,
            phone,
            address,
            preferredLanguage,
            loadSampleData,
          }),
        },
      );
      setSessionToken(data.token);
      onAuthenticated(data.user, data.shop);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateShopForGoogleUser(e: FormEvent) {
    e.preventDefault();
    if (!existingUser) return;
    setError('');
    setBusy(true);
    try {
      const data = await apiFetch<{ shop: ShopProfile }>('/api/shop', {
        method: 'POST',
        body: JSON.stringify({
          shopName,
          category,
          phone,
          address,
          preferredLanguage,
          loadSampleData,
        }),
      });
      onAuthenticated(existingUser, data.shop);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create shop profile.');
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogleLogin() {
    setError('');
    setBusy(true);
    try {
      setSessionToken(null);
      await signInWithGoogle();
      const me = await apiFetch<{ user: AuthUser; shop: ShopProfile | null }>('/api/auth/me');
      if (me.shop) {
        onAuthenticated(me.user, me.shop);
      } else {
        window.location.reload();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in was cancelled.';
      if (!msg.includes('popup-closed-by-user')) {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleDemoAccess() {
    setError('');
    setBusy(true);
    try {
      const data = await apiFetch<{ token: string; user: AuthUser; shop: ShopProfile }>('/api/auth/demo', {
        method: 'POST',
      });
      setSessionToken(data.token);
      onAuthenticated(data.user, data.shop);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open demo shop.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F7F6F1] flex flex-col lg:flex-row">
      {/* Editorial Deep Forest Green Brand Column */}
      <div className="lg:w-[44%] bg-[#1A3A2F] text-white px-8 py-10 lg:px-14 lg:py-14 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#2A5445] flex items-center justify-center shrink-0">
              <Store className="w-5 h-5 text-[#E8F0EB]" />
            </div>
            <span className="font-display text-xl font-semibold tracking-tight whitespace-nowrap">
              Dukaan Dost
            </span>
          </div>

          <h1 className="font-display text-3xl lg:text-[38px] font-semibold leading-[1.18] tracking-tight mt-12 lg:mt-16 text-white max-w-md [text-wrap:balance]">
            Simple daily accounts for Indian kirana shops.
          </h1>
          <p className="mt-4 text-[15px] leading-relaxed text-[#CFE0D6] max-w-md">
            Your Shop. Your Business. Your Dost. Record sales, expenses, customer credit, stock, and
            supplier payments by typing or speaking in English, Kannada, or Hindi.
          </p>
        </div>

        <div className="mt-12 pt-8 border-t border-[#2E5447] grid grid-cols-2 gap-6 max-w-md text-sm">
          <div>
            <p className="font-medium text-white">Confirmation before save</p>
            <p className="mt-1 text-[#B9CEC2] leading-snug">
              AI previews every entry so you can Confirm, Edit, or Cancel first.
            </p>
          </div>
          <div>
            <p className="font-medium text-white">Private shop ledger</p>
            <p className="mt-1 text-[#B9CEC2] leading-snug">
              Each retailer accesses only their own sales, credit, and inventory records.
            </p>
          </div>
        </div>
      </div>

      {/* Form Column */}
      <div className="flex-1 flex items-center justify-center px-6 py-10 lg:px-14">
        <div className="w-full max-w-[440px]">
          {existingUser ? (
            <div className="bg-white border border-[#E2E0D8] rounded-xl p-7">
              <h2 className="font-display text-2xl font-semibold text-[#1E2421]">
                Set up your shop profile
              </h2>
              <p className="mt-1.5 text-sm text-[#5A645E]">
                Signed in as {existingUser.email}. Enter your store details to open your ledger.
              </p>

              {error && (
                <div className="mt-4 px-3.5 py-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B]">
                  {error}
                </div>
              )}

              <form onSubmit={handleCreateShopForGoogleUser} className="mt-5 space-y-4">
                <div>
                  <label className="block text-sm font-medium text-[#1E2421] mb-1">Shop name</label>
                  <input
                    required
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    placeholder="e.g. Sri Venkateshwara Provisions"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D8D5CC] rounded-lg focus:outline-none focus:border-[#1A3A2F]"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-[#1E2421] mb-1">Category</label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm bg-white border border-[#D8D5CC] rounded-lg focus:outline-none focus:border-[#1A3A2F]"
                    >
                      {SHOP_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#1E2421] mb-1">Language</label>
                    <select
                      value={preferredLanguage}
                      onChange={(e) => setPreferredLanguage(e.target.value as LanguageCode)}
                      className="w-full px-3 py-2.5 text-sm bg-white border border-[#D8D5CC] rounded-lg focus:outline-none focus:border-[#1A3A2F]"
                    >
                      {(Object.keys(LANGUAGE_LABELS) as LanguageCode[]).map((code) => (
                        <option key={code} value={code}>
                          {LANGUAGE_LABELS[code]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-[#1E2421] mb-1">Phone</label>
                    <input
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="98450 00000"
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D8D5CC] rounded-lg focus:outline-none focus:border-[#1A3A2F]"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#1E2421] mb-1">Locality</label>
                    <input
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Bengaluru"
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D8D5CC] rounded-lg focus:outline-none focus:border-[#1A3A2F]"
                    />
                  </div>
                </div>
                <label className="flex items-start gap-2.5 text-sm text-[#4B544F] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={loadSampleData}
                    onChange={(e) => setLoadSampleData(e.target.checked)}
                    className="mt-1 accent-[#1A3A2F]"
                  />
                  <span>Load sample kirana products and customers (labelled DEMO) to explore right away</span>
                </label>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 px-4 bg-[#1A3A2F] hover:bg-[#132B23] text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-60"
                >
                  {busy ? 'Creating shop...' : 'Create shop and continue'}
                </button>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="w-full py-2 text-sm text-[#5A645E] hover:text-[#1E2421]"
                >
                  Use a different account
                </button>
              </form>
            </div>
          ) : (
            <div className="bg-white border border-[#E2E0D8] rounded-xl p-7">
              <div className="flex items-center justify-between gap-4">
                <h2 className="font-display text-2xl font-semibold text-[#1E2421]">
                  {mode === 'login' ? 'Sign in' : 'Create shop account'}
                </h2>
                <div className="flex items-center bg-[#EFEDE6] p-0.5 rounded-lg shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setError('');
                    }}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      mode === 'login' ? 'bg-white text-[#1E2421] shadow-xs' : 'text-[#5A645E]'
                    }`}
                  >
                    Sign in
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setError('');
                    }}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      mode === 'register' ? 'bg-white text-[#1E2421] shadow-xs' : 'text-[#5A645E]'
                    }`}
                  >
                    Register
                  </button>
                </div>
              </div>

              {error && (
                <div className="mt-4 px-3.5 py-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B]">
                  {error}
                </div>
              )}

              {mode === 'login' ? (
                <form onSubmit={handleLogin} className="mt-5 space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-[#1E2421] mb-1">Email</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="owner@yourshop.in"
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D8D5CC] rounded-lg focus:outline-none focus:border-[#1A3A2F]"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#1E2421] mb-1">Password</label>
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D8D5CC] rounded-lg focus:outline-none focus:border-[#1A3A2F]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2.5 px-4 bg-[#1A3A2F] hover:bg-[#132B23] text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-60"
                  >
                    {busy ? 'Signing in...' : 'Sign in to shop'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleRegister} className="mt-5 space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#1E2421] mb-1">Your name</label>
                      <input
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Owner name"
                        className="w-full px-3 py-2 text-sm bg-white border border-[#D8D5CC] rounded-lg focus:outline-none focus:border-[#1A3A2F]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#1E2421] mb-1">Shop name</label>
                      <input
                        required
                        value={shopName}
                        onChange={(e) => setShopName(e.target.value)}
                        placeholder="Kirana store name"
                        className="w-full px-3 py-2 text-sm bg-white border border-[#D8D5CC] rounded-lg focus:outline-none focus:border-[#1A3A2F]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#1E2421] mb-1">Email address</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full px-3 py-2 text-sm bg-white border border-[#D8D5CC] rounded-lg focus:outline-none focus:border-[#1A3A2F]"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#1E2421] mb-1">Password</label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Min 6 characters"
                        className="w-full px-3 py-2 text-sm bg-white border border-[#D8D5CC] rounded-lg focus:outline-none focus:border-[#1A3A2F]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#1E2421] mb-1">Language</label>
                      <select
                        value={preferredLanguage}
                        onChange={(e) => setPreferredLanguage(e.target.value as LanguageCode)}
                        className="w-full px-3 py-2 text-sm bg-white border border-[#D8D5CC] rounded-lg focus:outline-none focus:border-[#1A3A2F]"
                      >
                        {(Object.keys(LANGUAGE_LABELS) as LanguageCode[]).map((code) => (
                          <option key={code} value={code}>
                            {LANGUAGE_LABELS[code]}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#1E2421] mb-1">Shop category</label>
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-white border border-[#D8D5CC] rounded-lg focus:outline-none focus:border-[#1A3A2F]"
                      >
                        {SHOP_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#1E2421] mb-1">Phone</label>
                      <input
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="Optional"
                        className="w-full px-3 py-2 text-sm bg-white border border-[#D8D5CC] rounded-lg focus:outline-none focus:border-[#1A3A2F]"
                      />
                    </div>
                  </div>
                  <label className="flex items-start gap-2 text-xs text-[#4B544F] cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={loadSampleData}
                      onChange={(e) => setLoadSampleData(e.target.checked)}
                      className="mt-0.5 accent-[#1A3A2F]"
                    />
                    <span>Preload sample DEMO kirana items and credit customers</span>
                  </label>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2.5 px-4 bg-[#1A3A2F] hover:bg-[#132B23] text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-60"
                  >
                    {busy ? 'Creating account...' : 'Create shop account'}
                  </button>
                </form>
              )}

              <div className="my-5 flex items-center gap-3">
                <div className="flex-1 h-px bg-[#E2E0D8]" />
                <span className="text-xs text-[#6B746E]">or</span>
                <div className="flex-1 h-px bg-[#E2E0D8]" />
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleGoogleLogin}
                  className="w-full py-2.5 px-4 bg-white hover:bg-[#F7F6F1] border border-[#D8D5CC] text-[#1E2421] text-sm font-medium rounded-lg transition-colors disabled:opacity-60"
                >
                  Continue with Google
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDemoAccess}
                  className="w-full py-2.5 px-4 bg-[#EBF1EC] hover:bg-[#DFEAE1] border border-[#CDDAD1] text-[#1A3A2F] text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  <span>Explore Demo Shop (Sri Lakshmi Kirana)</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              <p className="mt-4 text-xs text-[#5A645E] leading-relaxed">
                Demo login: <span className="font-mono-num text-[#1E2421]">demo@dukaandost.in</span>
                {' · '}
                <span className="font-mono-num text-[#1E2421]">Dukaan@2026</span>
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
