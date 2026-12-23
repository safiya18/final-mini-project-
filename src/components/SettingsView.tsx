import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch, formatDate } from '../lib/api.ts';
import { LANGUAGE_LABELS } from '../lib/i18n.ts';
import type { AuditLogRecord, AuthUser, LanguageCode, ShopProfile } from '../lib/types.ts';

interface SettingsViewProps {
  user: AuthUser;
  shop: ShopProfile;
  onShopUpdated: (shop: ShopProfile) => void;
  onDataChanged: () => void;
  onLogout: () => void;
}

export default function SettingsView({
  user,
  shop,
  onShopUpdated,
  onDataChanged,
  onLogout,
}: SettingsViewProps) {
  const [shopName, setShopName] = useState(shop.shopName);
  const [category, setCategory] = useState(shop.category);
  const [phone, setPhone] = useState(shop.phone);
  const [address, setAddress] = useState(shop.address);
  const [gstNumber, setGstNumber] = useState(shop.gstNumber || '');
  const [language, setLanguage] = useState<LanguageCode>(shop.preferredLanguage);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Security password change
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);

  useEffect(() => {
    setShopName(shop.shopName);
    setCategory(shop.category);
    setPhone(shop.phone);
    setAddress(shop.address);
    setGstNumber(shop.gstNumber || '');
    setLanguage(shop.preferredLanguage);
  }, [shop]);

  useEffect(() => {
    apiFetch<{ logs: AuditLogRecord[] }>('/api/audit-logs')
      .then((res) => setAuditLogs(res.logs))
      .catch(() => {});
  }, []);

  async function handleSaveShop(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const data = await apiFetch<{ shop: ShopProfile }>('/api/shop', {
        method: 'PUT',
        body: JSON.stringify({
          shopName,
          category,
          phone,
          address,
          gstNumber,
          preferredLanguage: language,
        }),
      });
      onShopUpdated(data.shop);
      setMessage('Shop profile and language preference saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update settings.');
    } finally {
      setSaving(false);
    }
  }

  async function handlePasswordChange(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      await apiFetch('/api/account/password', {
        method: 'PUT',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setMessage('Account password updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change password.');
    } finally {
      setSaving(false);
    }
  }

  async function handleLoadSampleData() {
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const res = await apiFetch<{ seeded: boolean; message: string }>('/api/shop/seed-demo', {
        method: 'POST',
      });
      setMessage(res.message);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load sample data.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="font-display text-2xl font-semibold text-[#1E2421]">Settings</h2>
        <p className="text-sm text-[#5A645E]">
          Manage your shop profile, preferred language, security, and activity log.
        </p>
      </div>

      {error && (
        <div className="px-4 py-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B]">
          {error}
        </div>
      )}
      {message && (
        <div className="px-4 py-3 rounded-lg bg-[#EBF1EC] border border-[#CDDAD1] text-sm text-[#1A3A2F]">
          {message}
        </div>
      )}

      {/* Shop Profile */}
      <form onSubmit={handleSaveShop} className="bg-white border border-[#E2E0D8] rounded-xl p-6 space-y-4">
        <h3 className="font-display text-base font-semibold text-[#1E2421]">
          Shop profile & language
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#5A645E] mb-1">Shop name</label>
            <input
              required
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5A645E] mb-1">Category</label>
            <input
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5A645E] mb-1">Phone</label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5A645E] mb-1">
              Preferred language
            </label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageCode)}
              className="w-full px-3 py-2 text-sm bg-white border border-[#D8D5CC] rounded-lg"
            >
              {(Object.keys(LANGUAGE_LABELS) as LanguageCode[]).map((code) => (
                <option key={code} value={code}>
                  {LANGUAGE_LABELS[code]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5A645E] mb-1">
              Address / Locality
            </label>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5A645E] mb-1">
              GSTIN (optional)
            </label>
            <input
              value={gstNumber}
              onChange={(e) => setGstNumber(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg font-mono-num"
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button
            type="button"
            disabled={saving}
            onClick={handleLoadSampleData}
            className="text-xs font-medium text-[#1A3A2F] hover:underline"
          >
            Load sample DEMO records (if shop is empty)
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 bg-[#1A3A2F] hover:bg-[#132B23] text-white text-sm font-medium rounded-lg disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save changes'}
          </button>
        </div>
      </form>

      {/* Account & Security */}
      <section className="bg-white border border-[#E2E0D8] rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#EFECE4]">
          <div>
            <h3 className="font-display text-base font-semibold text-[#1E2421]">
              Account & security
            </h3>
            <p className="text-xs text-[#5A645E]">
              {user.fullName} · {user.email} · Signed in via{' '}
              {user.authProvider === 'firebase' ? 'Google Sign-In' : 'Email & Password'}
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="px-4 py-2 text-xs font-medium text-[#991B1B] bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] rounded-lg"
          >
            Sign out
          </button>
        </div>

        {user.authProvider === 'local' && (
          <form onSubmit={handlePasswordChange} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Current password"
              className="px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg"
            />
            <input
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password (min 6 chars)"
              className="px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg"
            />
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 bg-[#1A3A2F] text-white text-sm font-medium rounded-lg disabled:opacity-60"
            >
              Update password
            </button>
          </form>
        )}
      </section>

      {/* Audit Log */}
      <section className="bg-white border border-[#E2E0D8] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#EFECE4]">
          <h3 className="font-display text-base font-semibold text-[#1E2421]">
            Recent activity log
          </h3>
        </div>
        {auditLogs.length === 0 ? (
          <p className="p-5 text-sm text-[#5A645E]">No audit records yet.</p>
        ) : (
          <div className="divide-y divide-[#EFECE4] max-h-72 overflow-y-auto">
            {auditLogs.map((log) => (
              <div key={log.id} className="px-5 py-3 flex items-center justify-between gap-4 text-xs">
                <div>
                  <p className="font-medium text-[#1E2421]">{log.summary}</p>
                  <p className="text-[#5A645E] mt-0.5">{log.action.replace(/_/g, ' ')}</p>
                </div>
                <span className="text-[#7A837E] whitespace-nowrap">{formatDate(log.createdAt)}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
