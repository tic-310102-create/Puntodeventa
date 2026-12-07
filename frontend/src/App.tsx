import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/layout/AppLayout';
import { ToastContainer } from './components/ui/ToastContainer';
import { LoginPage } from './features/auth/LoginPage';
import { CashRegisterPage } from './features/cash-register/CashRegisterPage';
import { ProductsPage } from './features/catalog/ProductsPage';
import { CustomersPage } from './features/customers/CustomersPage';
import { KardexPage } from './features/inventory/KardexPage';
import { LicensePage } from './features/licensing/LicensePage';
import { PosPage } from './features/pos/PosPage';
import { SalesHistoryPage } from './features/pos/SalesHistoryPage';
import { PurchasesPage } from './features/purchases/PurchasesPage';
import { SuppliersPage } from './features/purchases/SuppliersPage';
import { DashboardPage } from './features/reports/DashboardPage';
import { SettingsPage } from './features/settings/SettingsPage';
import { useAuthStore } from './stores/authStore';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

function ProtectedRoutes() {
  const token = useAuthStore((s) => s.token);
  const user = useAuthStore((s) => s.user);

  if (!token || !user) {
    return <Navigate to="/login" replace />;
  }

  return <AppLayout />;
}

function DefaultRedirect() {
  const user = useAuthStore((s) => s.user);
  if (!user) return <Navigate to="/login" replace />;
  if (user.role.slug === 'warehouse') return <Navigate to="/productos" replace />;
  return <Navigate to="/pos" replace />;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<ProtectedRoutes />}>
            <Route path="/" element={<DefaultRedirect />} />
            <Route path="/pos" element={<PosPage />} />
            <Route path="/ventas" element={<SalesHistoryPage />} />
            <Route path="/caja" element={<CashRegisterPage />} />
            <Route path="/productos" element={<ProductsPage />} />
            <Route path="/kardex" element={<KardexPage />} />
            <Route path="/compras" element={<PurchasesPage />} />
            <Route path="/proveedores" element={<SuppliersPage />} />
            <Route path="/clientes" element={<CustomersPage />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/configuracion" element={<SettingsPage />} />
            <Route path="/licencia" element={<LicensePage />} />
          </Route>
          <Route path="*" element={<DefaultRedirect />} />
        </Routes>
        <ToastContainer />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
