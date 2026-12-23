import { Fragment, useEffect, useState, type FormEvent } from 'react';
import { ChevronDown, ChevronUp, Plus, Search, Trash2 } from 'lucide-react';
import { apiFetch, formatDate, formatINR, todayIST } from '../lib/api.ts';
import type { CustomerRecord, ProductRecord, SaleRecord } from '../lib/types.ts';

interface SalesViewProps {
  onDataChanged: () => void;
}

interface CartLine {
  productId: number | null;
  productName: string;
  quantity: number;
  unitPrice: number;
}

export default function SalesView({ onDataChanged }: SalesViewProps) {
  const [sales, setSales] = useState<SaleRecord[]>([]);
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Filters
  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(null);

  // Add Sale Form
  const [showForm, setShowForm] = useState(false);
  const [saleMode, setSaleMode] = useState<'items' | 'quick'>('items');
  const [selectedProdId, setSelectedProdId] = useState('');
  const [lineQty, setLineQty] = useState('1');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [quickAmount, setQuickAmount] = useState('');
  const [discount, setDiscount] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'upi' | 'card' | 'credit'>('cash');
  const [customerId, setCustomerId] = useState('');
  const [saleDate, setSaleDate] = useState(todayIST());
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  async function loadAll() {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('q', search.trim());
      if (methodFilter !== 'all') qs.set('method', methodFilter);
      if (dateFrom) qs.set('dateFrom', dateFrom);
      if (dateTo) qs.set('dateTo', dateTo);

      const [sRes, pRes, cRes] = await Promise.all([
        apiFetch<{ sales: SaleRecord[] }>(`/api/sales?${qs.toString()}`),
        apiFetch<{ products: ProductRecord[] }>('/api/products'),
        apiFetch<{ customers: CustomerRecord[] }>('/api/customers'),
      ]);
      setSales(sRes.sales);
      setProducts(pRes.products);
      setCustomers(cRes.customers);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load sales.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, [methodFilter, dateFrom, dateTo]);

  function addCartItem() {
    const prod = products.find((p) => String(p.id) === selectedProdId);
    const qty = Number(lineQty);
    if (!prod || !Number.isFinite(qty) || qty <= 0) return;
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.productId === prod.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + qty };
        return next;
      }
      return [
        ...prev,
        {
          productId: prod.id,
          productName: prod.name,
          quantity: qty,
          unitPrice: prod.sellingPrice,
        },
      ];
    });
    setSelectedProdId('');
    setLineQty('1');
  }

  const cartSubtotal = cart.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
  const discNum = Math.max(0, Number(discount) || 0);
  const effectiveTotal =
    saleMode === 'items' ? Math.max(0, cartSubtotal - discNum) : Math.max(0, (Number(quickAmount) || 0) - discNum);

  async function handleSaveSale(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSaving(true);
    try {
      const body =
        saleMode === 'items'
          ? {
              items: cart,
              discount: discNum,
              paymentMethod,
              customerId: customerId ? Number(customerId) : null,
              saleDate,
              notes,
            }
          : {
              quickAmount: Number(quickAmount),
              discount: discNum,
              paymentMethod,
              customerId: customerId ? Number(customerId) : null,
              saleDate,
              notes: notes || 'Quick counter sale',
            };

      await apiFetch('/api/sales', { method: 'POST', body: JSON.stringify(body) });
      setSuccess('Sale saved. Inventory and credit balance updated automatically.');
      setCart([]);
      setQuickAmount('');
      setDiscount('0');
      setNotes('');
      setCustomerId('');
      setShowForm(false);
      await loadAll();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save sale.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteSale(id: number) {
    setError('');
    setSuccess('');
    try {
      await apiFetch(`/api/sales/${id}`, { method: 'DELETE' });
      setSuccess('Sale removed and associated stock restored.');
      await loadAll();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete sale.');
    }
  }

  const filteredTotal = sales.reduce((sum, s) => sum + s.totalAmount, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#1E2421]">Sales management</h2>
          <p className="text-sm text-[#5A645E]">
            Showing {sales.length} bill{sales.length === 1 ? '' : 's'} · Total{' '}
            <span className="font-mono-num font-medium text-[#1E2421]">{formatINR(filteredTotal)}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-[#1A3A2F] hover:bg-[#132B23] text-white rounded-lg transition-colors self-start"
        >
          <Plus className="w-4 h-4" />
          <span>{showForm ? 'Close form' : 'Record new sale'}</span>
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

      {showForm && (
        <form
          onSubmit={handleSaveSale}
          className="bg-white border border-[#E2E0D8] rounded-xl p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#EFECE4]">
            <h3 className="font-display text-base font-semibold text-[#1E2421]">New sale bill</h3>
            <div className="flex items-center bg-[#EFEDE6] p-0.5 rounded-lg">
              <button
                type="button"
                onClick={() => setSaleMode('items')}
                className={`px-3 py-1 text-xs font-medium rounded-md ${
                  saleMode === 'items' ? 'bg-white text-[#1E2421]' : 'text-[#5A645E]'
                }`}
              >
                Select products
              </button>
              <button
                type="button"
                onClick={() => setSaleMode('quick')}
                className={`px-3 py-1 text-xs font-medium rounded-md ${
                  saleMode === 'quick' ? 'bg-white text-[#1E2421]' : 'text-[#5A645E]'
                }`}
              >
                Quick total
              </button>
            </div>
          </div>

          {saleMode === 'items' ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <select
                  value={selectedProdId}
                  onChange={(e) => setSelectedProdId(e.target.value)}
                  className="sm:col-span-2 px-3 py-2 text-sm bg-white border border-[#D8D5CC] rounded-lg"
                >
                  <option value="">Choose a product from inventory...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {formatINR(p.sellingPrice)} (Stock: {p.stockQuantity} {p.unit})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min="0.1"
                  step="any"
                  value={lineQty}
                  onChange={(e) => setLineQty(e.target.value)}
                  placeholder="Qty"
                  className="px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg font-mono-num"
                />
                <button
                  type="button"
                  onClick={addCartItem}
                  className="px-3 py-2 text-sm font-medium bg-[#EBF1EC] hover:bg-[#DFEAE1] text-[#1A3A2F] border border-[#CDDAD1] rounded-lg"
                >
                  Add item
                </button>
              </div>

              {cart.length > 0 && (
                <div className="border border-[#E2E0D8] rounded-lg overflow-hidden">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-[#F7F6F1] text-left text-xs text-[#5A645E]">
                        <th className="px-3 py-2">Product</th>
                        <th className="px-3 py-2 text-right">Qty</th>
                        <th className="px-3 py-2 text-right">Price</th>
                        <th className="px-3 py-2 text-right">Line total</th>
                        <th className="px-3 py-2" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFECE4]">
                      {cart.map((c, idx) => (
                        <tr key={c.productId ?? `${c.productName}-${idx}`}>
                          <td className="px-3 py-2 font-medium">{c.productName}</td>
                          <td className="px-3 py-2 text-right font-mono-num">{c.quantity}</td>
                          <td className="px-3 py-2 text-right font-mono-num">
                            {formatINR(c.unitPrice)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-num font-medium">
                            {formatINR(c.quantity * c.unitPrice)}
                          </td>
                          <td className="px-3 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => setCart((prev) => prev.filter((_, i) => i !== idx))}
                              className="text-xs text-[#991B1B] hover:underline"
                            >
                              Remove
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5A645E] mb-1">
                  Sale amount (₹)
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  step="0.01"
                  value={quickAmount}
                  onChange={(e) => setQuickAmount(e.target.value)}
                  placeholder="e.g. 2000"
                  className="w-full px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5A645E] mb-1">Description</label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Morning counter sales"
                  className="w-full px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2">
            <div>
              <label className="block text-xs font-medium text-[#5A645E] mb-1">Payment method</label>
              <select
                value={paymentMethod}
                onChange={(e) =>
                  setPaymentMethod(e.target.value as 'cash' | 'upi' | 'card' | 'credit')
                }
                className="w-full px-3 py-2 text-sm bg-white border border-[#D8D5CC] rounded-lg"
              >
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="card">Card</option>
                <option value="credit">Credit (Khata)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5A645E] mb-1">
                Customer {paymentMethod === 'credit' ? '(required)' : '(optional)'}
              </label>
              <select
                required={paymentMethod === 'credit'}
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#D8D5CC] rounded-lg"
              >
                <option value="">Walk-in customer</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} (Due {formatINR(c.currentBalance)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5A645E] mb-1">Discount (₹)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5A645E] mb-1">Date</label>
              <input
                type="date"
                value={saleDate}
                onChange={(e) => setSaleDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-[#EFECE4]">
            <div>
              <span className="text-xs text-[#5A645E]">Total payable</span>
              <p className="font-mono-num text-xl font-semibold text-[#1A3A2F]">
                {formatINR(effectiveTotal)}
              </p>
            </div>
            <button
              type="submit"
              disabled={saving || (saleMode === 'items' && cart.length === 0)}
              className="px-5 py-2.5 bg-[#1A3A2F] hover:bg-[#132B23] text-white text-sm font-medium rounded-lg disabled:opacity-50"
            >
              {saving ? 'Saving bill...' : 'Save sale'}
            </button>
          </div>
        </form>
      )}

      {/* Search & Filter Toolbar */}
      <div className="bg-white border border-[#E2E0D8] rounded-xl p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#6B746E] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void loadAll();
            }}
            placeholder="Search invoice or notes..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-[#F7F6F1] border border-[#D8D5CC] rounded-lg focus:outline-none focus:border-[#1A3A2F]"
          />
        </div>
        <select
          value={methodFilter}
          onChange={(e) => setMethodFilter(e.target.value)}
          className="px-3 py-2 text-sm bg-white border border-[#D8D5CC] rounded-lg"
        >
          <option value="all">All methods</option>
          <option value="cash">Cash</option>
          <option value="upi">UPI</option>
          <option value="card">Card</option>
          <option value="credit">Credit</option>
        </select>
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          aria-label="From date"
          className="px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg"
        />
        <input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          aria-label="To date"
          className="px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg"
        />
        <button
          type="button"
          onClick={() => void loadAll()}
          className="px-3.5 py-2 text-sm font-medium bg-[#F7F6F1] hover:bg-[#EFEDE6] border border-[#D8D5CC] rounded-lg"
        >
          Filter
        </button>
      </div>

      {/* Sales Table */}
      <div className="bg-white border border-[#E2E0D8] rounded-xl overflow-hidden">
        {loading ? (
          <p className="p-6 text-sm text-[#5A645E]">Loading sales history...</p>
        ) : sales.length === 0 ? (
          <p className="p-8 text-sm text-center text-[#5A645E]">
            No sales found matching your filters. Record a sale above or via Dukaan Dost Assistant.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#F7F6F1] text-left text-xs font-medium text-[#5A645E] border-b border-[#E2E0D8]">
                  <th className="px-5 py-2.5">Invoice</th>
                  <th className="px-5 py-2.5">Date</th>
                  <th className="px-5 py-2.5">Payment & Customer</th>
                  <th className="px-5 py-2.5">Source</th>
                  <th className="px-5 py-2.5 text-right">Amount</th>
                  <th className="px-5 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE4]">
                {sales.map((sale) => (
                  <Fragment key={sale.id}>
                    <tr className="hover:bg-[#FAFAF7]">
                      <td className="px-5 py-3">
                        <span className="font-mono-num text-xs font-medium text-[#1E2421]">
                          {sale.invoiceNumber}
                        </span>
                        {sale.isDemo && (
                          <span className="ml-2 text-[11px] font-medium text-[#B45309]">DEMO</span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-xs text-[#5A645E] whitespace-nowrap">
                        {formatDate(sale.saleDate)}
                      </td>
                      <td className="px-5 py-3 text-xs text-[#1E2421]">
                        {sale.paymentMethod.toUpperCase()}
                        {sale.customerName ? ` · ${sale.customerName}` : ' · Walk-in'}
                      </td>
                      <td className="px-5 py-3 text-xs text-[#5A645E]">
                        {sale.source === 'ai_assistant'
                          ? 'AI Assistant'
                          : sale.source === 'payment_sync'
                            ? 'Payment Sync'
                            : 'Manual'}
                      </td>
                      <td className="px-5 py-3 text-right font-mono-num font-semibold text-[#1A3A2F] whitespace-nowrap">
                        {formatINR(sale.totalAmount)}
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setExpandedId(expandedId === sale.id ? null : sale.id)}
                          className="p-1.5 text-[#5A645E] hover:text-[#1E2421]"
                          title="View items"
                        >
                          {expandedId === sale.id ? (
                            <ChevronUp className="w-4 h-4" />
                          ) : (
                            <ChevronDown className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSale(sale.id)}
                          className="p-1.5 text-[#5A645E] hover:text-[#991B1B]"
                          title="Delete sale and restore stock"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                    {expandedId === sale.id && (
                      <tr key={`${sale.id}-details`} className="bg-[#FBFAF7]">
                        <td colSpan={6} className="px-5 py-3 text-xs text-[#424B46]">
                          <div className="space-y-1">
                            {sale.items.map((item) => (
                              <div key={item.id} className="flex justify-between gap-4">
                                <span>
                                  {item.productName} × {item.quantity} @ {formatINR(item.unitPrice)}
                                </span>
                                <span className="font-mono-num">{formatINR(item.lineTotal)}</span>
                              </div>
                            ))}
                            {sale.notes && (
                              <p className="pt-1 text-[#5A645E]">Note: {sale.notes}</p>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
