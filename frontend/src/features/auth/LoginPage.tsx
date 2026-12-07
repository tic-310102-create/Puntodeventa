import {
  ArrowRight,
  Barcode,
  Boxes,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ReceiptText,
  ShieldCheck,
} from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient, extractErrorMessage } from '../../api/client';
import { useAuthStore } from '../../stores/authStore';
import { useToastStore } from '../../stores/toastStore';
import type { ApiEnvelope, CashSession, User } from '../../types';

interface LoginResponse {
  token: string;
  user: User;
  active_cash_session: CashSession | null;
}

const FEATURES = [
  {
    icon: ReceiptText,
    title: 'Operación Ágil de Caja',
    desc: 'Atajos de teclado F1–F8, lector de código de barras, cobro mixto y tickets térmicos de 58mm y 80mm.',
  },
  {
    icon: Boxes,
    title: 'Inventario y Kardex Auditable',
    desc: 'Control exacto por pieza o granel, listas de mayoreo por volumen y trazabilidad completa por movimiento.',
  },
  {
    icon: ShieldCheck,
    title: 'Integridad Financiera ACID',
    desc: 'Cortes de caja precisos al centavo, permisos por rol y arquitectura lista para escalar a multi-sucursal.',
  },
];

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  const setAuth = useAuthStore((s) => s.setAuth);
  const pushToast = useToastStore((s) => s.pushToast);
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setLoading(true);
    try {
      const { data } = await apiClient.post<ApiEnvelope<LoginResponse>>('/auth/login', {
        email: email.trim(),
        password,
        device_name: 'pos-react-spa',
      });
      const { token, user, active_cash_session } = data.data;
      setAuth(token, user, active_cash_session);
      pushToast(`Sesión iniciada: ${user.name}`, 'success');

      if (user.role.slug === 'warehouse') {
        navigate('/productos', { replace: true });
      } else {
        navigate('/pos', { replace: true });
      }
    } catch (err) {
      pushToast(extractErrorMessage(err, 'Credenciales inválidas'), 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col lg:flex-row relative overflow-hidden">
      {/* Resplandores ambientales */}
      <div className="pointer-events-none absolute -top-40 -left-40 w-[520px] h-[520px] rounded-full bg-indigo-600/20 blur-[130px]" />
      <div className="pointer-events-none absolute bottom-0 right-0 w-[460px] h-[460px] rounded-full bg-emerald-500/10 blur-[130px]" />

      {/* Columna izquierda: Identidad de plataforma */}
      <div className="lg:w-[52%] relative z-10 p-8 sm:p-12 lg:p-16 flex flex-col justify-between bg-grid-pattern border-b lg:border-b-0 lg:border-r border-white/10">
        <div>
          <div className="inline-flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-500 to-indigo-700 flex items-center justify-center text-white shadow-lg shadow-indigo-600/30 ring-1 ring-white/20">
              <Barcode className="w-6 h-6" />
            </div>
            <div>
              <span className="text-xl font-extrabold tracking-tight text-white">Kobra POS</span>
              <span className="block text-[11px] font-semibold uppercase tracking-widest text-indigo-400">
                Gestión Comercial & Punto de Venta
              </span>
            </div>
          </div>

          <div className="mt-12 lg:mt-16 max-w-xl">
            <h1 className="text-3xl sm:text-4xl lg:text-[2.65rem] font-extrabold tracking-tight text-white leading-[1.15]">
              Control total de tus ventas, inventario y caja en un solo lugar.
            </h1>
            <p className="mt-4 text-slate-400 text-base leading-relaxed">
              Plataforma comercial diseñada para la operación diaria de negocios en México: rápida en mostrador,
              exacta en almacén y clara en tus reportes de utilidad.
            </p>
          </div>

          <div className="mt-10 grid gap-4 max-w-xl">
            {FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="flex items-start gap-4 p-4 rounded-2xl bg-white/[0.03] border border-white/[0.07] backdrop-blur-xs"
                >
                  <div className="p-2.5 rounded-xl bg-indigo-500/15 text-indigo-300 ring-1 ring-indigo-400/20 shrink-0">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">{feat.title}</h3>
                    <p className="text-xs text-slate-400 mt-1 leading-relaxed">{feat.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-white/10 flex items-center justify-between text-xs text-slate-500">
          <span>Arquitectura Modular Multi-Sucursal</span>
          <span>Moneda MXN • IVA Configurable</span>
        </div>
      </div>

      {/* Columna derecha: Tarjeta limpia de autenticación */}
      <div className="lg:w-[48%] relative z-10 flex items-center justify-center p-6 sm:p-12 lg:p-16">
        <div className="w-full max-w-[420px]">
          <div className="bg-white rounded-3xl p-8 sm:p-10 shadow-2xl shadow-black/50 ring-1 ring-slate-200/80">
            <div className="mb-8">
              <span className="inline-block px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-bold tracking-wide mb-3">
                Acceso Seguro
              </span>
              <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight">Iniciar sesión</h2>
              <p className="text-sm text-slate-500 mt-1.5">
                Ingresa tu correo y contraseña asignados para entrar a tu estación de trabajo.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5" autoComplete="on">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                  Correo electrónico
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="email"
                    required
                    autoFocus
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nombre@empresa.mx"
                    className="w-full pl-10 pr-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 text-sm font-medium placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-transparent transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                  Contraseña
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Ingresa tu contraseña"
                    className="w-full pl-10 pr-11 py-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 text-sm font-medium placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-transparent transition-all"
                  />
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3.5 px-5 rounded-xl bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-500 hover:to-indigo-600 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/25 transition-all cursor-pointer active:scale-[0.99]"
              >
                <span>{loading ? 'Validando credenciales...' : 'Acceder al Sistema'}</span>
                {!loading && <ArrowRight className="w-4 h-4" />}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
