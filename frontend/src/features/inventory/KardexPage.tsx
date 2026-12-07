import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDownRight, ArrowUpRight, PlusCircle, Search, X } from 'lucide-react';
import { useState } from 'react';
import { apiClient, extractErrorMessage } from '../../api/client';
import { useAuthStore } from '../../stores/authStore';
import { useToastStore } from '../../stores/toastStore';
import type { ApiEnvelope, InventoryMovement, InventoryMovementType, Product } from '../../types';
import { formatCurrency, formatDateTime, formatQuantity } from '../../utils/format';

const MOVEMENT_BADGES: Record<InventoryMovementType, { label: string; style: string; sign: '+' | '-' }> = {
  initial: { label: 'Inventario Inicial', style: 'bg-slate-100 text-slate-800', sign: '+' },
  purchase: { label: 'Compra Proveedor', style: 'bg-emerald-100 text-emerald-800', sign: '+' },
  sale: { label: 'Venta POS', style: 'bg-indigo-100 text-indigo-800', sign: '-' },
  sale_cancel: { label: 'Cancelación Venta', style: 'bg-cyan-100 text-cyan-800', sign: '+' },
  adjustment_in: { label: 'Ajuste Entrada', style: 'bg-teal-100 text-teal-800', sign: '+' },
  adjustment_out: { label: 'Ajuste Salida', style: 'bg-amber-100 text-amber-900', sign: '-' },
  waste: { label: 'Merma / Daño', style: 'bg-rose-100 text-rose-800', sign: '-' },
};

export function KardexPage() {
  const [search, setSearch] = useState('');
  const [movementType, setMovementType] = useState('');
  const [adjustModalOpen, setAdjustModalOpen] = useState(false);
  const [productId, setProductId] = useState('');
  const [adjType, setAdjType] = useState<'adjustment_in' | 'adjustment_out' | 'waste'>('adjustment_in');
  const [adjQty, setAdjQty] = useState('');
  const [adjNotes, setAdjNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.pushToast);
  const canAdjust = useAuthStore((s) => s.hasPermission('inventory.adjust'));

  const { data: kardexRes, isLoading } = useQuery({
    queryKey: ['kardex-list', search, movementType],
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<InventoryMovement[]>>('/inventory/kardex', {
        params: {
          search: search || undefined,
          movement_type: movementType || undefined,
          per_page: 60,
        },
      });
      return res.data;
    },
  });

  const { data: productsList } = useQuery({
    queryKey: ['pos-products'],
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<Product[]>>('/products', { params: { per_page: 200 } });
      return res.data.data;
    },
  });

  const handleCreateAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productId || Number(adjQty) <= 0) return;
    setSaving(true);
    try {
      await apiClient.post('/inventory/adjustments', {
        product_id: Number(productId),
        movement_type: adjType,
        quantity: Number(adjQty),
        notes: adjNotes.trim(),
      });
      pushToast('Ajuste aplicado y trazado en el Kardex.', 'success');
      setAdjustModalOpen(false);
      setAdjQty('');
      setAdjNotes('');
      queryClient.invalidateQueries({ queryKey: ['kardex-list'] });
      queryClient.invalidateQueries({ queryKey: ['pos-products'] });
      queryClient.invalidateQueries({ queryKey: ['catalog-products'] });
    } catch (err) {
      pushToast(extractErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const movements = kardexRes?.data ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Kardex Auditable de Inventario</h1>
          <p className="text-sm text-slate-500">
            Trazabilidad completa e inmutable de entradas, ventas, compras, ajustes manuales y mermas
          </p>
        </div>
        {canAdjust && (
          <button
            type="button"
            onClick={() => {
              if (!productId && productsList && productsList.length > 0) {
                setProductId(String(productsList[0].id));
              }
              setAdjustModalOpen(true);
            }}
            className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm flex items-center gap-2 shadow-sm cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" /> Registrar Ajuste / Merma
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar por producto, código de barras, SKU, folio (ej. V-000001) o nota..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-300 text-sm"
          />
        </div>
        <select
          value={movementType}
          onChange={(e) => setMovementType(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white font-medium"
        >
          <option value="">Todos los tipos de movimiento</option>
          <option value="sale">Ventas POS</option>
          <option value="purchase">Compras a Proveedor</option>
          <option value="adjustment_in">Ajustes de Entrada</option>
          <option value="adjustment_out">Ajustes de Salida</option>
          <option value="waste">Mermas / Daños</option>
          <option value="sale_cancel">Cancelaciones de Venta</option>
          <option value="initial">Inventario Inicial</option>
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500 font-bold">
              <tr>
                <th className="px-4 py-3">Fecha</th>
                <th className="px-4 py-3">Tipo</th>
                <th className="px-4 py-3">Producto</th>
                <th className="px-4 py-3 text-right">Movimiento</th>
                <th className="px-4 py-3 text-right">Stock Ant.</th>
                <th className="px-4 py-3 text-right">Stock Nuevo</th>
                <th className="px-4 py-3 text-right">Costo Unit.</th>
                <th className="px-4 py-3">Referencia / Usuario</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    Consultando bitácora Kardex...
                  </td>
                </tr>
              ) : movements.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    Sin movimientos registrados para los filtros actuales.
                  </td>
                </tr>
              ) : (
                movements.map((m) => {
                  const meta = MOVEMENT_BADGES[m.movement_type] ?? {
                    label: m.movement_type,
                    style: 'bg-slate-100 text-slate-700',
                    sign: '+',
                  };
                  const isPositive = m.new_stock >= m.previous_stock;
                  return (
                    <tr key={m.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                        {formatDateTime(m.created_at)}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${meta.style}`}>
                          {meta.label}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{m.product?.name}</div>
                        <div className="text-xs font-mono text-slate-400">{m.product?.sku}</div>
                      </td>
                      <td className="px-4 py-3 text-right font-bold">
                        <span
                          className={`inline-flex items-center gap-0.5 ${
                            isPositive ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {isPositive ? (
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          ) : (
                            <ArrowDownRight className="w-3.5 h-3.5" />
                          )}
                          {isPositive ? '+' : '-'}
                          {formatQuantity(m.quantity, true)} {m.product?.unit?.code}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right text-slate-500">{formatQuantity(m.previous_stock, true)}</td>
                      <td className="px-4 py-3 text-right font-extrabold text-slate-900">
                        {formatQuantity(m.new_stock, true)}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-600">{formatCurrency(m.unit_cost)}</td>
                      <td className="px-4 py-3 text-xs">
                        <div className="font-mono font-bold text-indigo-700">{m.reference_folio ?? '—'}</div>
                        <div className="text-slate-500 truncate max-w-[220px]">
                          {m.user?.name} {m.notes ? `• ${m.notes}` : ''}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Ajuste Manual / Merma */}
      {adjustModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <form
            onSubmit={handleCreateAdjustment}
            className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden"
          >
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="font-bold text-lg">Registrar Ajuste Manual o Merma</h3>
              <button type="button" onClick={() => setAdjustModalOpen(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Producto *</label>
                <select
                  required
                  value={productId}
                  onChange={(e) => setProductId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  {productsList?.map((p) => (
                    <option key={p.id} value={p.id}>
                      [{p.sku}] {p.name} — Actual: {p.stock} {p.unit?.code}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Tipo de Movimiento *</label>
                  <select
                    value={adjType}
                    onChange={(e) => setAdjType(e.target.value as 'adjustment_in' | 'adjustment_out' | 'waste')}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white font-semibold"
                  >
                    <option value="adjustment_in">Entrada Manual (+)</option>
                    <option value="adjustment_out">Salida por Ajuste (-)</option>
                    <option value="waste">Merma / Caducidad (-)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Cantidad *</label>
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    required
                    value={adjQty}
                    onChange={(e) => setAdjQty(e.target.value)}
                    placeholder="Ej. 2"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Motivo / Justificación Auditable *
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={adjNotes}
                  onChange={(e) => setAdjNotes(e.target.value)}
                  placeholder="Ej. Conteo cíclico físico / Envase roto en anaquel"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdjustModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold cursor-pointer"
              >
                {saving ? 'Guardando...' : 'Aplicar al Inventario'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
