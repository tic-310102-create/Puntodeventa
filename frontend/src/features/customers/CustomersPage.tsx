import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit3, Plus, Search, ShieldAlert, X } from 'lucide-react';
import { useState } from 'react';
import { apiClient, extractErrorMessage } from '../../api/client';
import { useAuthStore } from '../../stores/authStore';
import { useToastStore } from '../../stores/toastStore';
import type { ApiEnvelope, Customer } from '../../types';
import { formatCurrency } from '../../utils/format';

export function CustomersPage() {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [name, setName] = useState('');
  const [rfc, setRfc] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [creditLimit, setCreditLimit] = useState('0');
  const [saving, setSaving] = useState(false);

  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.pushToast);
  const canManage = useAuthStore((s) => s.hasPermission('customers.manage'));

  const { data: customersRes, isLoading } = useQuery({
    queryKey: ['customers-page', search],
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<Customer[]>>('/customers', {
        params: { search: search || undefined, per_page: 100 },
      });
      return res.data;
    },
  });

  const openModal = (c?: Customer) => {
    setEditing(c ?? null);
    setName(c?.name ?? '');
    setRfc(c?.rfc ?? '');
    setPhone(c?.phone ?? '');
    setEmail(c?.email ?? '');
    setAddress(c?.address ?? '');
    setCreditLimit(String(c?.credit_limit ?? 0));
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        rfc: rfc.trim() || null,
        phone: phone.trim() || null,
        email: email.trim() || null,
        address: address.trim() || null,
        credit_limit: Number(creditLimit || 0),
      };
      if (editing) {
        await apiClient.put(`/customers/${editing.id}`, payload);
        pushToast('Cliente actualizado.', 'success');
      } else {
        await apiClient.post('/customers', payload);
        pushToast('Cliente registrado.', 'success');
      }
      setModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ['customers-page'] });
      queryClient.invalidateQueries({ queryKey: ['customers-list'] });
    } catch (err) {
      pushToast(extractErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const customers = customersRes?.data ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Catálogo de Clientes y Crédito Comercial</h1>
          <p className="text-sm text-slate-500">
            Incluye cliente mostrador genérico, datos fiscales RFC, historial acumulado y líneas de crédito
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => openModal()}
            className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Nuevo Cliente
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar cliente por nombre, código, teléfono o RFC..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-300 text-sm"
          />
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500 font-bold">
              <tr>
                <th className="px-4 py-3">Código</th>
                <th className="px-4 py-3">Cliente / RFC</th>
                <th className="px-4 py-3">Contacto</th>
                <th className="px-4 py-3 text-right">Compras</th>
                <th className="px-4 py-3 text-right">Límite Crédito</th>
                <th className="px-4 py-3 text-right">Saldo Deudor</th>
                {canManage && <th className="px-4 py-3 text-right">Editar</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    Cargando clientes...
                  </td>
                </tr>
              ) : (
                customers.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono font-bold text-xs text-indigo-700">{c.code}</td>
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900 flex items-center gap-2">
                        {c.name}
                        {c.is_default && (
                          <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-bold">
                            MOSTRADOR
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-mono text-slate-400">{c.rfc ?? 'Sin RFC'}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <div>{c.phone ?? '—'}</div>
                      <div>{c.email ?? ''}</div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="font-bold text-slate-900">{formatCurrency(c.total_spent ?? 0)}</div>
                      <div className="text-xs text-slate-400">{c.sales_count ?? 0} tickets</div>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-700">
                      {c.is_default ? '—' : formatCurrency(c.credit_limit)}
                    </td>
                    <td className="px-4 py-3 text-right font-extrabold">
                      {c.is_default ? (
                        '—'
                      ) : (
                        <span className={c.current_balance > 0 ? 'text-amber-700' : 'text-emerald-700'}>
                          {formatCurrency(c.current_balance)}
                        </span>
                      )}
                    </td>
                    {canManage && (
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openModal(c)}
                          className="p-2 rounded-lg text-slate-500 hover:text-indigo-600 cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <form onSubmit={handleSave} className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="font-bold text-lg">{editing ? 'Editar Cliente' : 'Nuevo Cliente'}</h3>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <div className="p-6 space-y-3">
              {editing?.is_default && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  Registro predeterminado para ventas rápidas de mostrador (no admite crédito).
                </div>
              )}
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Nombre / Razón Social *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">RFC</label>
                  <input
                    type="text"
                    value={rfc}
                    onChange={(e) => setRfc(e.target.value)}
                    placeholder="XAXX010101000"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm uppercase font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Teléfono</label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Correo</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                    Límite de Crédito ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    disabled={editing?.is_default}
                    value={creditLimit}
                    onChange={(e) => setCreditLimit(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-bold disabled:bg-slate-100"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Dirección</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-indigo-600 text-white text-sm font-bold cursor-pointer"
              >
                Guardar Cliente
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
