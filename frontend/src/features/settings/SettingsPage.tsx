import { Building2, Receipt, Save } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiClient, extractErrorMessage } from '../../api/client';
import { useAuthStore } from '../../stores/authStore';
import { useToastStore } from '../../stores/toastStore';
import type { ApiEnvelope, User } from '../../types';

export function SettingsPage() {
  const { user, activeCashSession, updateUser } = useAuthStore();
  const pushToast = useToastStore((s) => s.pushToast);

  const [name, setName] = useState('');
  const [legalName, setLegalName] = useState('');
  const [rfc, setRfc] = useState('');
  const [branchName, setBranchName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [defaultTaxRate, setDefaultTaxRate] = useState('16');
  const [ticketHeader, setTicketHeader] = useState('');
  const [ticketFooter, setTicketFooter] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) return;
    setName(user.tenant.name ?? '');
    setLegalName(user.tenant.legal_name ?? '');
    setRfc(user.tenant.rfc ?? '');
    setBranchName(user.branch.name ?? '');
    setAddress(user.tenant.address ?? '');
    setPhone(user.tenant.phone ?? '');
    setDefaultTaxRate(String(user.tenant.default_tax_rate ?? 16));
    setTicketHeader(user.tenant.ticket_header ?? '');
    setTicketFooter(user.tenant.ticket_footer ?? '');
  }, [user]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { data } = await apiClient.put<ApiEnvelope<{ user: User }>>('/settings/business', {
        name,
        legal_name: legalName || null,
        rfc: rfc || null,
        branch_name: branchName,
        address: address || null,
        phone: phone || null,
        default_tax_rate: Number(defaultTaxRate || 0),
        ticket_header: ticketHeader || null,
        ticket_footer: ticketFooter || null,
      });
      updateUser(data.data.user, activeCashSession);
      pushToast('Datos del negocio y formato de ticket actualizados.', 'success');
    } catch (err) {
      pushToast(extractErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Configuración del Negocio y Ticket</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Personaliza la identidad fiscal de tu comercio, la sucursal principal y las leyendas del ticket térmico.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSave}
          className="lg:col-span-8 bg-white border border-slate-200/90 rounded-2xl p-6 shadow-2xs space-y-5"
        >
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
            <Building2 className="w-5 h-5 text-indigo-600" />
            <h2 className="font-bold text-base text-slate-900">Identidad Comercial y Fiscal</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Nombre Comercial *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Ferretería y Materiales San José"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Nombre de Sucursal *
              </label>
              <input
                type="text"
                required
                value={branchName}
                onChange={(e) => setBranchName(e.target.value)}
                placeholder="Ej. Matriz Centro"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Razón Social (Opcional)
              </label>
              <input
                type="text"
                value={legalName}
                onChange={(e) => setLegalName(e.target.value)}
                placeholder="Persona Física o Moral"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">RFC</label>
              <input
                type="text"
                value={rfc}
                onChange={(e) => setRfc(e.target.value)}
                placeholder="XAXX010101000"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono uppercase"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Dirección en Ticket
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Calle, Número, Colonia y Ciudad"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">Teléfono</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="55-0000-0000"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                IVA Predeterminado (%)
              </label>
              <select
                value={defaultTaxRate}
                onChange={(e) => setDefaultTaxRate(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white font-semibold"
              >
                <option value="16">16% (Tasa General)</option>
                <option value="8">8% (Región Fronteriza)</option>
                <option value="0">0% (Tasa Cero)</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Encabezado del Ticket
              </label>
              <input
                type="text"
                value={ticketHeader}
                onChange={(e) => setTicketHeader(e.target.value)}
                placeholder="Mensaje superior del comprobante"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
              Pie de Ticket / Políticas de Garantía o Devolución
            </label>
            <input
              type="text"
              value={ticketFooter}
              onChange={(e) => setTicketFooter(e.target.value)}
              placeholder="Ej. Gracias por su compra. Cambios únicamente con ticket dentro de 7 días."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm flex items-center gap-2 shadow-sm cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Guardando...' : 'Guardar Configuración'}
            </button>
          </div>
        </form>

        {/* Vista previa en vivo del encabezado de ticket */}
        <div className="lg:col-span-4 bg-white border border-slate-200/90 rounded-2xl p-6 shadow-2xs space-y-4">
          <div className="flex items-center gap-2 text-slate-800">
            <Receipt className="w-4 h-4 text-indigo-600" />
            <h3 className="font-bold text-sm">Vista Previa de Ticket Térmico</h3>
          </div>
          <div className="p-5 bg-slate-100 rounded-xl flex justify-center">
            <div className="w-full max-w-[260px] bg-white border border-slate-300 p-4 font-mono text-[11px] text-black shadow-xs space-y-2">
              <div className="text-center border-b border-dashed border-black pb-2 space-y-0.5">
                <p className="font-bold text-xs uppercase">{name || 'MI NEGOCIO'}</p>
                {legalName && <p className="text-[10px]">{legalName}</p>}
                {rfc && <p className="text-[10px]">RFC: {rfc.toUpperCase()}</p>}
                {address && <p className="text-[10px]">{address}</p>}
                {phone && <p className="text-[10px]">Tel: {phone}</p>}
                {ticketHeader && <p className="pt-1 text-[10px]">{ticketHeader}</p>}
              </div>
              <div className="text-[10px] border-b border-dashed border-black pb-2 space-y-0.5">
                <div className="flex justify-between">
                  <span>SUCURSAL:</span>
                  <span>{branchName || 'Principal'}</span>
                </div>
                <div className="flex justify-between font-bold pt-1">
                  <span>TOTAL MXN:</span>
                  <span>$0.00</span>
                </div>
              </div>
              <p className="text-center text-[10px] pt-1">{ticketFooter || 'Gracias por su compra.'}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
