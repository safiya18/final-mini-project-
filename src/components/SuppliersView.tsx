import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Search } from 'lucide-react';
import { apiFetch, formatDate, formatINR, todayIST } from '../lib/api.ts';
import type { SupplierRecord, SupplierTransactionRecord } from '../lib/types.ts';

interface SuppliersViewProps {
  onDataChanged: () => void;
}

export default function SuppliersView({ onDataChanged }: SuppliersViewProps) {
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [transactions, setTransactions] = useState<SupplierTransactionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Add Supplier
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [category, setCategory] = useState('Wholesale FMCG');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [saving, setSaving] = useState(false);

  // Record purchase/payment
  const [entryType, setEntryType] = useState<'payment' | 'purchase'>('payment');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<'upi' | 'bank_transfer' | 'cash' | 'cheque' | 'credit'>('upi');
  const [paymentDate, setPaymentDate] = useState(todayIST());
  const [referenceNo, setReferenceNo] = useState('');
  const [notes, setNotes] = useState('');

  async function loadSuppliers() {
    setLoading(true);
    try {
      const qs = search.trim() ? `?q=${encodeURIComponent(search.trim())}` : '';
      const data = await apiFetch<{ suppliers: SupplierRecord[] }>(`/api/suppliers${qs}`);
      setSuppliers(data.suppliers);
      if (data.suppliers.length > 0 && !selectedId) {
        setSelectedId(data.suppliers[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load suppliers.');
    } finally {
      setLoading(false);
    }
  }

  async function loadTransactions(supId: number) {
    try {
      const data = await apiFetch<{
        supplier: SupplierRecord;
        transactions: SupplierTransactionRecord[];
      }>(`/api/suppliers/${supId}/transactions`);
      setTransactions(data.transactions);
      setSuppliers((prev) => prev.map((s) => (s.id === supId ? data.supplier : s)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load supplier history.');
    }
  }

  useEffect(() => {
    void loadSuppliers();
  }, []);

  useEffect(() => {
    if (selectedId) void loadTransactions(selectedId);
  }, [selectedId]);

  async function handleAddSupplier(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const data = await apiFetch<{ supplier: SupplierRecord }>('/api/suppliers', {
        method: 'POST',
        body: JSON.stringify({
          name,
          contactPerson,
          phone,
          category,
          openingBalance: Number(openingBalance) || 0,
        }),
      });
      setShowAdd(false);
      setName('');
      setContactPerson('');
      setPhone('');
      setOpeningBalance('0');
      setSelectedId(data.supplier.id);
      setSuccess(`Added supplier ${data.supplier.name}.`);
      await loadSuppliers();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add supplier.');
    } finally {
      setSaving(false);
    }
  }

  async function handleRecordTx(e: FormEvent) {
    e.preventDefault();
    if (!selectedId) return;
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await apiFetch(`/api/suppliers/${selectedId}/transactions`, {
        method: 'POST',
        body: JSON.stringify({
          entryType,
          amount: Number(amount),
          paymentMethod: method,
          paymentDate,
          referenceNo,
          notes,
        }),
      });
      setAmount('');
      setReferenceNo('');
      setNotes('');
      setSuccess(
        entryType === 'payment' ? 'Supplier payment recorded.' : 'Supplier purchase bill recorded.',
      );
      await loadTransactions(selectedId);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save transaction.');
    } finally {
      setSaving(false);
    }
  }

  const selected = suppliers.find((s) => s.id === selectedId) ?? null;
  const totalPending = suppliers.reduce((sum, s) => sum + s.pendingBalance, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#1E2421]">
            Supplier management
          </h2>
          <p className="text-sm text-[#5A645E]">
            {suppliers.length} supplier{suppliers.length === 1 ? '' : 's'} · Total pending{' '}
            <span className="font-mono-num font-semibold text-[#1E2421]">
              {formatINR(totalPending)}
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-[#1A3A2F] hover:bg-[#132B23] text-white rounded-lg self-start"
        >
          <Plus className="w-4 h-4" />
          <span>{showAdd ? 'Close form' : 'Add supplier'}</span>
        </button>
      </div>

      {error && (
        <div className="px-4 py-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B]">
          {error}
        </div>
      )}
      {success && (
        <div className="px-4 py-3 rounded-lg bg-[#EBF1EC] border border-[#CDDAD1] text-sm text-[#1A3A2F]">
          {success}
        </div>
      )}

      {showAdd && (
        <form onSubmit={handleAddSupplier} className="bg-white border border-[#E2E0D8] rounded-xl p-5 space-y-4">
          <h3 className="font-display text-base font-semibold text-[#1E2421]">New supplier</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Supplier / Distributor name"
              className="px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg"
            />
            <input
              value={contactPerson}
              onChange={(e) => setContactPerson(e.target.value)}
              placeholder="Contact person"
              className="px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg"
            />
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Phone number"
              className="px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg"
            />
            <input
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Category"
              className="px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg"
            />
            <input
              type="number"
              min="0"
              value={openingBalance}
              onChange={(e) => setOpeningBalance(e.target.value)}
              placeholder="Opening pending ₹"
              className="px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg font-mono-num"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 bg-[#1A3A2F] text-white text-sm font-medium rounded-lg disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save supplier'}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="bg-white border border-[#E2E0D8] rounded-xl overflow-hidden">
          <div className="p-3 border-b border-[#EFECE4]">
            <div className="relative">
              <Search className="w-4 h-4 text-[#6B746E] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void loadSuppliers();
                }}
                placeholder="Search suppliers..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-[#F7F6F1] border border-[#D8D5CC] rounded-lg"
              />
            </div>
          </div>
          <div className="divide-y divide-[#EFECE4]">
            {loading ? (
              <p className="p-5 text-sm text-[#5A645E]">Loading suppliers...</p>
            ) : suppliers.length === 0 ? (
              <p className="p-6 text-sm text-[#5A645E]">No suppliers added yet.</p>
            ) : (
              suppliers.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelectedId(s.id)}
                  className={`w-full text-left px-4 py-3.5 flex items-center justify-between gap-3 ${
                    s.id === selectedId ? 'bg-[#EBF1EC]' : 'hover:bg-[#FAFAF7]'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#1E2421] truncate">
                      {s.name}
                      {s.isDemo && (
                        <span className="ml-1.5 text-[10px] font-medium text-[#B45309]">DEMO</span>
                      )}
                    </p>
                    <p className="text-xs text-[#5A645E] truncate">{s.category}</p>
                  </div>
                  <span className="font-mono-num text-sm font-semibold text-[#1E2421] shrink-0">
                    {formatINR(s.pendingBalance)}
                  </span>
                </button>
              ))
            )}
          </div>
        </section>

        <section className="lg:col-span-2 bg-white border border-[#E2E0D8] rounded-xl overflow-hidden">
          {!selected ? (
            <p className="p-8 text-sm text-[#5A645E]">Select a supplier to view payment history.</p>
          ) : (
            <div>
              <div className="px-5 py-4 border-b border-[#EFECE4] grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <h3 className="font-display text-lg font-semibold text-[#1E2421]">
                    {selected.name}
                  </h3>
                  <p className="text-xs text-[#5A645E]">
                    {selected.contactPerson || '—'} · {selected.phone || 'No phone'} · Purchased{' '}
                    {formatINR(selected.totalPurchased)} · Paid {formatINR(selected.totalPaid)}
                  </p>
                </div>
                <div className="sm:text-right">
                  <p className="text-xs text-[#5A645E]">Pending balance</p>
                  <p className="font-mono-num text-2xl font-semibold text-[#1E2421]">
                    {formatINR(selected.pendingBalance)}
                  </p>
                </div>
              </div>

              <form onSubmit={handleRecordTx} className="px-5 py-4 bg-[#FBFAF7] border-b border-[#EFECE4] space-y-3">
                <div className="flex items-center bg-[#EFEDE6] p-0.5 rounded-lg w-fit">
                  <button
                    type="button"
                    onClick={() => setEntryType('payment')}
                    className={`px-3 py-1 text-xs font-medium rounded-md ${
                      entryType === 'payment' ? 'bg-white text-[#1E2421]' : 'text-[#5A645E]'
                    }`}
                  >
                    Record payment
                  </button>
                  <button
                    type="button"
                    onClick={() => setEntryType('purchase')}
                    className={`px-3 py-1 text-xs font-medium rounded-md ${
                      entryType === 'purchase' ? 'bg-white text-[#1E2421]' : 'text-[#5A645E]'
                    }`}
                  >
                    Record purchase bill
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <input
                    type="number"
                    required
                    min="1"
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="Amount ₹"
                    className="px-3 py-2 text-sm bg-white border border-[#D8D5CC] rounded-lg font-mono-num"
                  />
                  <select
                    value={method}
                    onChange={(e) =>
                      setMethod(e.target.value as 'upi' | 'bank_transfer' | 'cash' | 'cheque' | 'credit')
                    }
                    className="px-3 py-2 text-sm bg-white border border-[#D8D5CC] rounded-lg"
                  >
                    <option value="upi">UPI</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="cash">Cash</option>
                    <option value="cheque">Cheque</option>
                    <option value="credit">On Credit</option>
                  </select>
                  <input
                    value={referenceNo}
                    onChange={(e) => setReferenceNo(e.target.value)}
                    placeholder="UTR / Bill ref"
                    className="px-3 py-2 text-sm bg-white border border-[#D8D5CC] rounded-lg"
                  />
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 bg-[#1A3A2F] text-white text-sm font-medium rounded-lg disabled:opacity-60"
                  >
                    {entryType === 'payment' ? 'Save payment' : 'Save bill'}
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="date"
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                    className="px-3 py-2 text-sm bg-white border border-[#D8D5CC] rounded-lg"
                  />
                  <input
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Notes (optional)"
                    className="sm:col-span-2 px-3 py-2 text-sm bg-white border border-[#D8D5CC] rounded-lg"
                  />
                </div>
              </form>

              <div className="overflow-x-auto">
                {transactions.length === 0 ? (
                  <p className="p-6 text-sm text-[#5A645E]">No transactions recorded yet.</p>
                ) : (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-[#F7F6F1] text-left text-xs font-medium text-[#5A645E] border-b border-[#E2E0D8]">
                        <th className="px-5 py-2.5">Date</th>
                        <th className="px-5 py-2.5">Entry</th>
                        <th className="px-5 py-2.5 text-right">Amount</th>
                        <th className="px-5 py-2.5 text-right">Balance after</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFECE4]">
                      {transactions.map((t) => (
                        <tr key={t.id}>
                          <td className="px-5 py-3 text-xs text-[#5A645E] whitespace-nowrap">
                            {formatDate(t.paymentDate)}
                          </td>
                          <td className="px-5 py-3 text-xs text-[#1E2421]">
                            {t.entryType === 'payment' ? 'Payment' : 'Purchase bill'} ·{' '}
                            {t.paymentMethod.toUpperCase()}
                            {t.referenceNo ? ` · ${t.referenceNo}` : ''}
                            {t.notes ? ` · ${t.notes}` : ''}
                          </td>
                          <td
                            className={`px-5 py-3 text-right font-mono-num font-medium whitespace-nowrap ${
                              t.entryType === 'payment' ? 'text-[#1F6B45]' : 'text-[#1E2421]'
                            }`}
                          >
                            {t.entryType === 'payment' ? '−' : '+'}
                            {formatINR(t.amount)}
                          </td>
                          <td className="px-5 py-3 text-right font-mono-num whitespace-nowrap">
                            {formatINR(t.balanceAfter)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
