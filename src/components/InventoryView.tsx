import { useEffect, useState, type FormEvent } from 'react';
import { History, Plus, Search } from 'lucide-react';
import { apiFetch, formatDate, formatINR } from '../lib/api.ts';
import type { ProductRecord } from '../lib/types.ts';

interface InventoryViewProps {
  onDataChanged: () => void;
}

interface MovementRecord {
  id: number;
  movementType: string;
  quantityChange: number;
  quantityBefore: number;
  quantityAfter: number;
  notes: string;
  createdAt: string;
}

export default function InventoryView({ onDataChanged }: InventoryViewProps) {
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Add Product Form
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [category, setCategory] = useState('Grains & Staples');
  const [unit, setUnit] = useState('kg');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [stockQuantity, setStockQuantity] = useState('');
  const [minStockLevel, setMinStockLevel] = useState('5');
  const [saving, setSaving] = useState(false);

  // Stock update drawer
  const [activeProduct, setActiveProduct] = useState<ProductRecord | null>(null);
  const [movementType, setMovementType] = useState<'purchase' | 'adjustment' | 'return'>('purchase');
  const [qtyChange, setQtyChange] = useState('');
  const [unitCost, setUnitCost] = useState('');
  const [moveNotes, setMoveNotes] = useState('');
  const [movements, setMovements] = useState<MovementRecord[]>([]);

  async function loadProducts() {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('q', search.trim());
      if (lowOnly) qs.set('lowStock', 'true');
      const data = await apiFetch<{ products: ProductRecord[] }>(`/api/products?${qs.toString()}`);
      setProducts(data.products);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load inventory.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadProducts();
  }, [lowOnly]);

  async function openStockPanel(prod: ProductRecord) {
    setActiveProduct(prod);
    setQtyChange('');
    setUnitCost(String(prod.purchasePrice));
    setMoveNotes('');
    try {
      const data = await apiFetch<{ movements: MovementRecord[] }>(
        `/api/products/${prod.id}/movements`,
      );
      setMovements(data.movements);
    } catch {
      setMovements([]);
    }
  }

  async function handleAddProduct(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await apiFetch('/api/products', {
        method: 'POST',
        body: JSON.stringify({
          name,
          sku,
          category,
          unit,
          purchasePrice: Number(purchasePrice),
          sellingPrice: Number(sellingPrice),
          stockQuantity: Number(stockQuantity),
          minStockLevel: Number(minStockLevel),
        }),
      });
      setName('');
      setSku('');
      setPurchasePrice('');
      setSellingPrice('');
      setStockQuantity('');
      setShowAdd(false);
      setSuccess('Product added to inventory.');
      await loadProducts();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add product.');
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdateStock(e: FormEvent) {
    e.preventDefault();
    if (!activeProduct) return;
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const delta = Number(qtyChange);
      const data = await apiFetch<{ product: ProductRecord }>(
        `/api/products/${activeProduct.id}/stock`,
        {
          method: 'POST',
          body: JSON.stringify({
            movementType,
            quantityChange: delta,
            unitCost: Number(unitCost) || undefined,
            notes: moveNotes,
          }),
        },
      );
      setSuccess(`Updated stock for ${data.product.name} to ${data.product.stockQuantity} ${data.product.unit}.`);
      setActiveProduct(data.product);
      setQtyChange('');
      setMoveNotes('');
      const mv = await apiFetch<{ movements: MovementRecord[] }>(
        `/api/products/${data.product.id}/movements`,
      );
      setMovements(mv.movements);
      await loadProducts();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update stock.');
    } finally {
      setSaving(false);
    }
  }

  const lowCount = products.filter((p) => p.isLowStock).length;
  const totalValue = products.reduce((sum, p) => sum + p.stockQuantity * p.purchasePrice, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#1E2421]">
            Inventory management
          </h2>
          <p className="text-sm text-[#5A645E]">
            {products.length} products · Stock value{' '}
            <span className="font-mono-num font-medium text-[#1E2421]">{formatINR(totalValue)}</span>
            {' · '}
            <span className={lowCount > 0 ? 'text-[#B45309] font-medium' : ''}>
              {lowCount} low-stock
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-[#1A3A2F] hover:bg-[#132B23] text-white rounded-lg self-start"
        >
          <Plus className="w-4 h-4" />
          <span>{showAdd ? 'Close form' : 'Add product'}</span>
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
        <form onSubmit={handleAddProduct} className="bg-white border border-[#E2E0D8] rounded-xl p-5 space-y-4">
          <h3 className="font-display text-base font-semibold text-[#1E2421]">Add new product</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs text-[#5A645E] mb-1">Product name</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Mysore Sandal Soap (150 g)"
                className="w-full px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-[#5A645E] mb-1">Category</label>
              <input
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Groceries"
                className="w-full px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-[#5A645E] mb-1">Unit</label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#D8D5CC] rounded-lg"
              >
                <option value="kg">kg</option>
                <option value="bag">bag</option>
                <option value="pack">pack</option>
                <option value="pcs">pcs</option>
                <option value="litre">litre</option>
                <option value="pouch">pouch</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#5A645E] mb-1">Purchase price (₹)</label>
              <input
                type="number"
                required
                min="0"
                step="0.01"
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs text-[#5A645E] mb-1">Selling price (₹)</label>
              <input
                type="number"
                required
                min="0"
                step="0.01"
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs text-[#5A645E] mb-1">Opening stock qty</label>
              <input
                type="number"
                required
                min="0"
                step="any"
                value={stockQuantity}
                onChange={(e) => setStockQuantity(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs text-[#5A645E] mb-1">Minimum alert level</label>
              <input
                type="number"
                required
                min="0"
                step="any"
                value={minStockLevel}
                onChange={(e) => setMinStockLevel(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg font-mono-num"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 bg-[#1A3A2F] text-white text-sm font-medium rounded-lg disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save product'}
            </button>
          </div>
        </form>
      )}

      {/* Search & Filter */}
      <div className="bg-white border border-[#E2E0D8] rounded-xl p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#6B746E] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void loadProducts();
            }}
            placeholder="Search product name or SKU..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-[#F7F6F1] border border-[#D8D5CC] rounded-lg"
          />
        </div>
        <div className="flex items-center bg-[#EFEDE6] p-0.5 rounded-lg">
          <button
            type="button"
            onClick={() => setLowOnly(false)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              !lowOnly ? 'bg-white text-[#1E2421]' : 'text-[#5A645E]'
            }`}
          >
            All products
          </button>
          <button
            type="button"
            onClick={() => setLowOnly(true)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              lowOnly ? 'bg-white text-[#B45309]' : 'text-[#5A645E]'
            }`}
          >
            Low stock only
          </button>
        </div>
        <button
          type="button"
          onClick={() => void loadProducts()}
          className="px-3.5 py-2 text-sm font-medium bg-[#F7F6F1] border border-[#D8D5CC] rounded-lg"
        >
          Search
        </button>
      </div>

      {/* Product Table */}
      <div className="bg-white border border-[#E2E0D8] rounded-xl overflow-hidden">
        {loading ? (
          <p className="p-6 text-sm text-[#5A645E]">Loading inventory...</p>
        ) : products.length === 0 ? (
          <p className="p-8 text-sm text-center text-[#5A645E]">No products found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#F7F6F1] text-left text-xs font-medium text-[#5A645E] border-b border-[#E2E0D8]">
                  <th className="px-5 py-2.5">Product</th>
                  <th className="px-5 py-2.5 text-right">Purchase</th>
                  <th className="px-5 py-2.5 text-right">Selling</th>
                  <th className="px-5 py-2.5 text-right">Available</th>
                  <th className="px-5 py-2.5">Status</th>
                  <th className="px-5 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE4]">
                {products.map((p) => (
                  <tr key={p.id} className="hover:bg-[#FAFAF7]">
                    <td className="px-5 py-3">
                      <p className="font-medium text-[#1E2421]">
                        {p.name}
                        {p.isDemo && (
                          <span className="ml-2 text-[10px] font-medium text-[#B45309]">DEMO</span>
                        )}
                      </p>
                      <p className="text-xs text-[#5A645E]">
                        {p.category}
                        {p.sku ? ` · ${p.sku}` : ''}
                      </p>
                    </td>
                    <td className="px-5 py-3 text-right font-mono-num text-[#5A645E]">
                      {formatINR(p.purchasePrice)}
                    </td>
                    <td className="px-5 py-3 text-right font-mono-num font-medium text-[#1E2421]">
                      {formatINR(p.sellingPrice)}
                    </td>
                    <td className="px-5 py-3 text-right font-mono-num font-semibold text-[#1E2421]">
                      {p.stockQuantity} {p.unit}
                    </td>
                    <td className="px-5 py-3 text-xs font-medium">
                      {p.isLowStock ? (
                        <span className="text-[#B45309]">Low stock (min {p.minStockLevel})</span>
                      ) : (
                        <span className="text-[#1F6B45]">In stock</span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openStockPanel(p)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-[#F7F6F1] hover:bg-[#EBF1EC] border border-[#D8D5CC] rounded-md text-[#1A3A2F]"
                      >
                        <History className="w-3.5 h-3.5" />
                        <span>Update stock</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Stock Adjustment Panel */}
      {activeProduct && (
        <section className="bg-white border border-[#CDDAD1] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-4 border-b border-[#EFECE4] pb-3">
            <div>
              <h3 className="font-display text-base font-semibold text-[#1E2421]">
                Update stock · {activeProduct.name}
              </h3>
              <p className="text-xs text-[#5A645E]">
                Current quantity: {activeProduct.stockQuantity} {activeProduct.unit} · Min level:{' '}
                {activeProduct.minStockLevel} {activeProduct.unit}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveProduct(null)}
              className="text-xs font-medium text-[#5A645E] hover:text-[#1E2421]"
            >
              Close
            </button>
          </div>

          <form onSubmit={handleUpdateStock} className="grid grid-cols-1 sm:grid-cols-5 gap-3">
            <select
              value={movementType}
              onChange={(e) =>
                setMovementType(e.target.value as 'purchase' | 'adjustment' | 'return')
              }
              className="px-3 py-2 text-sm bg-white border border-[#D8D5CC] rounded-lg"
            >
              <option value="purchase">Purchase / Restock (+)</option>
              <option value="return">Customer return (+)</option>
              <option value="adjustment">Adjustment (+ or −)</option>
            </select>
            <input
              type="number"
              required
              step="any"
              value={qtyChange}
              onChange={(e) => setQtyChange(e.target.value)}
              placeholder="Qty change (e.g. 10 or -2)"
              className="px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg font-mono-num"
            />
            <input
              type="number"
              min="0"
              step="0.01"
              value={unitCost}
              onChange={(e) => setUnitCost(e.target.value)}
              placeholder="Unit cost ₹"
              className="px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg font-mono-num"
            />
            <input
              value={moveNotes}
              onChange={(e) => setMoveNotes(e.target.value)}
              placeholder="Note (e.g. Restock bill #12)"
              className="px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg"
            />
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 bg-[#1A3A2F] text-white text-sm font-medium rounded-lg disabled:opacity-60"
            >
              Apply
            </button>
          </form>

          {movements.length > 0 && (
            <div className="pt-2">
              <h4 className="text-xs font-semibold text-[#5A645E] mb-2">Recent stock movements</h4>
              <div className="overflow-x-auto border border-[#EFECE4] rounded-lg">
                <table className="w-full text-xs">
                  <thead className="bg-[#F7F6F1] text-left text-[#5A645E]">
                    <tr>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2 text-right">Change</th>
                      <th className="px-3 py-2 text-right">After</th>
                      <th className="px-3 py-2">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE4]">
                    {movements.slice(0, 8).map((m) => (
                      <tr key={m.id}>
                        <td className="px-3 py-2 text-[#5A645E] whitespace-nowrap">
                          {formatDate(m.createdAt)}
                        </td>
                        <td className="px-3 py-2 capitalize">{m.movementType}</td>
                        <td
                          className={`px-3 py-2 text-right font-mono-num ${
                            m.quantityChange >= 0 ? 'text-[#1F6B45]' : 'text-[#B91C1C]'
                          }`}
                        >
                          {m.quantityChange > 0 ? `+${m.quantityChange}` : m.quantityChange}
                        </td>
                        <td className="px-3 py-2 text-right font-mono-num">{m.quantityAfter}</td>
                        <td className="px-3 py-2 text-[#5A645E]">{m.notes}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
