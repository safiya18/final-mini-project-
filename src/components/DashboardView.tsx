import { ArrowRight, Mic, Plus } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatDate, formatINR } from '../lib/api.ts';
import { DASHBOARD_COPY } from '../lib/i18n.ts';
import type { DashboardSummary, LanguageCode, NavSection } from '../lib/types.ts';

interface DashboardViewProps {
  data: DashboardSummary | null;
  loading: boolean;
  error: string;
  language: LanguageCode;
  isDemoShop: boolean;
  onNavigate: (section: NavSection) => void;
  onRetry: () => void;
}

export default function DashboardView({
  data,
  loading,
  error,
  language,
  isDemoShop,
  onNavigate,
  onRetry,
}: DashboardViewProps) {
  const copy = DASHBOARD_COPY[language];

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-white border border-[#E2E0D8] rounded-xl" />
          ))}
        </div>
        <div className="h-72 bg-white border border-[#E2E0D8] rounded-xl" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-white border border-[#E2E0D8] rounded-xl p-8 text-center">
        <p className="text-sm text-[#991B1B]">{error || 'Unable to load dashboard summary.'}</p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 px-4 py-2 text-sm font-medium bg-[#1A3A2F] text-white rounded-lg"
        >
          Try again
        </button>
      </div>
    );
  }

  const { kpis, dailyTrend, lowStockItems, recentActivity, topCreditCustomers } = data;
  const hasAnyRecords =
    kpis.todaySales > 0 ||
    kpis.monthSales > 0 ||
    kpis.totalProducts > 0 ||
    recentActivity.length > 0;

  return (
    <div className="space-y-6">
      {/* Header action row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-[#5A645E]">
            {formatDate(data.today)}
            {isDemoShop ? ' · Demo shop dataset' : ''}
          </p>
          <h2 className="font-display text-2xl font-semibold text-[#1E2421] mt-0.5">
            Shop overview
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('assistant')}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#1A3A2F] hover:bg-[#132B23] text-white rounded-lg transition-colors whitespace-nowrap"
          >
            <Mic className="w-4 h-4" />
            <span>{copy.askAssistant}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('sales')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium bg-white hover:bg-[#F2F0E9] border border-[#D8D5CC] text-[#1E2421] rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add sale</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('expenses')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium bg-white hover:bg-[#F2F0E9] border border-[#D8D5CC] text-[#1E2421] rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add expense</span>
          </button>
        </div>
      </div>

      {/* Primary KPI row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('sales')}
          className="text-left bg-white border border-[#E2E0D8] hover:border-[#BFC9C2] rounded-xl p-5 transition-colors"
        >
          <p className="text-xs font-medium text-[#5A645E]">{copy.todaySales}</p>
          <p className="mt-2 font-mono-num text-2xl font-semibold text-[#1A3A2F]">
            {formatINR(kpis.todaySales)}
          </p>
          <p className="mt-1.5 text-xs text-[#5A645E]">
            {kpis.todaySalesCount} bill{kpis.todaySalesCount === 1 ? '' : 's'} · Month {formatINR(kpis.monthSales)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('expenses')}
          className="text-left bg-white border border-[#E2E0D8] hover:border-[#BFC9C2] rounded-xl p-5 transition-colors"
        >
          <p className="text-xs font-medium text-[#5A645E]">{copy.todayExpenses}</p>
          <p className="mt-2 font-mono-num text-2xl font-semibold text-[#1E2421]">
            {formatINR(kpis.todayExpenses)}
          </p>
          <p className="mt-1.5 text-xs text-[#5A645E]">
            {kpis.todayExpensesCount} entr{kpis.todayExpensesCount === 1 ? 'y' : 'ies'} · Month {formatINR(kpis.monthExpenses)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('customers')}
          className="text-left bg-white border border-[#E2E0D8] hover:border-[#BFC9C2] rounded-xl p-5 transition-colors"
        >
          <p className="text-xs font-medium text-[#5A645E]">{copy.pendingCredit}</p>
          <p className="mt-2 font-mono-num text-2xl font-semibold text-[#1E2421]">
            {formatINR(kpis.pendingCustomerCredit)}
          </p>
          <p className="mt-1.5 text-xs text-[#5A645E]">
            {kpis.customersWithBalance} customer{kpis.customersWithBalance === 1 ? '' : 's'} with balance
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="text-left bg-white border border-[#E2E0D8] hover:border-[#BFC9C2] rounded-xl p-5 transition-colors"
        >
          <p className="text-xs font-medium text-[#5A645E]">{copy.lowStockAlerts}</p>
          <p
            className={`mt-2 font-mono-num text-2xl font-semibold ${
              kpis.lowStockCount > 0 ? 'text-[#B45309]' : 'text-[#1F6B45]'
            }`}
          >
            {kpis.lowStockCount}
          </p>
          <p className="mt-1.5 text-xs text-[#5A645E]">
            Out of {kpis.totalProducts} products tracked
          </p>
        </button>
      </div>

      {/* Secondary summary strip */}
      <div className="bg-white border border-[#E2E0D8] rounded-xl px-5 py-4 grid grid-cols-1 sm:grid-cols-3 gap-4 divide-y sm:divide-y-0 sm:divide-x divide-[#ECE9E1]">
        <div className="sm:pr-4">
          <p className="text-xs text-[#5A645E]">{copy.inventoryValue}</p>
          <p className="mt-1 font-mono-num text-lg font-semibold text-[#1E2421]">
            {formatINR(kpis.inventoryValue)}
          </p>
        </div>
        <div className="pt-3 sm:pt-0 sm:px-4">
          <p className="text-xs text-[#5A645E]">{copy.supplierPending}</p>
          <p className="mt-1 font-mono-num text-lg font-semibold text-[#1E2421]">
            {formatINR(kpis.pendingSupplierBalance)}
          </p>
        </div>
        <div className="pt-3 sm:pt-0 sm:pl-4">
          <p className="text-xs text-[#5A645E]">This month net (Sales minus Expenses)</p>
          <p
            className={`mt-1 font-mono-num text-lg font-semibold ${
              kpis.monthSales - kpis.monthExpenses >= 0 ? 'text-[#1F6B45]' : 'text-[#B91C1C]'
            }`}
          >
            {formatINR(kpis.monthSales - kpis.monthExpenses)}
          </p>
        </div>
      </div>

      {!hasAnyRecords ? (
        <div className="bg-white border border-[#E2E0D8] rounded-xl p-10 text-center">
          <h3 className="font-display text-lg font-semibold text-[#1E2421]">
            Your ledger is ready
          </h3>
          <p className="mt-1.5 text-sm text-[#5A645E] max-w-md mx-auto">
            Add your first product or sale, speak a command to Dukaan Dost, or load sample demo
            data from Settings to explore all modules.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('assistant')}
              className="px-4 py-2 text-sm font-medium bg-[#1A3A2F] text-white rounded-lg"
            >
              Open AI Assistant
            </button>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="px-4 py-2 text-sm font-medium bg-white border border-[#D8D5CC] text-[#1E2421] rounded-lg"
            >
              Open Settings
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* 7-day trend chart */}
          <section className="lg:col-span-2 bg-white border border-[#E2E0D8] rounded-xl p-5">
            <div className="flex items-center justify-between gap-4 mb-4">
              <div>
                <h3 className="font-display text-base font-semibold text-[#1E2421]">
                  Sales & expenses (last 7 days)
                </h3>
                <p className="text-xs text-[#5A645E]">Calculated from stored daily records</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#1A3A2F] hover:underline whitespace-nowrap"
              >
                <span>View reports</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="h-[250px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyTrend} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#ECE9E1" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#5A645E' }}
                    axisLine={{ stroke: '#E2E0D8' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#5A645E' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `₹${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`}
                  />
                  <Tooltip
                    formatter={(val: unknown) => formatINR(Number(val))}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E2E0D8',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="sales" name="Sales" fill="#1A3A2F" radius={[4, 4, 0, 0]} maxBarSize={32} />
                  <Bar dataKey="expenses" name="Expenses" fill="#9BB3A4" radius={[4, 4, 0, 0]} maxBarSize={32} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Low-stock alerts & pending credit */}
          <section className="bg-white border border-[#E2E0D8] rounded-xl p-5 flex flex-col justify-between gap-6">
            <div>
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3 className="font-display text-base font-semibold text-[#1E2421]">
                  Low-stock alerts
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('inventory')}
                  className="text-xs font-medium text-[#1A3A2F] hover:underline"
                >
                  Restock
                </button>
              </div>
              {lowStockItems.length === 0 ? (
                <p className="text-sm text-[#5A645E] py-3">
                  All products are above minimum stock levels.
                </p>
              ) : (
                <div className="divide-y divide-[#EFECE4]">
                  {lowStockItems.map((item) => (
                    <div key={item.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#1E2421] truncate">{item.name}</p>
                        <p className="text-xs text-[#5A645E]">
                          Min {item.minStockLevel} {item.unit}
                        </p>
                      </div>
                      <span className="font-mono-num text-xs font-semibold text-[#B45309] shrink-0">
                        {item.stockQuantity} {item.unit} left
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-[#ECE9E1]">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3 className="font-display text-base font-semibold text-[#1E2421]">
                  Pending credit
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('customers')}
                  className="text-xs font-medium text-[#1A3A2F] hover:underline"
                >
                  Collect
                </button>
              </div>
              {topCreditCustomers.length === 0 ? (
                <p className="text-sm text-[#5A645E] py-2">No pending customer dues.</p>
              ) : (
                <div className="divide-y divide-[#EFECE4]">
                  {topCreditCustomers.map((c) => (
                    <div key={c.id} className="py-2 flex items-center justify-between gap-3">
                      <span className="text-sm text-[#1E2421] truncate">{c.name}</span>
                      <span className="font-mono-num text-sm font-medium text-[#1E2421] shrink-0">
                        {formatINR(c.currentBalance)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* Recent transactions ledger */}
      {recentActivity.length > 0 && (
        <section className="bg-white border border-[#E2E0D8] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#EFECE4] flex items-center justify-between gap-4">
            <h3 className="font-display text-base font-semibold text-[#1E2421]">
              {copy.recentTransactions}
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="text-xs font-medium text-[#1A3A2F] hover:underline"
            >
              View all sales
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#F7F6F1] text-left text-xs font-medium text-[#5A645E] border-b border-[#E2E0D8]">
                  <th className="px-5 py-2.5">Entry</th>
                  <th className="px-5 py-2.5">Type & Details</th>
                  <th className="px-5 py-2.5">Date</th>
                  <th className="px-5 py-2.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE4]">
                {recentActivity.map((row) => (
                  <tr key={row.id} className="hover:bg-[#FAFAF7]">
                    <td className="px-5 py-3 font-medium text-[#1E2421]">
                      {row.title}
                      {row.isDemo ? (
                        <span className="ml-2 text-[11px] font-medium text-[#B45309]">DEMO</span>
                      ) : null}
                    </td>
                    <td className="px-5 py-3 text-xs text-[#5A645E]">
                      {row.kind === 'sale' ? 'Sale' : row.kind === 'expense' ? 'Expense' : 'Repayment'}
                      {' · '}
                      {row.subtitle}
                    </td>
                    <td className="px-5 py-3 text-xs text-[#5A645E] whitespace-nowrap">
                      {formatDate(row.date)}
                    </td>
                    <td
                      className={`px-5 py-3 text-right font-mono-num font-medium whitespace-nowrap ${
                        row.kind === 'expense' ? 'text-[#B91C1C]' : 'text-[#1F6B45]'
                      }`}
                    >
                      {row.kind === 'expense' ? '−' : '+'}
                      {formatINR(row.amount)}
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
