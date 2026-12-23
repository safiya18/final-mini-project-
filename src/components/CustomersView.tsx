import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Search } from 'lucide-react';
import { apiFetch, formatDate, formatINR, todayIST } from '../lib/api.ts';
import type { CreditTransactionRecord, CustomerRecord } from '../lib/types.ts';

interface CustomersViewProps {
  onDataChanged: () => void;
}

export default function CustomersView({ onDataChanged }: CustomersViewProps) {
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [ledger, setLedger] = useState<CreditTransactionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Add Customer
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [creditLimit, setCreditLimit] = useState('10000');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [saving, setSaving] = useState(false);

  // Record credit / repayment
  const [entryType, setEntryType] = useState<'repayment' | 'credit'>('repayment');
  const [entryAmount, setEntryAmount] = useState('');
  const [entryMethod, setEntryMethod] = useState<'cash' | 'upi' | 'card'>('cash');
  const [entryDate, setEntryDate] = useState(todayIST());
  const [entryNote, setEntryNote] = useState('');

  async function loadCustomers() {
    setLoading(true);
    setError('');
    try {
      const qs = search.trim() ? `?q=${encodeURIComponent(search.trim())}` : '';
      const data = await apiFetch<{ customers: CustomerRecord[] }>(`/api/customers${qs}`);
      setCustomers(data.customers);
      if (data.customers.length > 0 && !selectedId) {
        setSelectedId(data.customers[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load customers.');
    } finally {
      setLoading(false);
    }
  }

  async function loadLedger(custId: number) {
    setLedgerLoading(true);
    try {
      const data = await apiFetch<{
        customer: CustomerRecord;
        transactions: CreditTransactionRecord[];
      }>(`/api/customers/${custId}/ledger`);
      setLedger(data.transactions);
      setCustomers((prev) => prev.map((c) => (c.id === custId ? data.customer : c)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load customer history.');
    } finally {
      setLedgerLoading(false);
    }
  }

  useEffect(() => {
    void loadCustomers();
  }, []);

  useEffect(() => {
    if (selectedId) void loadLedger(selectedId);
  }, [selectedId]);

  async function handleAddCustomer(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const data = await apiFetch<{ customer: CustomerRecord }>('/api/customers', {
        method: 'POST',
        body: JSON.stringify({
          name,
          phone,
          address,
          creditLimit: Number(creditLimit) || 10000,
          openingBalance: Number(openingBalance) || 0,
        }),
      });
      setShowAdd(false);
      setName('');
      setPhone('');
      setAddress('');
      setOpeningBalance('0');
      setSelectedId(data.customer.id);
      setSuccess(`Added customer ${data.customer.name}.`);
      await loadCustomers();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add customer.');
    } finally {
      setSaving(false);
    }
  }

  async function handleRecordEntry(e: FormEvent) {
    e.preventDefault();
    if (!selectedId) return;
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      if (entryType === 'repayment') {
        await apiFetch(`/api/customers/${selectedId}/repayment`, {
          method: 'POST',
          body: JSON.stringify({
            amount: Number(entryAmount),
            paymentMethod: entryMethod,
            repaymentDate: entryDate,
            notes: entryNote,
          }),
        });
        setSuccess('Repayment recorded and balance reduced.');
      } else {
        await apiFetch(`/api/customers/${selectedId}/credit`, {
          method: 'POST',
          body: JSON.stringify({
            amount: Number(entryAmount),
            transactionDate: entryDate,
            description: entryNote || 'Credit given',
          }),
        });
        setSuccess('Credit entry saved and outstanding balance updated.');
      }
      setEntryAmount('');
      setEntryNote('');
      await loadLedger(selectedId);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save entry.');
    } finally {
      setSaving(false);
    }
  }

  const selectedCustomer = customers.find((c) => c.id === selectedId) ?? null;
  const totalPending = customers.reduce((sum, c) => sum + c.currentBalance, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#1E2421]">
            Customers & credit ledger
          </h2>
          <p className="text-sm text-[#5A645E]">
            {customers.length} customer{customers.length === 1 ? '' : 's'} · Total outstanding{' '}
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
          <span>{showAdd ? 'Close form' : 'Add customer'}</span>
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
        <form onSubmit={handleAddCustomer} className="bg-white border border-[#E2E0D8] rounded-xl p-5 space-y-4">
          <h3 className="font-display text-base font-semibold text-[#1E2421]">New customer</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Full name"
              className="px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg"
            />
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Mobile number"
              className="px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg"
            />
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Street / area"
              className="px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg"
            />
            <input
              type="number"
              min="0"
              value={creditLimit}
              onChange={(e) => setCreditLimit(e.target.value)}
              placeholder="Credit limit ₹"
              className="px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg font-mono-num"
            />
            <input
              type="number"
              min="0"
              value={openingBalance}
              onChange={(e) => setOpeningBalance(e.target.value)}
              placeholder="Opening due ₹"
              className="px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg font-mono-num"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 bg-[#1A3A2F] text-white text-sm font-medium rounded-lg disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save customer'}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Customer Directory */}
        <section className="bg-white border border-[#E2E0D8] rounded-xl overflow-hidden flex flex-col">
          <div className="p-3 border-b border-[#EFECE4]">
            <div className="relative">
              <Search className="w-4 h-4 text-[#6B746E] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void loadCustomers();
                }}
                placeholder="Search name or phone..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-[#F7F6F1] border border-[#D8D5CC] rounded-lg"
              />
            </div>
          </div>
          <div className="divide-y divide-[#EFECE4] max-h-[520px] overflow-y-auto">
            {loading ? (
              <p className="p-5 text-sm text-[#5A645E]">Loading customers...</p>
            ) : customers.length === 0 ? (
              <p className="p-6 text-sm text-[#5A645E]">No customers added yet.</p>
            ) : (
              customers.map((c) => {
                const isSelected = c.id === selectedId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedId(c.id)}
                    className={`w-full text-left px-4 py-3.5 flex items-center justify-between gap-3 transition-colors ${
                      isSelected ? 'bg-[#EBF1EC]' : 'hover:bg-[#FAFAF7]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#1E2421] truncate">
                        {c.name}
                        {c.isDemo && (
                          <span className="ml-1.5 text-[10px] font-medium text-[#B45309]">DEMO</span>
                        )}
                      </p>
                      <p className="text-xs text-[#5A645E] truncate">{c.phone || 'No phone saved'}</p>
                    </div>
                    <span
                      className={`font-mono-num text-sm font-semibold shrink-0 ${
                        c.currentBalance > 0 ? 'text-[#B45309]' : 'text-[#1F6B45]'
                      }`}
                    >
                      {formatINR(c.currentBalance)}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Customer Detail & Ledger */}
        <section className="lg:col-span-2 bg-white border border-[#E2E0D8] rounded-xl overflow-hidden">
          {!selectedCustomer ? (
            <p className="p-8 text-sm text-[#5A645E]">Select a customer to view their credit history.</p>
          ) : (
            <div>
              <div className="px-5 py-4 border-b border-[#EFECE4] flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="font-display text-lg font-semibold text-[#1E2421]">
                    {selectedCustomer.name}
                  </h3>
                  <p className="text-xs text-[#5A645E]">
                    {selectedCustomer.phone || 'No phone'}
                    {selectedCustomer.address ? ` · ${selectedCustomer.address}` : ''}
                    {' · '}Limit {formatINR(selectedCustomer.creditLimit)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-[#5A645E]">Pending balance</p>
                  <p
                    className={`font-mono-num text-2xl font-semibold ${
                      selectedCustomer.currentBalance > 0 ? 'text-[#B45309]' : 'text-[#1F6B45]'
                    }`}
                  >
                    {formatINR(selectedCustomer.currentBalance)}
                  </p>
                </div>
              </div>

              {/* Record Credit / Repayment form */}
              <form
                onSubmit={handleRecordEntry}
                className="px-5 py-4 bg-[#FBFAF7] border-b border-[#EFECE4] space-y-3"
              >
                <div className="flex items-center gap-2">
                  <div className="flex items-center bg-[#EFEDE6] p-0.5 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setEntryType('repayment')}
                      className={`px-3 py-1 text-xs font-medium rounded-md ${
                        entryType === 'repayment' ? 'bg-white text-[#1E2421]' : 'text-[#5A645E]'
                      }`}
                    >
                      Record repayment
                    </button>
                    <button
                      type="button"
                      onClick={() => setEntryType('credit')}
                      className={`px-3 py-1 text-xs font-medium rounded-md ${
                        entryType === 'credit' ? 'bg-white text-[#1E2421]' : 'text-[#5A645E]'
                      }`}
                    >
                      Give credit
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <input
                    type="number"
                    required
                    min="1"
                    step="0.01"
                    value={entryAmount}
                    onChange={(e) => setEntryAmount(e.target.value)}
                    placeholder="Amount ₹"
                    className="px-3 py-2 text-sm bg-white border border-[#D8D5CC] rounded-lg font-mono-num"
                  />
                  {entryType === 'repayment' ? (
                    <select
                      value={entryMethod}
                      onChange={(e) => setEntryMethod(e.target.value as 'cash' | 'upi' | 'card')}
                      className="px-3 py-2 text-sm bg-white border border-[#D8D5CC] rounded-lg"
                    >
                      <option value="cash">Cash</option>
                      <option value="upi">UPI</option>
                      <option value="card">Card</option>
                    </select>
                  ) : (
                    <input
                      type="date"
                      value={entryDate}
                      onChange={(e) => setEntryDate(e.target.value)}
                      className="px-3 py-2 text-sm bg-white border border-[#D8D5CC] rounded-lg"
                    />
                  )}
                  <input
                    value={entryNote}
                    onChange={(e) => setEntryNote(e.target.value)}
                    placeholder={entryType === 'repayment' ? 'Notes (optional)' : 'Items / description'}
                    className="px-3 py-2 text-sm bg-white border border-[#D8D5CC] rounded-lg"
                  />
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 bg-[#1A3A2F] hover:bg-[#132B23] text-white text-sm font-medium rounded-lg disabled:opacity-60"
                  >
                    {entryType === 'repayment' ? 'Save repayment' : 'Save credit'}
                  </button>
                </div>
              </form>

              {/* Transaction History */}
              <div className="overflow-x-auto">
                {ledgerLoading ? (
                  <p className="p-6 text-sm text-[#5A645E]">Loading ledger...</p>
                ) : ledger.length === 0 ? (
                  <p className="p-6 text-sm text-[#5A645E]">No credit transactions recorded yet.</p>
                ) : (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-[#F7F6F1] text-left text-xs font-medium text-[#5A645E] border-b border-[#E2E0D8]">
                        <th className="px-5 py-2.5">Date</th>
                        <th className="px-5 py-2.5">Details</th>
                        <th className="px-5 py-2.5 text-right">Amount</th>
                        <th className="px-5 py-2.5 text-right">Balance after</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFECE4]">
                      {ledger.map((tx) => (
                        <tr key={tx.id}>
                          <td className="px-5 py-3 text-xs text-[#5A645E] whitespace-nowrap">
                            {formatDate(tx.transactionDate)}
                          </td>
                          <td className="px-5 py-3 text-xs text-[#1E2421]">
                            {tx.transactionType === 'repayment' ? 'Repayment' : 'Credit given'}
                            {' · '}
                            {tx.description}
                          </td>
                          <td
                            className={`px-5 py-3 text-right font-mono-num font-medium whitespace-nowrap ${
                              tx.transactionType === 'repayment'
                                ? 'text-[#1F6B45]'
                                : 'text-[#B45309]'
                            }`}
                          >
                            {tx.transactionType === 'repayment' ? '−' : '+'}
                            {formatINR(tx.amount)}
                          </td>
                          <td className="px-5 py-3 text-right font-mono-num text-[#1E2421] whitespace-nowrap">
                            {formatINR(tx.balanceAfter)}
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
