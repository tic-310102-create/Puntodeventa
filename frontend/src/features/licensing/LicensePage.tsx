import {
  CalendarClock,
  CheckCircle2,
  Cpu,
  KeyRound,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Wifi,
} from 'lucide-react';
import { useState } from 'react';
import { extractErrorMessage } from '../../api/client';
import { useLicenseStore } from '../../stores/licenseStore';
import { useToastStore } from '../../stores/toastStore';

export function LicensePage() {
  const { license, syncLicense, activateLicense } = useLicenseStore();
  const pushToast = useToastStore((s) => s.pushToast);
  const [newKey, setNewKey] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSync = async () => {
    setBusy(true);
    try {
      const res = await syncLicense();
      pushToast(`Sincronización exitosa: ${res.message}`, 'success');
    } catch (err) {
      pushToast(extractErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleChangeKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKey.trim()) return;
    setBusy(true);
    try {
      await activateLicense(newKey);
      setNewKey('');
      pushToast('Nueva clave de licencia activada.', 'success');
    } catch (err) {
      pushToast(extractErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!license) {
    return <div className="py-16 text-center text-sm text-slate-500">Consultando estado de licencia...</div>;
  }

  const isHealthy = license.state === 'active';
  const isGrace = license.state === 'grace';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            Suscripción y Licencia Comercial
          </h1>
          <p className="text-sm text-slate-500">
            Estado de tu mensualidad, pase para operación sin internet y equipo autorizado
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={handleSync}
          className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold text-sm inline-flex items-center gap-2 shadow-sm cursor-pointer self-start"
        >
          <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
          {busy ? 'Sincronizando...' : 'Verificar Pago / Sincronizar Ahora'}
        </button>
      </div>

      {/* Tarjeta Principal de Estado */}
      <div
        className={`rounded-2xl p-6 border-2 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
          isHealthy
            ? 'bg-emerald-50/70 border-emerald-300 text-emerald-950'
            : isGrace
            ? 'bg-amber-50 border-amber-400 text-amber-950'
            : 'bg-rose-50 border-rose-300 text-rose-950'
        }`}
      >
        <div className="flex items-start gap-4">
          <div
            className={`p-3 rounded-2xl shrink-0 ${
              isHealthy
                ? 'bg-emerald-600 text-white'
                : isGrace
                ? 'bg-amber-500 text-white'
                : 'bg-rose-600 text-white'
            }`}
          >
            {isHealthy ? <ShieldCheck className="w-7 h-7" /> : <ShieldAlert className="w-7 h-7" />}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider">
                {isHealthy
                  ? 'Suscripción Activa'
                  : isGrace
                  ? 'En Periodo de Gracia'
                  : 'Modo Solo Consulta (Operación Pausada)'}
              </span>
            </div>
            <h2 className="text-xl font-extrabold mt-0.5">{license.customer_name ?? 'Licencia Local'}</h2>
            <p className="text-sm mt-1 opacity-90">{license.message}</p>
          </div>
        </div>

        <div className="text-left md:text-right shrink-0">
          <span className="text-xs font-bold uppercase opacity-75">Clave Vinculada</span>
          <p className="font-mono font-extrabold text-sm mt-0.5">{license.license_key_masked ?? '—'}</p>
          <p className="text-xs mt-1 font-semibold">{license.plan_name ?? 'Plan Mensual'}</p>
        </div>
      </div>

      {/* Detalles técnicos y vigencia */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2">
          <div className="flex items-center gap-2 text-indigo-600">
            <CalendarClock className="w-5 h-5" />
            <h3 className="font-bold text-sm text-slate-900">Vigencia Mensual</h3>
          </div>
          <p className="text-2xl font-extrabold text-slate-900 tabular-nums">
            {license.paid_until_date ?? '—'}
          </p>
          <p className="text-xs text-slate-500">
            {license.days_to_expiry !== null && license.days_to_expiry !== undefined
              ? license.days_to_expiry >= 0
                ? `${license.days_to_expiry} día(s) restantes de tu periodo actual`
                : `Venció hace ${Math.abs(license.days_to_expiry)} día(s)`
              : 'Fecha controlada por el servidor central'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2">
          <div className="flex items-center gap-2 text-emerald-600">
            <Wifi className="w-5 h-5" />
            <h3 className="font-bold text-sm text-slate-900">Respaldo Sin Internet</h3>
          </div>
          <p className="text-2xl font-extrabold text-slate-900 tabular-nums">
            {license.offline_days_remaining ?? 0} días disponibles
          </p>
          <p className="text-xs text-slate-500">
            Pase offline válido hasta: {license.lease_until_formatted ?? '—'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2">
          <div className="flex items-center gap-2 text-slate-700">
            <Cpu className="w-5 h-5" />
            <h3 className="font-bold text-sm text-slate-900">Equipo Autorizado</h3>
          </div>
          <p className="text-lg font-mono font-extrabold text-slate-900">{license.machine_short_code}</p>
          <p className="text-xs text-slate-500 truncate">
            {license.machine_label} • Sync: {license.last_synced_at ?? '—'}
          </p>
        </div>
      </div>

      {/* Cambiar clave de licencia */}
      <form
        onSubmit={handleChangeKey}
        className="bg-white border border-slate-200 rounded-2xl p-6 max-w-xl space-y-4"
      >
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-indigo-600" />
          <h3 className="font-bold text-sm text-slate-900">Activar o Reemplazar Clave de Licencia</h3>
        </div>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={newKey}
            onChange={(e) => setNewKey(e.target.value.toUpperCase())}
            placeholder="KOBRA-XXXX-XXXX-XXXX"
            className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono text-sm uppercase"
          />
          <button
            type="submit"
            disabled={busy || !newKey.trim()}
            className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" /> Activar Clave
          </button>
        </div>
        {license.support_contact && (
          <p className="text-xs text-slate-500">Contacto de renovación: {license.support_contact}</p>
        )}
      </form>
    </div>
  );
}
