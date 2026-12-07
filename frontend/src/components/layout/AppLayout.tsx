import {
  Barcode,
  Boxes,
  Building2,
  CalendarDays,
  ClipboardList,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  ReceiptText,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShoppingCart,
  Truck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { apiClient, extractErrorMessage } from '../../api/client';
import { LicenseActivationScreen } from '../../features/licensing/LicenseActivationScreen';
import { useAuthStore } from '../../stores/authStore';
import { useLicenseStore } from '../../stores/licenseStore';
import { useToastStore } from '../../stores/toastStore';
import type { ApiEnvelope, CashSession, LicenseStatus, User } from '../../types';
import { formatCurrency } from '../../utils/format';

interface NavItem {
  to: string;
  label: string;
  section: 'operacion' | 'almacen' | 'direccion';
  icon: React.ComponentType<{ className?: string }>;
  permissions: string[];
  badge?: string;
}

const NAV_ITEMS: NavItem[] = [
  {
    to: '/pos',
    label: 'Punto de Venta',
    section: 'operacion',
    icon: ShoppingCart,
    permissions: ['pos.access'],
    badge: 'F1–F8',
  },
  {
    to: '/caja',
    label: 'Caja y Cortes',
    section: 'operacion',
    icon: Wallet,
    permissions: ['cash.manage'],
  },
  {
    to: '/ventas',
    label: 'Historial de Ventas',
    section: 'operacion',
    icon: ReceiptText,
    permissions: ['pos.access', 'reports.view'],
  },
  {
    to: '/clientes',
    label: 'Clientes y Crédito',
    section: 'operacion',
    icon: Users,
    permissions: ['customers.view'],
  },
  {
    to: '/productos',
    label: 'Productos y Precios',
    section: 'almacen',
    icon: Package,
    permissions: ['catalog.view'],
  },
  {
    to: '/kardex',
    label: 'Inventario y Kardex',
    section: 'almacen',
    icon: ClipboardList,
    permissions: ['inventory.view'],
  },
  {
    to: '/compras',
    label: 'Compras y Entradas',
    section: 'almacen',
    icon: Boxes,
    permissions: ['purchases.view', 'purchases.create'],
  },
  {
    to: '/proveedores',
    label: 'Proveedores',
    section: 'almacen',
    icon: Truck,
    permissions: ['suppliers.manage', 'purchases.view'],
  },
  {
    to: '/dashboard',
    label: 'Dashboard Ejecutivo',
    section: 'direccion',
    icon: LayoutDashboard,
    permissions: ['reports.view'],
  },
  {
    to: '/configuracion',
    label: 'Datos del Negocio',
    section: 'direccion',
    icon: Settings,
    permissions: ['settings.manage'],
  },
  {
    to: '/licencia',
    label: 'Suscripción y Licencia',
    section: 'direccion',
    icon: ShieldCheck,
    permissions: ['pos.access', 'catalog.view', 'reports.view'],
  },
];

const SECTION_TITLES: Record<NavItem['section'], string> = {
  operacion: 'Operación Comercial',
  almacen: 'Catálogo y Almacén',
  direccion: 'Reportes y Ajustes',
};

export function AppLayout() {
  const { user, activeCashSession, updateUser, logout, hasPermission } = useAuthStore();
  const { license, fetchLicenseStatus, syncLicense, setLicense } = useLicenseStore();
  const pushToast = useToastStore((s) => s.pushToast);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [syncingLic, setSyncingLic] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    let mounted = true;
    fetchLicenseStatus();

    apiClient
      .get<ApiEnvelope<{ user: User; active_cash_session: CashSession | null }>>('/auth/me')
      .then(({ data }) => {
        if (mounted) {
          updateUser(data.data.user, data.data.active_cash_session);
        }
      })
      .catch(() => {});

    const onUnauthorized = () => {
      logout();
      navigate('/login', { replace: true });
    };
    const onLicenseBlocked = (ev: Event) => {
      const custom = ev as CustomEvent<LicenseStatus>;
      if (custom.detail) {
        setLicense(custom.detail);
      }
    };
    window.addEventListener('pos:unauthorized', onUnauthorized);
    window.addEventListener('pos:license-blocked', onLicenseBlocked);
    return () => {
      mounted = false;
      window.removeEventListener('pos:unauthorized', onUnauthorized);
      window.removeEventListener('pos:license-blocked', onLicenseBlocked);
    };
  }, [fetchLicenseStatus, logout, navigate, setLicense, updateUser]);

  const handleQuickLicenseSync = async () => {
    setSyncingLic(true);
    try {
      const updated = await syncLicense();
      pushToast(updated.message, updated.can_transact ? 'success' : 'warning');
    } catch (err) {
      pushToast(extractErrorMessage(err), 'error');
    } finally {
      setSyncingLic(false);
    }
  };

  if (license && !license.can_read) {
    return <LicenseActivationScreen license={license} />;
  }

  const handleLogout = async () => {
    try {
      await apiClient.post('/auth/logout');
    } catch {
      // ignore
    } finally {
      logout();
      navigate('/login', { replace: true });
    }
  };

  const visibleNav = NAV_ITEMS.filter((item) => item.permissions.some((p) => hasPermission(p)));
  const sections: NavItem['section'][] = ['operacion', 'almacen', 'direccion'];

  const initials = (user?.name ?? 'U')
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

  const todayFormatted = new Intl.DateTimeFormat('es-MX', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(new Date());

  const renderSidebarContent = (onNavigate?: () => void) => (
    <>
      <div className="h-16 px-5 flex items-center gap-3 border-b border-white/[0.08]">
        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-indigo-700 flex items-center justify-center text-white shadow-md shadow-indigo-600/30 ring-1 ring-white/20 shrink-0">
          <Barcode className="w-5 h-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-extrabold text-white tracking-tight leading-none text-base">Kobra POS</p>
          <p className="text-[11px] text-slate-400 truncate mt-1 font-medium">{user?.tenant.name}</p>
        </div>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
        {sections.map((sec) => {
          const items = visibleNav.filter((i) => i.section === sec);
          if (items.length === 0) return null;
          return (
            <div key={sec}>
              <p className="px-3 mb-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-500">
                {SECTION_TITLES[sec]}
              </p>
              <div className="space-y-0.5">
                {items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      onClick={onNavigate}
                      className={({ isActive }) =>
                        `group flex items-center justify-between px-3 py-2.5 rounded-xl text-[13px] font-semibold transition-all ${
                          isActive
                            ? 'bg-gradient-to-r from-indigo-600 to-indigo-500 text-white shadow-md shadow-indigo-950/60'
                            : 'text-slate-400 hover:bg-white/[0.05] hover:text-white'
                        }`
                      }
                    >
                      <span className="flex items-center gap-3">
                        <Icon className="w-4 h-4 shrink-0" />
                        {item.label}
                      </span>
                      {item.badge && (
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-black/30 text-indigo-200 ring-1 ring-white/10">
                          {item.badge}
                        </span>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="p-3.5 m-3 rounded-2xl bg-white/[0.04] border border-white/[0.07]">
        <div className="flex items-center gap-2 text-[11px] text-slate-400 mb-2.5 pb-2 border-b border-white/[0.06]">
          <Building2 className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
          <span className="truncate font-semibold text-slate-300">{user?.branch.name}</span>
        </div>
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-300 font-bold text-xs flex items-center justify-center shrink-0">
              {initials}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-white truncate">{user?.name}</p>
              <p className="text-[11px] text-indigo-400 font-semibold">{user?.role.name}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Cerrar sesión"
            className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </>
  );

  return (
    <div className="min-h-screen flex bg-slate-100/80 text-slate-900">
      {/* Sidebar Desktop */}
      <aside className="hidden lg:flex lg:w-64 xl:w-68 flex-col bg-slate-950 text-slate-200 border-r border-slate-800/80 shrink-0">
        {renderSidebarContent()}
      </aside>

      {/* Drawer Móvil */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-72 max-w-[85vw] bg-slate-950 text-slate-200 flex flex-col z-10">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-4 top-5 p-1 text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
            {renderSidebarContent(() => setMobileOpen(false))}
          </aside>
        </div>
      )}

      {/* Área Principal */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 bg-white/85 backdrop-blur-md border-b border-slate-200/80 px-4 lg:px-7 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-slate-200 bg-white text-slate-700"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="hidden sm:flex items-center gap-2.5 text-sm">
              <span className="font-extrabold text-slate-900 tracking-tight">{user?.tenant.name}</span>
              <span className="text-slate-300">•</span>
              <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-600 text-xs font-semibold">
                {user?.branch.name}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden md:flex items-center gap-1.5 text-xs font-semibold text-slate-500 px-2.5 py-1.5 rounded-lg bg-slate-100/80 capitalize">
              <CalendarDays className="w-3.5 h-3.5 text-slate-400" />
              {todayFormatted}
            </div>

            {hasPermission('cash.manage') || hasPermission('pos.access') ? (
              activeCashSession ? (
                <Link
                  to="/caja"
                  className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-50 border border-emerald-200/90 text-emerald-800 text-xs font-bold hover:bg-emerald-100 transition-colors shadow-2xs"
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>{activeCashSession.cash_register?.name ?? 'Caja Activa'}</span>
                  <span className="hidden md:inline text-emerald-700 tabular-nums">
                    • {formatCurrency(activeCashSession.expected_cash)}
                  </span>
                </Link>
              ) : (
                <Link
                  to="/caja"
                  className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-50 border border-amber-300/90 text-amber-900 text-xs font-bold hover:bg-amber-100 transition-colors shadow-2xs"
                >
                  <History className="w-3.5 h-3.5 text-amber-600" />
                  <span>Turno Cerrado — Abrir Caja</span>
                </Link>
              )
            ) : null}
          </div>
        </header>

        {license?.warning_banner && (
          <div
            className={`px-4 lg:px-7 py-2.5 border-b flex flex-wrap items-center justify-between gap-3 text-xs font-semibold ${
              !license.can_transact
                ? 'bg-rose-600 text-white border-rose-700'
                : license.state === 'grace'
                ? 'bg-amber-500 text-slate-950 border-amber-600'
                : 'bg-amber-50 text-amber-900 border-amber-200'
            }`}
          >
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>{license.warning_banner}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={syncingLic}
                onClick={handleQuickLicenseSync}
                className={`px-3 py-1 rounded-lg font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                  !license.can_transact
                    ? 'bg-white text-rose-700 hover:bg-rose-50'
                    : 'bg-slate-900 text-white hover:bg-slate-800'
                }`}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingLic ? 'animate-spin' : ''}`} />
                {syncingLic ? 'Verificando...' : 'Ya renové / Sincronizar Licencia'}
              </button>
              <Link to="/licencia" className="underline font-bold">
                Ver detalles
              </Link>
            </div>
          </div>
        )}

        <main className="flex-1 overflow-x-hidden p-4 sm:p-6 lg:p-7 max-w-[1600px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
