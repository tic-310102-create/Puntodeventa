import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';
import { useToastStore } from '../../stores/toastStore';

export function ToastContainer() {
  const { toasts, dismissToast } = useToastStore();

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 max-w-md w-full pointer-events-none px-4 sm:px-0">
      {toasts.map((t) => {
        const styles = {
          success: 'bg-emerald-950/95 border-emerald-500 text-emerald-50',
          error: 'bg-rose-950/95 border-rose-500 text-rose-50',
          warning: 'bg-amber-950/95 border-amber-500 text-amber-50',
          info: 'bg-slate-900/95 border-indigo-500 text-slate-50',
        }[t.variant];

        const Icon = {
          success: CheckCircle2,
          error: AlertCircle,
          warning: TriangleAlert,
          info: Info,
        }[t.variant];

        return (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-3 px-4 py-3 rounded-xl border-l-4 shadow-xl backdrop-blur ${styles}`}
          >
            <Icon className="w-5 h-5 shrink-0 mt-0.5 opacity-90" />
            <p className="text-sm font-medium flex-1 leading-snug">{t.message}</p>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              className="opacity-70 hover:opacity-100 transition-opacity"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
