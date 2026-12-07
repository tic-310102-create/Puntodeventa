import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Printer, Search } from 'lucide-react';
import { useState } from 'react';
import { apiClient, extractErrorMessage } from '../../api/client';
import { ThermalTicketModal } from '../../components/print/ThermalTicketModal';
import { useAuthStore } from '../../stores/authStore';
import { useToastStore } from '../../stores/toastStore';
import type { ApiEnvelope, Sale } from '../../types';
import { formatCurrency, formatDateTime } from '../../utils/format';

export function SalesHistoryPage() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const [cancellingSale, setCancellingSale] = useState<Sale | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [busy, setBusy] = useState(false);

  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.pushToast);
  const { hasPermission, setActiveCashSession } = useAuthStore();

  const { data, isLoading } = useQuery({
    queryKey: ['sales-history', search, statusFilter],
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<Sale[]>>('/sales', {
        params: { search, status: statusFilter, per_page: 50 },
      });
      return res.data;
    },
  });

  const handleOpenTicket = async (saleId: number) => {
    try {
      const res = await apiClient.get<ApiEnvelope<Sale>>(`/sales/${saleId}`);
      setSelectedSale(res.data.data);
    } catch (err) {
      pushToast(extractErrorMessage(err), 'error');
    }
  };

  const handleCancelSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancellingSale || !cancelReason.trim()) return;
    setBusy(true);
    try {
      await apiClient.post(`/sales/${cancellingSale.id}/cancel`, {
        reason: cancelReason.trim(),
      });
      pushToast(`Venta ${cancellingSale.folio} cancelada y stock devuelto al Kardex.`, 'success');
      setCancellingSale(null);
      setCancelReason('');
      queryClient.invalidateQueries({ queryKey: ['sales-history'] });
      queryClient.invalidateQueries({ queryKey: ['pos-products'] });
      apiClient.get('/cash-sessions/status').then((res) => {
        setActiveCashSession(res.data.data.active_session);
      });
    } catch (err) {
      pushToast(extractErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const sales = data?.data ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Historial de Ventas y Reimpresión</h1>
          <p className="text-sm text-slate-500">Consulta folios cobrados, reimprime tickets térmicos o cancela con reversa de Kardex</p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por folio (ej. V-000001) o nombre de cliente..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-300 text-sm"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white font-medium"
        >
          <option value="all">Todos los estados</option>
          <option value="completed">Completadas</option>
          <option value="cancelled">Canceladas</option>
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500 font-bold">
              <tr>
                <th className="px-4 py-3">Folio</th>
                <th className="px-4 py-3">Fecha y Hora</th>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Cajero</th>
                <th className="px-4 py-3">Pago</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    Cargando historial...
                  </td>
                </tr>
              ) : sales.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    No se encontraron ventas con esos filtros.
                  </td>
                </tr>
              ) : (
                sales.map((sale) => (
                  <tr key={sale.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono font-bold text-indigo-700">{sale.folio}</td>
                    <td className="px-4 py-3 text-slate-600">{formatDateTime(sale.sold_at)}</td>
                    <td className="px-4 py-3 font-medium text-slate-800">{sale.customer?.name}</td>
                    <td className="px-4 py-3 text-slate-600">{sale.user?.name}</td>
                    <td className="px-4 py-3 text-xs uppercase font-semibold text-slate-600">
                      {sale.payments?.map((p) => p.payment_method).join(' + ')}
                    </td>
                    <td className="px-4 py-3 text-right font-extrabold text-slate-900">
                      {formatCurrency(sale.total)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                          sale.status === 'completed'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {sale.status === 'completed' ? 'Completada' : 'Cancelada'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenTicket(sale.id)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" /> Ticket
                        </button>
                        {sale.status === 'completed' && hasPermission('pos.cancel_sale') && (
                          <button
                            type="button"
                            onClick={() => {
                              setCancellingSale(sale);
                              setCancelReason('');
                            }}
                            className="px-2.5 py-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Ban className="w-3.5 h-3.5" /> Cancelar
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Cancelación */}
      {cancellingSale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <form
            onSubmit={handleCancelSale}
            className="bg-white rounded-2xl p-6 w-full max-w-md shadow-2xl space-y-4"
          >
            <h3 className="font-bold text-lg text-slate-900">Cancelar Venta {cancellingSale.folio}</h3>
            <p className="text-xs text-slate-600">
              Esta acción devolverá automáticamente todas las existencias vendidas al inventario de la sucursal y
              registrará la entrada por cancelación en el Kardex.
            </p>
            <div>
              <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Motivo de Cancelación</label>
              <input
                type="text"
                required
                minLength={3}
                autoFocus
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Ej. Error de captura en método de pago / devolución inmediata"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancellingSale(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold"
              >
                Volver
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-bold cursor-pointer"
              >
                {busy ? 'Cancelando...' : 'Confirmar Cancelación'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ThermalTicketModal sale={selectedSale} onClose={() => setSelectedSale(null)} />
    </div>
  );
}
