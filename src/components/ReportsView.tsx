import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch, exportCsv, formatINR } from '../lib/api.ts';
import type { BusinessReports } from '../lib/types.ts';

export default function ReportsView() {
  const [rangeDays, setRangeDays] = useState(30);
  const [tab, setTab] = useState<'overview' | 'credit' | 'inventory' | 'suppliers'>('overview');
  const [reports, setReports] = useState<BusinessReports | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    apiFetch<BusinessReports>(`/api/reports?rangeDays=${rangeDays}`)
      .then((res) => {
        if (active) setReports(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load reports.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [rangeDays]);

  function handleExportCsv() {
    if (!reports) return;
    if (tab === 'credit') {
      exportCsv(
        'dukaan-dost-credit-report.csv',
        ['Customer', 'Phone', 'Pending Balance', 'Credit Limit'],
        reports.creditReport.customers.map((c) => [c.name, c.phone, c.currentBalance, c.creditLimit]),
      );
    } else if (tab === 'inventory') {
      exportCsv(
        'dukaan-dost-inventory-report.csv',
        ['Product', 'Category', 'Qty', 'Unit', 'Purchase Price', 'Selling Price', 'Stock Value'],
        reports.inventoryReport.products.map((p) => [
          p.name,
          p.category,
          p.stockQuantity,
          p.unit,
          p.purchasePrice,
          p.sellingPrice,
          p.stockValue,
        ]),
      );
    } else if (tab === 'suppliers') {
      exportCsv(
        'dukaan-dost-supplier-report.csv',
        ['Supplier', 'Category', 'Phone', 'Purchased', 'Paid', 'Pending'],
        reports.supplierReport.suppliers.map((s) => [
          s.name,
          s.category,
          s.phone,
          s.totalPurchased,
          s.totalPaid,
          s.pendingBalance,
        ]),
      );
    } else {
      exportCsv(
        'dukaan-dost-sales-expense-report.csv',
        ['Date', 'Sales', 'Expenses', 'Net'],
        reports.dailyBreakdown.map((d) => [d.date, d.sales, d.expenses, d.net]),
      );
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#1E2421]">Business reports</h2>
          <p className="text-sm text-[#5A645E]">
            Live calculations from your stored sales, purchase costs, expenses, credit, and stock.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={rangeDays}
            onChange={(e) => setRangeDays(Number(e.target.value))}
            className="px-3 py-2 text-sm bg-white border border-[#D8D5CC] rounded-lg"
          >
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </select>
          <button
            type="button"
            disabled={!reports}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium bg-white hover:bg-[#F2F0E9] border border-[#D8D5CC] rounded-lg disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Section tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EFEDE6] rounded-lg w-fit">
        {(
          [
            ['overview', 'Sales, Expenses & Profit'],
            ['credit', 'Customer Credit'],
            ['inventory', 'Inventory'],
            ['suppliers', 'Suppliers'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === id ? 'bg-white text-[#1E2421] shadow-xs' : 'text-[#5A645E]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <div className="px-4 py-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B]">
          {error}
        </div>
      )}

      {loading || !reports ? (
        <div className="bg-white border border-[#E2E0D8] rounded-xl p-8 text-sm text-[#5A645E]">
          Calculating reports...
        </div>
      ) : tab === 'overview' ? (
        <div className="space-y-6">
          {/* Sales period strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-[#E2E0D8] rounded-xl p-5">
              <p className="text-xs text-[#5A645E]">Daily sales (today)</p>
              <p className="mt-1.5 font-mono-num text-2xl font-semibold text-[#1A3A2F]">
                {formatINR(reports.salesSummary.daily)}
              </p>
            </div>
            <div className="bg-white border border-[#E2E0D8] rounded-xl p-5">
              <p className="text-xs text-[#5A645E]">Weekly sales (last 7 days)</p>
              <p className="mt-1.5 font-mono-num text-2xl font-semibold text-[#1A3A2F]">
                {formatINR(reports.salesSummary.weekly)}
              </p>
            </div>
            <div className="bg-white border border-[#E2E0D8] rounded-xl p-5">
              <p className="text-xs text-[#5A645E]">Monthly sales (this month)</p>
              <p className="mt-1.5 font-mono-num text-2xl font-semibold text-[#1A3A2F]">
                {formatINR(reports.salesSummary.monthly)}
              </p>
            </div>
          </div>

          {/* Profit calculation summary */}
          <section className="bg-white border border-[#E2E0D8] rounded-xl p-5">
            <h3 className="font-display text-base font-semibold text-[#1E2421]">
              Estimated profit summary ({reports.rangeDays} days)
            </h3>
            <p className="text-xs text-[#5A645E] mt-0.5">
              Calculated from stored selling prices, purchase prices, and recorded expenses.
            </p>
            <div className="mt-4 grid grid-cols-2 lg:grid-cols-5 gap-4 pt-4 border-t border-[#EFECE4]">
              <div>
                <p className="text-xs text-[#5A645E]">Sales revenue</p>
                <p className="mt-1 font-mono-num text-lg font-semibold">
                  {formatINR(reports.profitSummary.revenue)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#5A645E]">Cost of goods</p>
                <p className="mt-1 font-mono-num text-lg font-semibold text-[#5A645E]">
                  {formatINR(reports.profitSummary.estimatedCogs)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#5A645E]">Gross profit</p>
                <p className="mt-1 font-mono-num text-lg font-semibold text-[#1A3A2F]">
                  {formatINR(reports.profitSummary.grossProfit)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#5A645E]">Operating expenses</p>
                <p className="mt-1 font-mono-num text-lg font-semibold text-[#B91C1C]">
                  {formatINR(reports.profitSummary.expenses)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#5A645E]">Estimated net profit</p>
                <p
                  className={`mt-1 font-mono-num text-lg font-semibold ${
                    reports.profitSummary.netProfit >= 0 ? 'text-[#1F6B45]' : 'text-[#B91C1C]'
                  }`}
                >
                  {formatINR(reports.profitSummary.netProfit)}
                </p>
              </div>
            </div>
          </section>

          {/* Chart */}
          <section className="bg-white border border-[#E2E0D8] rounded-xl p-5">
            <h3 className="font-display text-base font-semibold text-[#1E2421] mb-4">
              Daily sales vs expenses
            </h3>
            <div className="h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={reports.dailyBreakdown}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#ECE9E1" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#5A645E' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#5A645E' }} />
                  <Tooltip formatter={(val: unknown) => formatINR(Number(val))} />
                  <Bar dataKey="sales" name="Sales" fill="#1A3A2F" radius={[3, 3, 0, 0]} maxBarSize={28} />
                  <Bar dataKey="expenses" name="Expenses" fill="#9BB3A4" radius={[3, 3, 0, 0]} maxBarSize={28} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Payment method & Expense category breakdowns */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <section className="bg-white border border-[#E2E0D8] rounded-xl p-5">
              <h3 className="font-display text-base font-semibold text-[#1E2421] mb-3">
                Sales by payment method
              </h3>
              {reports.salesByPaymentMethod.length === 0 ? (
                <p className="text-sm text-[#5A645E]">No sales in this period.</p>
              ) : (
                <div className="divide-y divide-[#EFECE4]">
                  {reports.salesByPaymentMethod.map((row) => (
                    <div key={row.method} className="py-2.5 flex justify-between text-sm">
                      <span className="font-medium text-[#1E2421]">{row.method}</span>
                      <span className="font-mono-num font-semibold text-[#1A3A2F]">
                        {formatINR(row.total)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
            <section className="bg-white border border-[#E2E0D8] rounded-xl p-5">
              <h3 className="font-display text-base font-semibold text-[#1E2421] mb-3">
                Expenses by category
              </h3>
              {reports.expensesByCategory.length === 0 ? (
                <p className="text-sm text-[#5A645E]">No expenses in this period.</p>
              ) : (
                <div className="divide-y divide-[#EFECE4]">
                  {reports.expensesByCategory.map((row) => (
                    <div key={row.category} className="py-2.5 flex justify-between text-sm">
                      <span className="font-medium text-[#1E2421]">{row.category}</span>
                      <span className="font-mono-num font-semibold text-[#B91C1C]">
                        {formatINR(row.total)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      ) : tab === 'credit' ? (
        <section className="bg-white border border-[#E2E0D8] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#EFECE4] flex justify-between items-center">
            <h3 className="font-display text-base font-semibold text-[#1E2421]">
              Customer credit report
            </h3>
            <span className="font-mono-num text-sm font-semibold text-[#B45309]">
              Total due: {formatINR(reports.creditReport.totalOutstanding)}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#F7F6F1] text-left text-xs text-[#5A645E] border-b border-[#E2E0D8]">
                <tr>
                  <th className="px-5 py-2.5">Customer</th>
                  <th className="px-5 py-2.5">Phone</th>
                  <th className="px-5 py-2.5 text-right">Credit limit</th>
                  <th className="px-5 py-2.5 text-right">Outstanding</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE4]">
                {reports.creditReport.customers.map((c) => (
                  <tr key={c.id}>
                    <td className="px-5 py-3 font-medium">{c.name}</td>
                    <td className="px-5 py-3 text-xs text-[#5A645E]">{c.phone || '—'}</td>
                    <td className="px-5 py-3 text-right font-mono-num text-[#5A645E]">
                      {formatINR(c.creditLimit)}
                    </td>
                    <td
                      className={`px-5 py-3 text-right font-mono-num font-semibold ${
                        c.currentBalance > 0 ? 'text-[#B45309]' : 'text-[#1F6B45]'
                      }`}
                    >
                      {formatINR(c.currentBalance)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : tab === 'inventory' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-[#E2E0D8] rounded-xl p-4">
              <p className="text-xs text-[#5A645E]">Total products</p>
              <p className="mt-1 font-mono-num text-xl font-semibold">
                {reports.inventoryReport.totalSkus}
              </p>
            </div>
            <div className="bg-white border border-[#E2E0D8] rounded-xl p-4">
              <p className="text-xs text-[#5A645E]">Purchase stock value</p>
              <p className="mt-1 font-mono-num text-xl font-semibold">
                {formatINR(reports.inventoryReport.totalPurchaseValue)}
              </p>
            </div>
            <div className="bg-white border border-[#E2E0D8] rounded-xl p-4">
              <p className="text-xs text-[#5A645E]">Estimated retail value</p>
              <p className="mt-1 font-mono-num text-xl font-semibold text-[#1A3A2F]">
                {formatINR(reports.inventoryReport.totalRetailValue)}
              </p>
            </div>
          </div>
          <section className="bg-white border border-[#E2E0D8] rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#F7F6F1] text-left text-xs text-[#5A645E] border-b border-[#E2E0D8]">
                <tr>
                  <th className="px-5 py-2.5">Product</th>
                  <th className="px-5 py-2.5 text-right">Stock</th>
                  <th className="px-5 py-2.5 text-right">Min level</th>
                  <th className="px-5 py-2.5 text-right">Stock value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE4]">
                {reports.inventoryReport.products.map((p) => (
                  <tr key={p.id}>
                    <td className="px-5 py-3">
                      <span className="font-medium">{p.name}</span>
                      <span className="ml-2 text-xs text-[#5A645E]">{p.category}</span>
                    </td>
                    <td
                      className={`px-5 py-3 text-right font-mono-num font-medium ${
                        p.isLowStock ? 'text-[#B45309]' : 'text-[#1E2421]'
                      }`}
                    >
                      {p.stockQuantity} {p.unit}
                    </td>
                    <td className="px-5 py-3 text-right font-mono-num text-[#5A645E]">
                      {p.minStockLevel} {p.unit}
                    </td>
                    <td className="px-5 py-3 text-right font-mono-num font-semibold">
                      {formatINR(p.stockValue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      ) : (
        <section className="bg-white border border-[#E2E0D8] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#EFECE4] flex flex-wrap justify-between gap-2">
            <h3 className="font-display text-base font-semibold text-[#1E2421]">
              Supplier payment report
            </h3>
            <span className="text-xs text-[#5A645E]">
              Purchased {formatINR(reports.supplierReport.totalPurchased)} · Paid{' '}
              {formatINR(reports.supplierReport.totalPaid)} · Pending{' '}
              <strong className="text-[#1E2421]">
                {formatINR(reports.supplierReport.totalPending)}
              </strong>
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#F7F6F1] text-left text-xs text-[#5A645E] border-b border-[#E2E0D8]">
                <tr>
                  <th className="px-5 py-2.5">Supplier</th>
                  <th className="px-5 py-2.5 text-right">Total billed</th>
                  <th className="px-5 py-2.5 text-right">Total paid</th>
                  <th className="px-5 py-2.5 text-right">Pending balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE4]">
                {reports.supplierReport.suppliers.map((s) => (
                  <tr key={s.id}>
                    <td className="px-5 py-3 font-medium">
                      {s.name}
                      <span className="ml-2 text-xs text-[#5A645E]">{s.category}</span>
                    </td>
                    <td className="px-5 py-3 text-right font-mono-num">
                      {formatINR(s.totalPurchased)}
                    </td>
                    <td className="px-5 py-3 text-right font-mono-num text-[#1F6B45]">
                      {formatINR(s.totalPaid)}
                    </td>
                    <td className="px-5 py-3 text-right font-mono-num font-semibold">
                      {formatINR(s.pendingBalance)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
