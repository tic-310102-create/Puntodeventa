import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  Receipt,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiClient } from '../../api/client';
import type { ApiEnvelope, DashboardData, PaymentMethod } from '../../types';
import { formatCurrency, formatQuantity } from '../../utils/format';

const PAY_LABELS: Record<PaymentMethod, string> = {
  cash: 'Efectivo',
  card: 'Tarjeta',
  transfer: 'Transferencia',
  credit: 'Crédito',
};

export function DashboardPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['dashboard-summary'],
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<DashboardData>>('/dashboard/summary');
      return res.data.data;
    },
  });

  if (isLoading || !data) {
    return (
      <div className="py-16 text-center text-slate-500 text-sm">
        Calculando indicadores financieros y de inventario...
      </div>
    );
  }

  const maxDaily = Math.max(1, ...data.daily_trend.map((d) => d.total));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Dashboard Ejecutivo y Reportes</h1>
          <p className="text-sm text-slate-500">
            Desempeño comercial del día, utilidad bruta sobre costo congelado, top ventas y alertas críticas
          </p>
        </div>
        <Link
          to="/pos"
          className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold inline-flex items-center gap-2 self-start"
        >
          Ir al Punto de Venta <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      {/* KPIs Principales */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase text-slate-500">Ventas del Día</span>
            <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
              <Banknote className="w-5 h-5" />
            </div>
          </div>
          <p className="text-3xl font-extrabold text-slate-900 mt-2">
            {formatCurrency(data.kpis.today_sales_total)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Acumulado mes: <strong>{formatCurrency(data.kpis.month_sales_total)}</strong>
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase text-slate-500">Utilidad Estimada Hoy</span>
            <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
          <p className="text-3xl font-extrabold text-emerald-700 mt-2">
            {formatCurrency(data.kpis.today_estimated_profit)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Margen neto s/impuestos: <strong>{data.kpis.today_margin_percent}%</strong>
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase text-slate-500">Ticket Promedio</span>
            <div className="p-2 rounded-xl bg-cyan-50 text-cyan-600">
              <Receipt className="w-5 h-5" />
            </div>
          </div>
          <p className="text-3xl font-extrabold text-slate-900 mt-2">
            {formatCurrency(data.kpis.today_average_ticket)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            <strong>{data.kpis.today_tickets_count}</strong> tickets completados hoy
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase text-slate-500">Alertas Bajo Stock</span>
            <div className="p-2 rounded-xl bg-amber-50 text-amber-600">
              <AlertTriangle className="w-5 h-5" />
            </div>
          </div>
          <p className="text-3xl font-extrabold text-amber-700 mt-2">{data.kpis.low_stock_count}</p>
          <p className="text-xs text-slate-500 mt-1">Productos en o debajo del mínimo</p>
        </div>
      </div>

      {/* Tendencia 7 días + Desglose de pagos */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <h2 className="font-bold text-base text-slate-900 mb-4">Tendencia de Ventas (Últimos 7 Días)</h2>
          <div className="grid grid-cols-7 gap-2 items-end h-44 pt-4">
            {data.daily_trend.map((day) => {
              const heightPct = Math.max(6, Math.round((day.total / maxDaily) * 100));
              const shortDate = day.date.slice(5);
              return (
                <div key={day.date} className="flex flex-col items-center gap-2 h-full justify-end">
                  <span className="text-[10px] font-bold text-slate-600">
                    {day.total > 0 ? formatCurrency(day.total) : '—'}
                  </span>
                  <div className="w-full max-w-[42px] bg-slate-100 rounded-t-lg h-28 flex items-end overflow-hidden">
                    <div
                      style={{ height: `${heightPct}%` }}
                      className="w-full bg-indigo-600 rounded-t-lg transition-all"
                    />
                  </div>
                  <span className="text-[11px] font-mono text-slate-500">{shortDate}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-col justify-between">
          <div>
            <h2 className="font-bold text-base text-slate-900 mb-4">Métodos de Pago Hoy</h2>
            {data.payment_breakdown.length === 0 ? (
              <p className="text-sm text-slate-400 py-8 text-center">Sin cobros registrados hoy.</p>
            ) : (
              <div className="space-y-3">
                {data.payment_breakdown.map((b) => (
                  <div
                    key={b.payment_method}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between"
                  >
                    <span className="text-sm font-semibold text-slate-700">
                      {PAY_LABELS[b.payment_method] ?? b.payment_method}
                    </span>
                    <span className="font-extrabold text-slate-900">{formatCurrency(b.total)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Top Productos + Alertas de Reabastecimiento */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-500" />
            <h2 className="font-bold text-base text-slate-900">Productos Más Vendidos (30 días)</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 font-bold">
                <tr>
                  <th className="px-4 py-2.5">Producto</th>
                  <th className="px-4 py-2.5 text-right">Cant.</th>
                  <th className="px-4 py-2.5 text-right">Ventas</th>
                  <th className="px-4 py-2.5 text-right">Utilidad</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.top_products.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-10 text-center text-slate-400 text-xs">
                      Aún no hay ventas registradas para calcular el ranking de productos.
                    </td>
                  </tr>
                ) : (
                  data.top_products.map((tp) => (
                    <tr key={tp.product_id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-slate-900">{tp.product_name}</div>
                        <div className="text-xs font-mono text-slate-400">{tp.product_sku}</div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                        {formatQuantity(tp.qty_sold, true)} {tp.unit_code}
                      </td>
                      <td className="px-4 py-2.5 text-right font-bold tabular-nums">{formatCurrency(tp.revenue)}</td>
                      <td className="px-4 py-2.5 text-right font-bold text-emerald-700 tabular-nums">
                        {formatCurrency(tp.profit)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-500" />
              <h2 className="font-bold text-base text-slate-900">Alertas de Reabastecimiento</h2>
            </div>
            <Link to="/compras" className="text-xs font-bold text-indigo-600 hover:underline">
              Registrar compra →
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 font-bold">
                <tr>
                  <th className="px-4 py-2.5">SKU / Producto</th>
                  <th className="px-4 py-2.5 text-right">Stock Actual</th>
                  <th className="px-4 py-2.5 text-right">Mínimo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.low_stock_products.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-4 py-8 text-center text-slate-400">
                      Todo el catálogo cuenta con stock óptimo.
                    </td>
                  </tr>
                ) : (
                  data.low_stock_products.map((lp) => (
                    <tr key={lp.id}>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-slate-900">{lp.name}</div>
                        <div className="text-xs font-mono text-slate-400">{lp.sku}</div>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-xs font-bold">
                          {formatQuantity(lp.stock, lp.unit?.allows_decimals)} {lp.unit?.code}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-600 font-medium">
                        {formatQuantity(lp.min_stock, lp.unit?.allows_decimals)} {lp.unit?.code}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
