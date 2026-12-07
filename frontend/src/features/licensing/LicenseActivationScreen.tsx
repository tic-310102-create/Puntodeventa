import {
  AlertOctagon,
  Copy,
  Cpu,
  KeyRound,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useState } from 'react';
import { extractErrorMessage } from '../../api/client';
import { useAuthStore } from '../../stores/authStore';
import { useLicenseStore } from '../../stores/licenseStore';
import { useToastStore } from '../../stores/toastStore';
import type { LicenseStatus } from '../../types';

interface Props {
  license: LicenseStatus;
}

export function LicenseActivationScreen({ license }: Props) {
  const [licenseKey, setLicenseKey] = useState('');
  const [busy, setBusy] = useState(false);

  const activateLicense = useLicenseStore((s) => s.activateLicense);
  const syncLicense = useLicenseStore((s) => s.syncLicense);
  const logout = useAuthStore((s) => s.logout);
  const pushToast = useToastStore((s) => s.pushToast);

  const isCloneBlocked = license.state === 'machine_mismatch';
  const isSuspended = license.state === 'suspended';

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!licenseKey.trim()) return;
    setBusy(true);
    try {
      await activateLicense(licenseKey);
      pushToast('Equipo activado y verificado correctamente.', 'success');
    } catch (err) {
      pushToast(extractErrorMessage(err, 'No se pudo activar la licencia'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSync = async () => {
    setBusy(true);
    try {
      const updated = await syncLicense();
      if (updated.can_read) {
        pushToast('Suscripción reactivada exitosamente.', 'success');
      } else {
        pushToast(updated.message, 'warning');
      }
    } catch (err) {
      pushToast(extractErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const copyHardwareId = () => {
    navigator.clipboard?.writeText(license.machine_short_code);
    pushToast('Identificador de equipo copiado al portapapeles.', 'info');
  };

  return (
    <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6 relative overflow-hidden">
      <div className="pointer-events-none absolute -top-36 -left-36 w-96 h-96 rounded-full bg-indigo-600/20 blur-[120px]" />
      <div className="pointer-events-none absolute bottom-0 right-0 w-96 h-96 rounded-full bg-rose-600/15 blur-[120px]" />

      <div className="relative z-10 w-full max-w-lg bg-slate-900 border border-slate-800 rounded-3xl p-8 shadow-2xl space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                isCloneBlocked || isSuspended
                  ? 'bg-rose-500/20 text-rose-400 ring-1 ring-rose-500/40'
                  : 'bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-400/40'
              }`}
            >
              {isCloneBlocked ? (
                <AlertOctagon className="w-6 h-6" />
              ) : isSuspended ? (
                <ShieldAlert className="w-6 h-6" />
              ) : (
                <ShieldCheck className="w-6 h-6" />
              )}
            </div>
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-indigo-400">
                Kobra POS • Protección Comercial
              </span>
              <h1 className="text-xl font-extrabold text-white mt-0.5">
                {isCloneBlocked
                  ? 'Equipo No Autorizado (Copia Detectada)'
                  : isSuspended
                  ? 'Licencia Suspendida'
                  : 'Activación de Equipo'}
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={logout}
            title="Salir"
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-slate-300 leading-relaxed bg-slate-950/70 border border-slate-800 rounded-2xl p-4">
          {license.message}
        </p>

        {/* Huella de Hardware de esta PC */}
        <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Cpu className="w-5 h-5 text-indigo-400 shrink-0" />
            <div className="min-w-0">
              <p className="text-[11px] uppercase font-bold tracking-wider text-slate-400">
                ID Único de esta Computadora
              </p>
              <p className="font-mono font-bold text-sm text-white truncate">
                {license.machine_short_code}{' '}
                <span className="text-xs font-normal text-slate-400">({license.machine_label})</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={copyHardwareId}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" /> Copiar
          </button>
        </div>

        {isSuspended ? (
          <div className="space-y-3">
            <button
              type="button"
              disabled={busy}
              onClick={handleSync}
              className="w-full py-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 font-bold text-sm text-white flex items-center justify-center gap-2 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
              {busy ? 'Verificando con el servidor...' : 'Verificar si ya fue reactivada'}
            </button>
          </div>
        ) : (
          <form onSubmit={handleActivate} className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-2">
                Clave de Licencia Kobra POS
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  autoFocus
                  value={licenseKey}
                  onChange={(e) => setLicenseKey(e.target.value.toUpperCase())}
                  placeholder="KOBRA-XXXX-XXXX-XXXX"
                  className="w-full pl-10 pr-4 py-3 rounded-xl bg-slate-950 border border-slate-700 font-mono text-sm text-white uppercase tracking-wider focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-3.5 rounded-xl bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 disabled:opacity-50 font-bold text-sm text-white shadow-lg shadow-indigo-600/25 cursor-pointer"
            >
              {busy ? 'Vinculando equipo...' : 'Activar y Vincular esta Computadora'}
            </button>
          </form>
        )}

        {license.support_contact && (
          <p className="text-center text-xs text-slate-400 pt-2 border-t border-slate-800">
            {license.support_contact}
          </p>
        )}
      </div>
    </div>
  );
}
