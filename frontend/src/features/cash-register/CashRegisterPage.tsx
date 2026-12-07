import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Calculator,
  CheckCircle2,
  Edit3,
  Lock,
  MonitorSmartphone,
  Plus,
  Trash2,
  Unlock,
  Wallet,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiClient, extractErrorMessage } from '../../api/client';
import { useAuthStore } from '../../stores/authStore';
import { useToastStore } from '../../stores/toastStore';
import type { ApiEnvelope, CashRegister, CashSession } from '../../types';
import { formatCurrency, formatDateTime, roundMoney } from '../../utils/format';

export function CashRegisterPage() {
  // Selección de turno abierto para ver su arqueo / movimientos (soporta múltiples cajas abiertas)
  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(null);

  // Modal Crear / Editar Caja Física
  const [regModalOpen, setRegModalOpen] = useState(false);
  const [editingRegister, setEditingRegister] = useState<CashRegister | null>(null);
  const [regCode, setRegCode] = useState('');
  const [regName, setRegName] = useState('');
  const [confirmDeleteRegId, setConfirmDeleteRegId] = useState<number | null>(null);

  // Modal Abrir Turno en una Caja específica
  const [openModalRegister, setOpenModalRegister] = useState<CashRegister | null>(null);
  const [openingAmount, setOpeningAmount] = useState('1000');
  const [openingNotes, setOpeningNotes] = useState('');

  // Modal Entradas / Salidas
  const [movModal, setMovModal] = useState<'in' | 'out' | null>(null);
  const [movAmount, setMovAmount] = useState('');
  const [movConcept, setMovConcept] = useState('');
  const [movNotes, setMovNotes] = useState('');

  // Modal Corte de Caja
  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [countedCash, setCountedCash] = useState('');
  const [closingNotes, setClosingNotes] = useState('');
  const [busy, setBusy] = useState(false);

  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.pushToast);
  const { activeCashSession, setActiveCashSession } = useAuthStore();

  const { data: statusData, isLoading } = useQuery({
    queryKey: ['cash-status'],
    queryFn: async () => {
      const res = await apiClient.get<
        ApiEnvelope<{
          registers: CashRegister[];
          open_sessions: CashSession[];
          active_session: CashSession | null;
        }>
      >('/cash-sessions/status');
      return res.data.data;
    },
  });

  const { data: historyRes } = useQuery({
    queryKey: ['cash-history'],
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<CashSession[]>>('/cash-sessions');
      return res.data;
    },
  });

  const registers = statusData?.registers ?? [];
  const openSessions = statusData?.open_sessions ?? [];

  // Sincronizar sesión seleccionada y sesión activa global del POS
  useEffect(() => {
    if (!statusData) return;

    if (openSessions.length === 0) {
      setSelectedSessionId(null);
      setActiveCashSession(null);
      return;
    }

    const stillOpenSelected = openSessions.find((s) => s.id === selectedSessionId);
    const stillOpenGlobal = openSessions.find((s) => s.id === activeCashSession?.id);
    const preferred = stillOpenSelected ?? stillOpenGlobal ?? statusData.active_session ?? openSessions[0];

    setSelectedSessionId(preferred.id);
    setActiveCashSession(preferred);
  }, [activeCashSession?.id, openSessions, selectedSessionId, setActiveCashSession, statusData]);

  const currentViewedSession = openSessions.find((s) => s.id === selectedSessionId) ?? openSessions[0] ?? null;

  const openRegisterModal = (reg?: CashRegister) => {
    setEditingRegister(reg ?? null);
    setRegCode(reg?.code ?? '');
    setRegName(reg?.name ?? '');
    setRegModalOpen(true);
  };

  const handleSaveRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regName.trim()) return;
    setBusy(true);
    try {
      const payload = {
        code: regCode.trim() || undefined,
        name: regName.trim(),
      };
      if (editingRegister) {
        await apiClient.put(`/cash-registers/${editingRegister.id}`, payload);
        pushToast('Datos de la caja actualizados.', 'success');
      } else {
        await apiClient.post('/cash-registers', payload);
        pushToast('Nueva caja agregada a la sucursal.', 'success');
      }
      setRegModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ['cash-status'] });
    } catch (err) {
      pushToast(extractErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRegister = async (reg: CashRegister) => {
    setBusy(true);
    try {
      await apiClient.delete(`/cash-registers/${reg.id}`);
      setConfirmDeleteRegId(null);
      pushToast(`Caja "${reg.name}" eliminada.`, 'success');
      queryClient.invalidateQueries({ queryKey: ['cash-status'] });
    } catch (err) {
      pushToast(extractErrorMessage(err), 'error');
      setConfirmDeleteRegId(null);
    } finally {
      setBusy(false);
    }
  };

  const handleOpenSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!openModalRegister) return;
    setBusy(true);
    try {
      const { data } = await apiClient.post<ApiEnvelope<CashSession>>('/cash-sessions/open', {
        cash_register_id: openModalRegister.id,
        opening_amount: Number(openingAmount || 0),
        opening_notes: openingNotes.trim() || null,
      });
      setSelectedSessionId(data.data.id);
      setActiveCashSession(data.data);
      setOpenModalRegister(null);
      setOpeningNotes('');
      pushToast(`Turno abierto en ${openModalRegister.name} (${data.data.folio}).`, 'success');
      queryClient.invalidateQueries({ queryKey: ['cash-status'] });
      queryClient.invalidateQueries({ queryKey: ['cash-history'] });
    } catch (err) {
      pushToast(extractErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAddMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentViewedSession || !movModal) return;
    setBusy(true);
    try {
      const { data } = await apiClient.post<ApiEnvelope<CashSession>>(
        `/cash-sessions/${currentViewedSession.id}/movements`,
        {
          type: movModal,
          amount: Number(movAmount),
          concept: movConcept.trim(),
          notes: movNotes.trim() || null,
        }
      );
      setActiveCashSession(data.data);
      setMovModal(null);
      setMovAmount('');
      setMovConcept('');
      setMovNotes('');
      pushToast('Movimiento de efectivo registrado.', 'success');
      queryClient.invalidateQueries({ queryKey: ['cash-status'] });
    } catch (err) {
      pushToast(extractErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCloseSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentViewedSession) return;
    setBusy(true);
    try {
      const { data } = await apiClient.post<ApiEnvelope<CashSession>>(
        `/cash-sessions/${currentViewedSession.id}/close`,
        {
          counted_cash: Number(countedCash || 0),
          closing_notes: closingNotes.trim() || null,
        }
      );
      setCloseModalOpen(false);
      setClosingNotes('');
      pushToast(`Corte de caja ${data.data.folio} realizado correctamente.`, 'success');
      queryClient.invalidateQueries({ queryKey: ['cash-status'] });
      queryClient.invalidateQueries({ queryKey: ['cash-history'] });
    } catch (err) {
      pushToast(extractErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const liveDiff = currentViewedSession
    ? roundMoney(Number(countedCash || 0) - currentViewedSession.expected_cash)
    : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            Cajas, Aperturas y Cortes de Turno
          </h1>
          <p className="text-sm text-slate-500">
            Administra tus cajas físicas, abre múltiples turnos en paralelo y realiza arqueos exactos
          </p>
        </div>
        <button
          type="button"
          onClick={() => openRegisterModal()}
          className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm flex items-center gap-2 shadow-sm cursor-pointer self-start"
        >
          <Plus className="w-4 h-4" /> Nueva Caja Física
        </button>
      </div>

      {/* Catálogo permanente de Cajas Físicas de la Sucursal */}
      <div className="space-y-3">
        <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
          Estaciones / Cajas Registradas en Sucursal ({registers.length})
        </h2>

        {isLoading ? (
          <div className="bg-white rounded-2xl p-8 text-center text-slate-500 border border-slate-200">
            Cargando cajas de la sucursal...
          </div>
        ) : registers.length === 0 ? (
          <div className="bg-white rounded-2xl p-10 text-center border-2 border-dashed border-slate-200 space-y-3">
            <p className="font-bold text-slate-900">No hay cajas registradas en esta sucursal</p>
            <p className="text-xs text-slate-500">
              Crea tu primera caja (ej. Caja 1 - Mostrador) para poder iniciar turnos y cobrar ventas.
            </p>
            <button
              type="button"
              onClick={() => openRegisterModal()}
              className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer"
            >
              + Crear Primera Caja
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {registers.map((reg) => {
              const openSessionForReg = openSessions.find((s) => s.cash_register_id === reg.id);
              const isSelectedForPos = currentViewedSession?.id === openSessionForReg?.id && !!openSessionForReg;
              const isConfirmingDelete = confirmDeleteRegId === reg.id;

              return (
                <div
                  key={reg.id}
                  className={`bg-white rounded-2xl p-5 border transition-all flex flex-col justify-between gap-4 shadow-2xs ${
                    isSelectedForPos
                      ? 'border-indigo-500 ring-2 ring-indigo-500/20'
                      : 'border-slate-200/90 hover:border-slate-300'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`p-2.5 rounded-xl shrink-0 ${
                            openSessionForReg
                              ? 'bg-emerald-50 text-emerald-600'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          <MonitorSmartphone className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-extrabold text-base text-slate-900 truncate">{reg.name}</h3>
                          <span className="font-mono text-xs text-slate-400 font-semibold">{reg.code}</span>
                        </div>
                      </div>

                      {/* Botones Editar / Eliminar Caja */}
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openRegisterModal(reg)}
                          title="Editar nombre o código de caja"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (openSessionForReg) {
                              pushToast(
                                'Realiza primero el corte de esta caja antes de eliminarla.',
                                'warning'
                              );
                              return;
                            }
                            setConfirmDeleteRegId(reg.id);
                          }}
                          title="Eliminar caja"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {isConfirmingDelete && (
                      <div className="mt-3 p-2.5 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-rose-800">¿Eliminar esta caja?</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleDeleteRegister(reg)}
                            className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer"
                          >
                            Sí, borrar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteRegId(null)}
                            className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-xs font-semibold cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="mt-4">
                      {openSessionForReg ? (
                        <div className="p-3 rounded-xl bg-emerald-50/80 border border-emerald-200/80 space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-emerald-800 inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Abierta ({openSessionForReg.folio})
                            </span>
                            <span className="font-extrabold text-emerald-900 tabular-nums">
                              {formatCurrency(openSessionForReg.expected_cash)}
                            </span>
                          </div>
                          <p className="text-[11px] text-emerald-700 truncate">
                            Operador: {openSessionForReg.opener?.name}
                          </p>
                        </div>
                      ) : (
                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 flex items-center justify-between text-xs text-slate-500">
                          <span className="font-semibold">Turno cerrado</span>
                          <span>Disponible para apertura</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div>
                    {openSessionForReg ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedSessionId(openSessionForReg.id);
                          setActiveCashSession(openSessionForReg);
                          pushToast(`${reg.name} seleccionada como caja activa.`, 'info');
                        }}
                        className={`w-full py-2.5 px-4 rounded-xl text-xs font-extrabold transition-colors cursor-pointer ${
                          isSelectedForPos
                            ? 'bg-slate-900 text-white'
                            : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700'
                        }`}
                      >
                        {isSelectedForPos ? '✓ Caja Seleccionada (Viendo Arqueo)' : 'Usar esta Caja / Ver Arqueo'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setOpenModalRegister(reg);
                          setOpeningAmount('1000');
                          setOpeningNotes('');
                        }}
                        className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
                      >
                        <Unlock className="w-3.5 h-3.5" /> Abrir Turno en {reg.name}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Detalle y Arqueo en Vivo de la Caja Abierta Seleccionada */}
      {currentViewedSession && (
        <div className="space-y-5 pt-2">
          <div className="bg-slate-900 text-white rounded-2xl p-6 shadow-lg flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-bold">
                <CheckCircle2 className="w-3.5 h-3.5" /> Arqueo en Vivo • {currentViewedSession.folio}
              </div>
              <h2 className="text-2xl font-extrabold">
                {currentViewedSession.cash_register?.name} — {currentViewedSession.opener?.name}
              </h2>
              <p className="text-xs text-slate-400">
                Inicio de turno: {formatDateTime(currentViewedSession.opened_at)}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMovModal('in')}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowUpCircle className="w-4 h-4" /> Entrada de Efectivo
              </button>
              <button
                type="button"
                onClick={() => setMovModal('out')}
                className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowDownCircle className="w-4 h-4" /> Salida / Retiro
              </button>
              <button
                type="button"
                onClick={() => {
                  setCountedCash(currentViewedSession.expected_cash.toFixed(2));
                  setCloseModalOpen(true);
                }}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-md cursor-pointer"
              >
                <Lock className="w-4 h-4" /> Realizar Corte de esta Caja
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-xs font-bold uppercase text-slate-500">Fondo Inicial</p>
              <p className="text-xl font-extrabold text-slate-900 mt-1 tabular-nums">
                {formatCurrency(currentViewedSession.opening_amount)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-xs font-bold uppercase text-emerald-700">+ Ventas Efectivo</p>
              <p className="text-xl font-extrabold text-emerald-700 mt-1 tabular-nums">
                {formatCurrency(currentViewedSession.sales_cash_total)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-xs font-bold uppercase text-teal-700">+ Entradas Caja</p>
              <p className="text-xl font-extrabold text-teal-700 mt-1 tabular-nums">
                {formatCurrency(currentViewedSession.cash_in_total)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-xs font-bold uppercase text-rose-700">- Salidas / Retiros</p>
              <p className="text-xl font-extrabold text-rose-700 mt-1 tabular-nums">
                {formatCurrency(currentViewedSession.cash_out_total)}
              </p>
            </div>
            <div className="col-span-2 lg:col-span-1 bg-indigo-50 border-2 border-indigo-300 rounded-2xl p-4">
              <p className="text-xs font-bold uppercase text-indigo-900">= Efectivo Esperado</p>
              <p className="text-2xl font-extrabold text-indigo-700 mt-1 tabular-nums">
                {formatCurrency(currentViewedSession.expected_cash)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <h3 className="font-bold text-sm text-slate-900 uppercase tracking-wide">
                Otros Medios Cobrados en el Turno
              </h3>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-600">Tarjeta Débito / Crédito:</span>
                  <span className="font-bold tabular-nums">
                    {formatCurrency(currentViewedSession.sales_card_total)}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-600">Transferencia SPEI:</span>
                  <span className="font-bold tabular-nums">
                    {formatCurrency(currentViewedSession.sales_transfer_total)}
                  </span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span className="text-slate-600">Ventas a Crédito Cliente:</span>
                  <span className="font-bold tabular-nums">
                    {formatCurrency(currentViewedSession.sales_credit_total)}
                  </span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <h3 className="font-bold text-sm text-slate-900 uppercase tracking-wide">
                Movimientos Manuales del Turno
              </h3>
              {!currentViewedSession.movements || currentViewedSession.movements.length === 0 ? (
                <p className="text-sm text-slate-500 py-4">Sin entradas ni salidas manuales en este turno.</p>
              ) : (
                <div className="divide-y divide-slate-100 max-h-52 overflow-y-auto">
                  {currentViewedSession.movements.map((m) => (
                    <div key={m.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                      <div>
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-xs font-bold mr-2 ${
                            m.type === 'in' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {m.type === 'in' ? 'ENTRADA' : 'SALIDA'}
                        </span>
                        <span className="font-medium text-slate-800">{m.concept}</span>
                        <p className="text-xs text-slate-400 mt-0.5">
                          {formatDateTime(m.created_at)} • {m.user?.name}
                        </p>
                      </div>
                      <span
                        className={`font-extrabold tabular-nums ${
                          m.type === 'in' ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {m.type === 'in' ? '+' : '-'}
                        {formatCurrency(m.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Historial de Cortes de Caja */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
        <div className="px-5 py-4 border-b border-slate-200">
          <h3 className="font-bold text-base text-slate-900">Historial de Turnos y Cortes de Caja</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500 font-bold">
              <tr>
                <th className="px-4 py-3">Folio</th>
                <th className="px-4 py-3">Caja / Operador</th>
                <th className="px-4 py-3">Apertura / Cierre</th>
                <th className="px-4 py-3 text-right">Fondo</th>
                <th className="px-4 py-3 text-right">Esperado</th>
                <th className="px-4 py-3 text-right">Contado</th>
                <th className="px-4 py-3 text-right">Diferencia</th>
                <th className="px-4 py-3">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(historyRes?.data ?? []).length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400 text-xs">
                    Aún no se han abierto turnos de caja.
                  </td>
                </tr>
              ) : (
                (historyRes?.data ?? []).map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono font-bold text-indigo-700">{s.folio}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{s.cash_register?.name}</div>
                      <div className="text-xs text-slate-500">{s.opener?.name}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <div>Abrió: {formatDateTime(s.opened_at)}</div>
                      {s.closed_at && <div>Cerró: {formatDateTime(s.closed_at)}</div>}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(s.opening_amount)}</td>
                    <td className="px-4 py-3 text-right font-bold tabular-nums">
                      {formatCurrency(s.expected_cash)}
                    </td>
                    <td className="px-4 py-3 text-right font-bold tabular-nums">
                      {s.counted_cash !== null ? formatCurrency(s.counted_cash) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-extrabold tabular-nums">
                      {s.difference === null ? (
                        '—'
                      ) : (
                        <span
                          className={
                            s.difference === 0
                              ? 'text-emerald-700'
                              : s.difference > 0
                              ? 'text-indigo-700'
                              : 'text-rose-700'
                          }
                        >
                          {s.difference > 0 ? '+' : ''}
                          {formatCurrency(s.difference)}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                          s.status === 'open' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {s.status === 'open' ? 'Abierta' : 'Cerrada'}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Crear / Editar Caja Física */}
      {regModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <form
            onSubmit={handleSaveRegister}
            className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden"
          >
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="font-bold text-lg">
                {editingRegister ? 'Editar Caja Física' : 'Nueva Caja Física'}
              </h3>
              <button type="button" onClick={() => setRegModalOpen(false)}>
                <X className="w-5 h-5 text-slate-400 hover:text-white cursor-pointer" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Nombre de la Caja *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="Ej. Caja 2 - Mostrador / Express"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Código Identificador (Opcional)
                </label>
                <input
                  type="text"
                  value={regCode}
                  onChange={(e) => setRegCode(e.target.value)}
                  placeholder="Ej. CAJA-02 (se autogenera si se deja vacío)"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono uppercase"
                />
              </div>
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRegModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold cursor-pointer"
              >
                {busy ? 'Guardando...' : editingRegister ? 'Guardar Cambios' : 'Crear Caja'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Apertura de Turno en Caja Específica */}
      {openModalRegister && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <form
            onSubmit={handleOpenSession}
            className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden"
          >
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Wallet className="w-5 h-5 text-indigo-400" />
                <h3 className="font-bold text-lg">Abrir {openModalRegister.name}</h3>
              </div>
              <button type="button" onClick={() => setOpenModalRegister(null)}>
                <X className="w-5 h-5 text-slate-400 hover:text-white cursor-pointer" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Fondo Inicial en Efectivo ($) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  autoFocus
                  value={openingAmount}
                  onChange={(e) => setOpeningAmount(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border-2 border-indigo-500 text-2xl font-extrabold text-right"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Notas de Apertura
                </label>
                <input
                  type="text"
                  value={openingNotes}
                  onChange={(e) => setOpeningNotes(e.target.value)}
                  placeholder="Opcional: detalle de morralla o billetes"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOpenModalRegister(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold cursor-pointer"
              >
                {busy ? 'Abriendo...' : 'Confirmar Apertura'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Entrada / Salida de Efectivo */}
      {movModal && currentViewedSession && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <form
            onSubmit={handleAddMovement}
            className="bg-white rounded-2xl p-6 w-full max-w-md shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg text-slate-900">
                {movModal === 'in' ? 'Entrada de Efectivo' : 'Salida / Retiro de Efectivo'} (
                {currentViewedSession.cash_register?.name})
              </h3>
              <button type="button" onClick={() => setMovModal(null)}>
                <X className="w-5 h-5 text-slate-400 cursor-pointer" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Monto ($) *</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                autoFocus
                value={movAmount}
                onChange={(e) => setMovAmount(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-lg font-extrabold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Concepto *</label>
              <input
                type="text"
                required
                minLength={3}
                value={movConcept}
                onChange={(e) => setMovConcept(e.target.value)}
                placeholder={
                  movModal === 'in'
                    ? 'Ej. Ingreso de morralla para cambio'
                    : 'Ej. Retiro parcial a bóveda / Pago proveedor menor'
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMovModal(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 rounded-xl bg-indigo-600 text-white text-sm font-bold cursor-pointer"
              >
                Guardar Movimiento
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Arqueo y Corte de Caja */}
      {closeModalOpen && currentViewedSession && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <form
            onSubmit={handleCloseSession}
            className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden"
          >
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calculator className="w-5 h-5 text-emerald-400" />
                <h3 className="font-bold text-lg">
                  Corte de {currentViewedSession.cash_register?.name} ({currentViewedSession.folio})
                </h3>
              </div>
              <button type="button" onClick={() => setCloseModalOpen(false)}>
                <X className="w-5 h-5 text-slate-400 cursor-pointer" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-600">Fondo Inicial:</span>
                  <span className="font-semibold tabular-nums">
                    {formatCurrency(currentViewedSession.opening_amount)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">+ Ventas en Efectivo:</span>
                  <span className="font-semibold text-emerald-700 tabular-nums">
                    {formatCurrency(currentViewedSession.sales_cash_total)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">+ Entradas / - Salidas:</span>
                  <span className="font-semibold tabular-nums">
                    +{formatCurrency(currentViewedSession.cash_in_total)} / -
                    {formatCurrency(currentViewedSession.cash_out_total)}
                  </span>
                </div>
                <div className="pt-2 border-t border-slate-200 flex justify-between text-base font-extrabold text-slate-900">
                  <span>Efectivo Esperado en Cajón:</span>
                  <span className="tabular-nums">{formatCurrency(currentViewedSession.expected_cash)}</span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Efectivo Físico Contado en Cajón ($) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  autoFocus
                  value={countedCash}
                  onChange={(e) => setCountedCash(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border-2 border-indigo-500 text-2xl font-extrabold text-right"
                />
              </div>

              <div
                className={`p-4 rounded-xl border flex items-center justify-between font-bold ${
                  liveDiff === 0
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : liveDiff > 0
                    ? 'bg-indigo-50 border-indigo-200 text-indigo-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                <span>
                  {liveDiff === 0
                    ? 'Caja Cuadrada Exacta'
                    : liveDiff > 0
                    ? 'Diferencia (Sobrante)'
                    : 'Diferencia (Faltante)'}
                </span>
                <span className="text-xl font-extrabold tabular-nums">
                  {liveDiff > 0 ? '+' : ''}
                  {formatCurrency(liveDiff)}
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Observaciones del Corte
                </label>
                <input
                  type="text"
                  value={closingNotes}
                  onChange={(e) => setClosingNotes(e.target.value)}
                  placeholder="Opcional: notas sobre billetes, vouchers o diferencias"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setCloseModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-extrabold cursor-pointer"
              >
                {busy ? 'Cerrando Caja...' : 'Confirmar Cierre de Turno'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
