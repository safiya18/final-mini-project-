import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import { apiFetch, formatDate, formatINR, todayIST } from '../lib/api.ts';
import type { ExpenseRecord } from '../lib/types.ts';

interface ExpensesViewProps {
  onDataChanged: () => void;
}

const CATEGORIES = [
  'Transport',
  'Electricity',
  'Rent',
  'Staff Salary',
  'Maintenance',
  'Others',
] as const;

export default function ExpensesView({ onDataChanged }: ExpensesViewProps) {
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [summary, setSummary] = useState({ dailyTotal: 0, monthlyTotal: 0, filteredTotal: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Filters
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');

  // Form
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<string>('Transport');
  const [amount, setAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(todayIST());
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  async function loadExpenses() {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('q', search.trim());
      if (categoryFilter !== 'all') qs.set('category', categoryFilter);
      const data = await apiFetch<{
        expenses: ExpenseRecord[];
        summary: { dailyTotal: number; monthlyTotal: number; filteredTotal: number };
      }>(`/api/expenses?${qs.toString()}`);
      setExpenses(data.expenses);
      setSummary(data.summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load expenses.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadExpenses();
  }, [categoryFilter]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSaving(true);
    try {
      await apiFetch('/api/expenses', {
        method: 'POST',
        body: JSON.stringify({
          title,
          category,
          amount: Number(amount),
          expenseDate,
          paymentMethod,
          notes,
        }),
      });
      setTitle('');
      setAmount('');
      setNotes('');
      setShowForm(false);
      setSuccess('Expense recorded and reports updated.');
      await loadExpenses();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save expense.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: number) {
    setError('');
    try {
      await apiFetch(`/api/expenses/${id}`, { method: 'DELETE' });
      await loadExpenses();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete expense.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#1E2421]">Expense management</h2>
          <p className="text-sm text-[#5A645E]">Track daily shop costs across all standard categories.</p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-[#1A3A2F] hover:bg-[#132B23] text-white rounded-lg self-start"
        >
          <Plus className="w-4 h-4" />
          <span>{showForm ? 'Close form' : 'Add expense'}</span>
        </button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E2E0D8] rounded-xl p-5">
          <p className="text-xs text-[#5A645E]">Today&apos;s expenses</p>
          <p className="mt-1.5 font-mono-num text-2xl font-semibold text-[#1E2421]">
            {formatINR(summary.dailyTotal)}
          </p>
        </div>
        <div className="bg-white border border-[#E2E0D8] rounded-xl p-5">
          <p className="text-xs text-[#5A645E]">This month&apos;s expenses</p>
          <p className="mt-1.5 font-mono-num text-2xl font-semibold text-[#1E2421]">
            {formatINR(summary.monthlyTotal)}
          </p>
        </div>
        <div className="bg-white border border-[#E2E0D8] rounded-xl p-5">
          <p className="text-xs text-[#5A645E]">Filtered view total</p>
          <p className="mt-1.5 font-mono-num text-2xl font-semibold text-[#1A3A2F]">
            {formatINR(summary.filteredTotal)}
          </p>
        </div>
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

      {showForm && (
        <form onSubmit={handleSave} className="bg-white border border-[#E2E0D8] rounded-xl p-5 space-y-4">
          <h3 className="font-display text-base font-semibold text-[#1E2421]">Add expense</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#5A645E] mb-1">Description</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Auto transport from wholesale market"
                className="w-full px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5A645E] mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#D8D5CC] rounded-lg"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5A645E] mb-1">Amount (₹)</label>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="300"
                className="w-full px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5A645E] mb-1">Date</label>
              <input
                type="date"
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5A645E] mb-1">Paid via</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#D8D5CC] rounded-lg"
              >
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="card">Card</option>
                <option value="bank_transfer">Bank transfer</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#5A645E] mb-1">Notes (optional)</label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Receipt or vendor note"
                className="w-full px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 bg-[#1A3A2F] hover:bg-[#132B23] text-white text-sm font-medium rounded-lg disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save expense'}
            </button>
          </div>
        </form>
      )}

      {/* Filters */}
      <div className="bg-white border border-[#E2E0D8] rounded-xl p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#6B746E] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void loadExpenses();
            }}
            placeholder="Search expense description..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-[#F7F6F1] border border-[#D8D5CC] rounded-lg focus:outline-none focus:border-[#1A3A2F]"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3 py-2 text-sm bg-white border border-[#D8D5CC] rounded-lg"
        >
          <option value="all">All categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => void loadExpenses()}
          className="px-3.5 py-2 text-sm font-medium bg-[#F7F6F1] hover:bg-[#EFEDE6] border border-[#D8D5CC] rounded-lg"
        >
          Search
        </button>
      </div>

      {/* Expense Table */}
      <div className="bg-white border border-[#E2E0D8] rounded-xl overflow-hidden">
        {loading ? (
          <p className="p-6 text-sm text-[#5A645E]">Loading expenses...</p>
        ) : expenses.length === 0 ? (
          <p className="p-8 text-sm text-center text-[#5A645E]">No expenses recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#F7F6F1] text-left text-xs font-medium text-[#5A645E] border-b border-[#E2E0D8]">
                  <th className="px-5 py-2.5">Description</th>
                  <th className="px-5 py-2.5">Category & Method</th>
                  <th className="px-5 py-2.5">Date</th>
                  <th className="px-5 py-2.5 text-right">Amount</th>
                  <th className="px-5 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE4]">
                {expenses.map((exp) => (
                  <tr key={exp.id} className="hover:bg-[#FAFAF7]">
                    <td className="px-5 py-3 font-medium text-[#1E2421]">
                      {exp.title}
                      {exp.isDemo && (
                        <span className="ml-2 text-[11px] font-medium text-[#B45309]">DEMO</span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-xs text-[#5A645E]">
                      {exp.category} · {exp.paymentMethod.toUpperCase()}
                      {exp.source === 'ai_assistant' ? ' · AI Assistant' : ''}
                    </td>
                    <td className="px-5 py-3 text-xs text-[#5A645E] whitespace-nowrap">
                      {formatDate(exp.expenseDate)}
                    </td>
                    <td className="px-5 py-3 text-right font-mono-num font-semibold text-[#B91C1C] whitespace-nowrap">
                      {formatINR(exp.amount)}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(exp.id)}
                        className="p-1.5 text-[#5A645E] hover:text-[#991B1B]"
                        title="Delete expense"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
