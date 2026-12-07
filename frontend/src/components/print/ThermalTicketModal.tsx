import { CheckCircle2, Printer, Receipt, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { PaymentMethod, Sale } from '../../types';
import { formatCurrency, formatDateTime, formatQuantity } from '../../utils/format';

interface ThermalTicketModalProps {
  sale: Sale | null;
  onClose: () => void;
}

const METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Efectivo',
  card: 'Tarjeta',
  transfer: 'Transferencia',
  credit: 'Crédito Cliente',
};

export function ThermalTicketModal({ sale, onClose }: ThermalTicketModalProps) {
  const [paperSize, setPaperSize] = useState<'80mm' | '58mm'>('80mm');

  useEffect(() => {
    if (!sale) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sale, onClose]);

  if (!sale) return null;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden my-auto">
        {/* Cabecera del modal (no se imprime) */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-400" />
            <div>
              <h3 className="font-bold text-sm">Comprobante de Venta {sale.folio}</h3>
              <p className="text-xs text-slate-400">Formato térmico listo para impresión</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex rounded-lg bg-slate-800 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setPaperSize('58mm')}
                className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                  paperSize === '58mm' ? 'bg-indigo-600 text-white' : 'text-slate-300'
                }`}
              >
                58mm
              </button>
              <button
                type="button"
                onClick={() => setPaperSize('80mm')}
                className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                  paperSize === '80mm' ? 'bg-indigo-600 text-white' : 'text-slate-300'
                }`}
              >
                80mm
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Vista previa del ticket térmico */}
        <div className="p-6 bg-slate-100 max-h-[68vh] overflow-y-auto flex justify-center">
          <div
            id="printable-ticket"
            style={{ width: paperSize === '58mm' ? '58mm' : '80mm' }}
            className="bg-white text-black font-mono text-[11px] leading-snug p-4 shadow-md border border-slate-200"
          >
            <div className="text-center border-b border-dashed border-black pb-2 mb-2">
              <p className="font-bold text-sm uppercase">{sale.tenant?.name ?? 'PUNTO DE VENTA'}</p>
              {sale.tenant?.legal_name && <p className="text-[10px]">{sale.tenant.legal_name}</p>}
              {sale.tenant?.rfc && <p className="text-[10px]">RFC: {sale.tenant.rfc}</p>}
              {sale.branch?.address && <p className="text-[10px]">{sale.branch.address}</p>}
              {sale.branch?.phone && <p className="text-[10px]">Tel: {sale.branch.phone}</p>}
              {sale.tenant?.ticket_header && <p className="mt-1 text-[10px]">{sale.tenant.ticket_header}</p>}
            </div>

            <div className="border-b border-dashed border-black pb-2 mb-2 space-y-0.5 text-[10px]">
              <div className="flex justify-between">
                <span>FOLIO:</span>
                <span className="font-bold">{sale.folio}</span>
              </div>
              <div className="flex justify-between">
                <span>FECHA:</span>
                <span>{formatDateTime(sale.sold_at)}</span>
              </div>
              <div className="flex justify-between">
                <span>SUCURSAL:</span>
                <span>{sale.branch?.name ?? 'Matriz'}</span>
              </div>
              <div className="flex justify-between">
                <span>CAJERO:</span>
                <span className="truncate max-w-[130px]">{sale.user?.name ?? '—'}</span>
              </div>
              <div className="flex justify-between">
                <span>CLIENTE:</span>
                <span className="truncate max-w-[130px]">{sale.customer?.name ?? 'Público en General'}</span>
              </div>
              {sale.status === 'cancelled' && (
                <div className="mt-1 py-0.5 text-center font-bold border border-black uppercase">
                  *** TICKET CANCELADO ***
                </div>
              )}
            </div>

            {/* Partidas */}
            <div className="border-b border-dashed border-black pb-2 mb-2 space-y-1.5">
              <div className="flex justify-between font-bold text-[10px]">
                <span>CANT / DESCRIPCIÓN</span>
                <span>IMPORTE</span>
              </div>
              {sale.items?.map((item) => (
                <div key={item.id} className="text-[10px]">
                  <div className="font-semibold truncate">{item.product_name}</div>
                  <div className="flex justify-between">
                    <span>
                      {formatQuantity(item.quantity, true)} {item.unit_code} x {formatCurrency(item.unit_price)}
                      {item.discount_amount > 0 ? ` (-${formatCurrency(item.discount_amount)})` : ''}
                    </span>
                    <span className="font-bold">{formatCurrency(item.total)}</span>
                  </div>
                  {item.applied_tier_name && (
                    <div className="text-[9px] italic">* Precio {item.applied_tier_name}</div>
                  )}
                </div>
              ))}
            </div>

            {/* Totales */}
            <div className="border-b border-dashed border-black pb-2 mb-2 space-y-0.5 text-[11px]">
              <div className="flex justify-between">
                <span>SUBTOTAL:</span>
                <span>{formatCurrency(sale.subtotal)}</span>
              </div>
              {sale.discount_total > 0 && (
                <div className="flex justify-between">
                  <span>DESCUENTO:</span>
                  <span>-{formatCurrency(sale.discount_total)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>IVA DESGLOSADO:</span>
                <span>{formatCurrency(sale.tax_total)}</span>
              </div>
              <div className="flex justify-between font-bold text-sm pt-1">
                <span>TOTAL MXN:</span>
                <span>{formatCurrency(sale.total)}</span>
              </div>
            </div>

            {/* Pagos */}
            <div className="border-b border-dashed border-black pb-2 mb-2 space-y-0.5 text-[10px]">
              <p className="font-bold">FORMA DE PAGO:</p>
              {sale.payments?.map((pay, i) => (
                <div key={i}>
                  <div className="flex justify-between">
                    <span>
                      {METHOD_LABELS[pay.payment_method]}
                      {pay.reference ? ` (${pay.reference})` : ''}:
                    </span>
                    <span>
                      {pay.payment_method === 'cash' && pay.amount_tendered
                        ? formatCurrency(pay.amount_tendered)
                        : formatCurrency(pay.amount)}
                    </span>
                  </div>
                  {pay.payment_method === 'cash' && pay.change_given > 0 && (
                    <div className="flex justify-between font-bold">
                      <span>CAMBIO ENTREGADO:</span>
                      <span>{formatCurrency(pay.change_given)}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="text-center text-[10px] pt-1 space-y-1">
              <p>{sale.tenant?.ticket_footer ?? '¡Gracias por su compra!'}</p>
              <p className="text-[9px]">Sistema Kobra POS</p>
            </div>
          </div>
        </div>

        {/* Acciones del modal */}
        <div className="px-5 py-4 bg-white border-t border-slate-200 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-semibold text-sm hover:bg-slate-50 cursor-pointer"
          >
            Cerrar (ESC)
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm flex items-center gap-2 shadow-md cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Imprimir Ticket ({paperSize})
          </button>
        </div>
      </div>
    </div>
  );
}

export { Receipt };
