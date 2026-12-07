import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit3, Plus, Search, X } from 'lucide-react';
import { useState } from 'react';
import { apiClient, extractErrorMessage } from '../../api/client';
import { useAuthStore } from '../../stores/authStore';
import { useToastStore } from '../../stores/toastStore';
import type { ApiEnvelope, Supplier } from '../../types';

export function SuppliersPage() {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [name, setName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [rfc, setRfc] = useState('');
  const [contactName, setContactName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [saving, setSaving] = useState(false);

  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.pushToast);
  const canManage = useAuthStore((s) => s.hasPermission('suppliers.manage'));

  const { data: suppliers = [], isLoading } = useQuery({
    queryKey: ['suppliers-list', search],
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<Supplier[]>>('/suppliers', {
        params: { search: search || undefined },
      });
      return res.data.data;
    },
  });

  const openModal = (s?: Supplier) => {
    setEditing(s ?? null);
    setName(s?.name ?? '');
    setBusinessName(s?.business_name ?? '');
    setRfc(s?.rfc ?? '');
    setContactName(s?.contact_name ?? '');
    setPhone(s?.phone ?? '');
    setEmail(s?.email ?? '');
    setAddress(s?.address ?? '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        business_name: businessName.trim() || null,
        rfc: rfc.trim() || null,
        contact_name: contactName.trim() || null,
        phone: phone.trim() || null,
        email: email.trim() || null,
        address: address.trim() || null,
      };
      if (editing) {
        await apiClient.put(`/suppliers/${editing.id}`, payload);
        pushToast('Proveedor actualizado.', 'success');
      } else {
        await apiClient.post('/suppliers', payload);
        pushToast('Proveedor registrado.', 'success');
      }
      setModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ['suppliers-list'] });
    } catch (err) {
      pushToast(extractErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Directorio de Proveedores</h1>
          <p className="text-sm text-slate-500">Gestiona distribuidores, RFC y contactos de preventa</p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => openModal()}
            className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Nuevo Proveedor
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
            placeholder="Buscar proveedor por nombre comercial, razón social o RFC..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-300 text-sm"
          />
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500 font-bold">
              <tr>
                <th className="px-4 py-3">Nombre Comercial</th>
                <th className="px-4 py-3">RFC / Razón Social</th>
                <th className="px-4 py-3">Contacto</th>
                <th className="px-4 py-3">Teléfono / Email</th>
                <th className="px-4 py-3 text-right">Compras</th>
                {canManage && <th className="px-4 py-3 text-right">Acciones</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    Cargando proveedores...
                  </td>
                </tr>
              ) : (
                suppliers.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-bold text-slate-900">{s.name}</td>
                    <td className="px-4 py-3">
                      <div className="font-mono text-xs text-indigo-700 font-semibold">{s.rfc ?? '—'}</div>
                      <div className="text-xs text-slate-500">{s.business_name ?? ''}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{s.contact_name ?? '—'}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <div>{s.phone ?? '—'}</div>
                      <div>{s.email ?? ''}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-bold">{s.purchases_count ?? 0}</td>
                    {canManage && (
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openModal(s)}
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
              <h3 className="font-bold text-lg">{editing ? 'Editar Proveedor' : 'Nuevo Proveedor'}</h3>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <div className="p-6 space-y-3">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Nombre Comercial *</label>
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
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Razón Social</label>
                <input
                  type="text"
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Contacto / Preventa</label>
                  <input
                    type="text"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Correo</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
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
                Guardar
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
