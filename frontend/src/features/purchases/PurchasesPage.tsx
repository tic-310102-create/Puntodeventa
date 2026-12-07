import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PackagePlus, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { apiClient, extractErrorMessage } from '../../api/client';
import { useAuthStore } from '../../stores/authStore';
import { useToastStore } from '../../stores/toastStore';
import type { ApiEnvelope, Product, Purchase, Supplier } from '../../types';
import { formatCurrency, formatDateTime, roundMoney } from '../../utils/format';

interface DraftPurchaseLine {
  product: Product;
  quantity: string;
  unit_cost: string;
  new_sale_price: string;
}

export function PurchasesPage() {
  const [modalOpen, setModalOpen] = useState(false);
  const [supplierId, setSupplierId] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [selectedProductId, setSelectedProductId] = useState('');
  const [lines, setLines] = useState<DraftPurchaseLine[]>([]);
  const [saving, setSaving] = useState(false);

  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.pushToast);
  const canCreate = useAuthStore((s) => s.hasPermission('purchases.create'));

  const { data: purchasesRes, isLoading } = useQuery({
    queryKey: ['purchases-list'],
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<Purchase[]>>('/purchases');
      return res.data;
    },
  });

  const { data: suppliers = [] } = useQuery({
    queryKey: ['suppliers-list'],
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<Supplier[]>>('/suppliers');
      return res.data.data;
    },
  });

  const { data: products = [] } = useQuery({
    queryKey: ['pos-products'],
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<Product[]>>('/products', { params: { per_page: 200 } });
      return res.data.data;
    },
  });

  const handleAddLine = () => {
    const prod = products.find((p) => p.id === Number(selectedProductId));
    if (!prod) return;
    if (lines.some((l) => l.product.id === prod.id)) {
      pushToast('Este producto ya está en la orden de entrada.', 'info');
      return;
    }
    setLines([
      ...lines,
      {
        product: prod,
        quantity: '10',
        unit_cost: String(prod.cost_price),
        new_sale_price: String(prod.sale_price),
      },
    ]);
  };

  const draftTotal = lines.reduce((acc, l) => {
    const sub = roundMoney(Number(l.quantity || 0) * Number(l.unit_cost || 0));
    const tax = roundMoney(sub * (Number(l.product.tax_rate || 0) / 100));
    return roundMoney(acc + sub + tax);
  }, 0);

  const handleSavePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierId || lines.length === 0) {
      pushToast('Selecciona un proveedor y al menos un producto.', 'warning');
      return;
    }
    setSaving(true);
    try {
      await apiClient.post('/purchases', {
        supplier_id: Number(supplierId),
        invoice_number: invoiceNumber.trim() || null,
        notes: notes.trim() || null,
        items: lines.map((l) => ({
          product_id: l.product.id,
          quantity: Number(l.quantity),
          unit_cost: Number(l.unit_cost),
          new_sale_price: l.new_sale_price ? Number(l.new_sale_price) : null,
          tax_rate: l.product.tax_rate,
        })),
      });
      pushToast('Compra registrada: existencias, costos y Kardex actualizados.', 'success');
      setModalOpen(false);
      setLines([]);
      setInvoiceNumber('');
      setNotes('');
      queryClient.invalidateQueries({ queryKey: ['purchases-list'] });
      queryClient.invalidateQueries({ queryKey: ['pos-products'] });
      queryClient.invalidateQueries({ queryKey: ['catalog-products'] });
      queryClient.invalidateQueries({ queryKey: ['kardex-list'] });
    } catch (err) {
      pushToast(extractErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const purchases = purchasesRes?.data ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Compras y Recepción de Mercancía</h1>
          <p className="text-sm text-slate-500">
            Registra facturas de proveedor que incrementan el inventario y actualizan costos de forma transaccional
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => {
              if (!supplierId && suppliers.length > 0) setSupplierId(String(suppliers[0].id));
              if (!selectedProductId && products.length > 0) setSelectedProductId(String(products[0].id));
              setModalOpen(true);
            }}
            className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm flex items-center gap-2 shadow-sm cursor-pointer"
          >
            <PackagePlus className="w-4 h-4" /> Registrar Compra / Entrada
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500 font-bold">
              <tr>
                <th className="px-4 py-3">Folio</th>
                <th className="px-4 py-3">Fecha</th>
                <th className="px-4 py-3">Proveedor</th>
                <th className="px-4 py-3">Factura / Remisión</th>
                <th className="px-4 py-3">Capturó</th>
                <th className="px-4 py-3 text-right">Subtotal</th>
                <th className="px-4 py-3 text-right">IVA</th>
                <th className="px-4 py-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    Cargando compras...
                  </td>
                </tr>
              ) : purchases.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    Aún no se han registrado compras. Haz clic en "Registrar Compra / Entrada" para ingresar mercancía.
                  </td>
                </tr>
              ) : (
                purchases.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono font-bold text-indigo-700">{p.folio}</td>
                    <td className="px-4 py-3 text-slate-600">{formatDateTime(p.purchased_at)}</td>
                    <td className="px-4 py-3 font-semibold text-slate-900">{p.supplier?.name}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{p.invoice_number ?? 'S/F'}</td>
                    <td className="px-4 py-3 text-slate-600">{p.user?.name}</td>
                    <td className="px-4 py-3 text-right">{formatCurrency(p.subtotal)}</td>
                    <td className="px-4 py-3 text-right">{formatCurrency(p.tax_total)}</td>
                    <td className="px-4 py-3 text-right font-extrabold text-slate-900">{formatCurrency(p.total)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Captura de Compra */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 overflow-y-auto">
          <form
            onSubmit={handleSavePurchase}
            className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl overflow-hidden my-auto"
          >
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="font-bold text-lg">Nueva Recepción de Compra a Proveedor</h3>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Proveedor *</label>
                  <select
                    required
                    value={supplierId}
                    onChange={(e) => setSupplierId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white font-semibold"
                  >
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                    Folio Factura / Remisión
                  </label>
                  <input
                    type="text"
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    placeholder="Ej. FAC-90412"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Notas</label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Observaciones de entrega"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              {/* Selector para añadir partidas */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row gap-3">
                <select
                  value={selectedProductId}
                  onChange={(e) => setSelectedProductId(e.target.value)}
                  className="flex-1 px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      [{p.sku}] {p.name} — Costo actual: {formatCurrency(p.cost_price)} | Stock: {p.stock}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleAddLine}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" /> Agregar Partida
                </button>
              </div>

              {/* Tabla de partidas de la compra */}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100 uppercase text-slate-600 font-bold">
                    <tr>
                      <th className="px-3 py-2.5">Producto</th>
                      <th className="px-3 py-2.5 w-28">Cantidad</th>
                      <th className="px-3 py-2.5 w-32">Costo Compra ($)</th>
                      <th className="px-3 py-2.5 w-36">Nuevo P. Venta ($)</th>
                      <th className="px-3 py-2.5 text-right">Subtotal s/IVA</th>
                      <th className="px-3 py-2.5 w-10"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {lines.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                          Agrega productos para registrar su entrada al almacén.
                        </td>
                      </tr>
                    ) : (
                      lines.map((line, idx) => (
                        <tr key={line.product.id}>
                          <td className="px-3 py-2 font-semibold text-slate-900">
                            {line.product.name} ({line.product.unit?.code})
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="number"
                              step="0.001"
                              min="0.001"
                              required
                              value={line.quantity}
                              onChange={(e) => {
                                const copy = [...lines];
                                copy[idx] = { ...copy[idx], quantity: e.target.value };
                                setLines(copy);
                              }}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-bold"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="number"
                              step="0.0001"
                              min="0"
                              required
                              value={line.unit_cost}
                              onChange={(e) => {
                                const copy = [...lines];
                                copy[idx] = { ...copy[idx], unit_cost: e.target.value };
                                setLines(copy);
                              }}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-bold"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              value={line.new_sale_price}
                              onChange={(e) => {
                                const copy = [...lines];
                                copy[idx] = { ...copy[idx], new_sale_price: e.target.value };
                                setLines(copy);
                              }}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-indigo-300 font-bold text-indigo-700"
                            />
                          </td>
                          <td className="px-3 py-2 text-right font-bold">
                            {formatCurrency(Number(line.quantity || 0) * Number(line.unit_cost || 0))}
                          </td>
                          <td className="px-3 py-2 text-center">
                            <button
                              type="button"
                              onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                              className="text-rose-500 hover:text-rose-700 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
              <div className="text-sm">
                Total Estimado c/IVA: <strong className="text-lg text-slate-900">{formatCurrency(draftTotal)}</strong>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving || lines.length === 0}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-bold cursor-pointer"
                >
                  {saving ? 'Procesando...' : 'Confirmar Entrada a Inventario'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
