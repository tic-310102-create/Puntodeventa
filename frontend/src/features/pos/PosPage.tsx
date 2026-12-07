import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Banknote,
  Barcode,
  Clock,
  CreditCard,
  Landmark,
  Minus,
  PauseCircle,
  Percent,
  PlayCircle,
  Plus,
  Search,
  ShoppingCart,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiClient, extractErrorMessage } from '../../api/client';
import { ThermalTicketModal } from '../../components/print/ThermalTicketModal';
import { useBarcodeScanner } from '../../hooks/useBarcodeScanner';
import { useAuthStore } from '../../stores/authStore';
import { usePosCartStore } from '../../stores/posCartStore';
import { useToastStore } from '../../stores/toastStore';
import type { ApiEnvelope, Category, Customer, PaymentMethod, Product, Sale } from '../../types';
import { formatCurrency, formatQuantity, roundMoney } from '../../utils/format';

const QUICK_BILLS = [20, 50, 100, 200, 500, 1000];

export function PosPage() {
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<number | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [heldModalOpen, setHeldModalOpen] = useState(false);
  const [qtyModalOpen, setQtyModalOpen] = useState(false);
  const [qtyDraft, setQtyDraft] = useState('1');
  const [discountModalOpen, setDiscountModalOpen] = useState(false);
  const [discountDraft, setDiscountDraft] = useState('0');
  const [completedSale, setCompletedSale] = useState<Sale | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Estado del modal de cobro
  const [paymentMode, setPaymentMode] = useState<'single' | 'mixed'>('single');
  const [singleMethod, setSingleMethod] = useState<PaymentMethod>('cash');
  const [cashTendered, setCashTendered] = useState('');
  const [paymentRef, setPaymentRef] = useState('');
  const [mixedCash, setMixedCash] = useState('');
  const [mixedCard, setMixedCard] = useState('');
  const [mixedTransfer, setMixedTransfer] = useState('');
  const [mixedCardRef, setMixedCardRef] = useState('');

  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.pushToast);
  const { activeCashSession, setActiveCashSession, hasPermission } = useAuthStore();

  const {
    items,
    selectedCustomer,
    globalDiscount,
    notes,
    selectedProductId,
    heldTickets,
    addProduct,
    updateQuantity,
    updateItemDiscount,
    removeItem,
    setSelectedCustomer,
    setGlobalDiscount,
    setNotes,
    setSelectedProductId,
    clearCart,
    holdCurrentCart,
    resumeHeldTicket,
    deleteHeldTicket,
    getTotals,
  } = usePosCartStore();

  const totals = getTotals();

  // Catálogo activo para búsqueda instantánea en caja
  const { data: productsData, isLoading: loadingProducts } = useQuery({
    queryKey: ['pos-products'],
    queryFn: async () => {
      const { data } = await apiClient.get<ApiEnvelope<Product[]>>('/products', {
        params: { active_only: true, per_page: 200 },
      });
      return data.data;
    },
  });

  const { data: categoriesData } = useQuery({
    queryKey: ['categories'],
    queryFn: async () => {
      const { data } = await apiClient.get<ApiEnvelope<Category[]>>('/categories');
      return data.data;
    },
  });

  const { data: customersData } = useQuery({
    queryKey: ['customers-list'],
    queryFn: async () => {
      const { data } = await apiClient.get<ApiEnvelope<Customer[]>>('/customers', {
        params: { per_page: 100 },
      });
      return data.data;
    },
  });

  // Seleccionar Cliente Mostrador por defecto
  useEffect(() => {
    if (!selectedCustomer && customersData && customersData.length > 0) {
      const walkIn = customersData.find((c) => c.is_default) ?? customersData[0];
      setSelectedCustomer(walkIn);
    }
  }, [customersData, selectedCustomer, setSelectedCustomer]);

  const handleAddProductValidation = useCallback(
    (product: Product) => {
      const existing = items.find((i) => i.product.id === product.id);
      const nextQty = (existing?.quantity ?? 0) + 1;
      if (product.track_stock && nextQty > product.stock) {
        pushToast(`Stock insuficiente de "${product.name}" (Disponible: ${product.stock})`, 'warning');
        return;
      }
      addProduct(product, 1);
    },
    [addProduct, items, pushToast]
  );

  // Escaneo directo por código de barras (lector HID o Enter exacto)
  const handleBarcodeLookup = useCallback(
    async (rawCode: string) => {
      const code = rawCode.trim();
      if (!code) return;

      const localMatch = productsData?.find(
        (p) => p.barcode === code || p.sku.toLowerCase() === code.toLowerCase()
      );
      if (localMatch) {
        handleAddProductValidation(localMatch);
        setSearch('');
        return;
      }

      try {
        const { data } = await apiClient.get<ApiEnvelope<Product>>('/products/lookup', {
          params: { code },
        });
        handleAddProductValidation(data.data);
        setSearch('');
      } catch (err) {
        pushToast(extractErrorMessage(err, `Código "${code}" no encontrado`), 'error');
      }
    },
    [handleAddProductValidation, productsData, pushToast]
  );

  useBarcodeScanner(handleBarcodeLookup, !checkoutOpen && !qtyModalOpen && !discountModalOpen);

  const openCheckoutModal = useCallback(() => {
    if (items.length === 0) {
      pushToast('Agrega al menos un producto al carrito antes de cobrar.', 'warning');
      return;
    }
    if (!activeCashSession) {
      pushToast('Debes abrir un turno de caja antes de registrar ventas.', 'error');
      return;
    }
    setPaymentMode('single');
    setSingleMethod('cash');
    setCashTendered(totals.total.toFixed(2));
    setPaymentRef('');
    setMixedCash('');
    setMixedCard('');
    setMixedTransfer('');
    setMixedCardRef('');
    setCheckoutOpen(true);
  }, [activeCashSession, items.length, pushToast, totals.total]);

  // Atajos de teclado estilo SICAR (F1, F2, F4, F6, F8)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F1') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (e.key === 'F2') {
        e.preventDefault();
        const selected = items.find((i) => i.product.id === selectedProductId) ?? items[items.length - 1];
        if (selected) {
          setSelectedProductId(selected.product.id);
          setQtyDraft(String(selected.quantity));
          setQtyModalOpen(true);
        }
      } else if (e.key === 'F4') {
        e.preventDefault();
        if (items.length > 0 && hasPermission('pos.discount')) {
          setDiscountDraft(String(globalDiscount));
          setDiscountModalOpen(true);
        }
      } else if (e.key === 'F6') {
        e.preventDefault();
        if (items.length > 0) {
          holdCurrentCart();
          pushToast('Venta puesta en espera.', 'info');
        } else if (heldTickets.length > 0) {
          setHeldModalOpen(true);
        }
      } else if (e.key === 'F8') {
        e.preventDefault();
        openCheckoutModal();
      } else if (e.key === 'Escape') {
        setCheckoutOpen(false);
        setQtyModalOpen(false);
        setDiscountModalOpen(false);
        setHeldModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    globalDiscount,
    hasPermission,
    heldTickets.length,
    holdCurrentCart,
    items,
    openCheckoutModal,
    pushToast,
    selectedProductId,
    setSelectedProductId,
  ]);

  const filteredProducts = useMemo(() => {
    const list = productsData ?? [];
    return list.filter((p) => {
      if (selectedCategory && p.category_id !== selectedCategory) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase().trim();
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.includes(q))
      );
    });
  }, [productsData, search, selectedCategory]);

  const singleChange = useMemo(() => {
    if (paymentMode !== 'single' || singleMethod !== 'cash') return 0;
    const tendered = Number(cashTendered || 0);
    return Math.max(0, roundMoney(tendered - totals.total));
  }, [cashTendered, paymentMode, singleMethod, totals.total]);

  const mixedSummary = useMemo(() => {
    const c = roundMoney(Number(mixedCash || 0));
    const card = roundMoney(Number(mixedCard || 0));
    const tr = roundMoney(Number(mixedTransfer || 0));
    const nonCash = roundMoney(card + tr);
    const cashNeeded = Math.max(0, roundMoney(totals.total - nonCash));
    const totalEntered = roundMoney(c + nonCash);
    const remaining = Math.max(0, roundMoney(totals.total - totalEntered));
    const change = c > cashNeeded ? roundMoney(c - cashNeeded) : 0;
    return { c, card, tr, nonCash, cashNeeded, totalEntered, remaining, change };
  }, [mixedCard, mixedCash, mixedTransfer, totals.total]);

  const handleConfirmSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    let paymentsPayload: {
      payment_method: PaymentMethod;
      amount: number;
      amount_tendered?: number;
      reference?: string | null;
    }[] = [];

    if (paymentMode === 'single') {
      if (singleMethod === 'cash') {
        const tendered = roundMoney(Number(cashTendered || 0));
        if (tendered < totals.total) {
          pushToast('El efectivo recibido es menor al total a cobrar.', 'error');
          return;
        }
        paymentsPayload = [
          {
            payment_method: 'cash',
            amount: totals.total,
            amount_tendered: tendered,
          },
        ];
      } else {
        paymentsPayload = [
          {
            payment_method: singleMethod,
            amount: totals.total,
            amount_tendered: totals.total,
            reference: paymentRef.trim() || null,
          },
        ];
      }
    } else {
      const { c, card, tr, nonCash, cashNeeded, remaining } = mixedSummary;
      if (nonCash > totals.total) {
        pushToast('Los pagos con tarjeta/transferencia no pueden exceder el total.', 'error');
        return;
      }
      if (remaining > 0.009) {
        pushToast(`Faltan ${formatCurrency(remaining)} por cubrir en el pago mixto.`, 'error');
        return;
      }
      if (cashNeeded > 0 && c > 0) {
        paymentsPayload.push({
          payment_method: 'cash',
          amount: cashNeeded,
          amount_tendered: c,
        });
      }
      if (card > 0) {
        paymentsPayload.push({
          payment_method: 'card',
          amount: card,
          amount_tendered: card,
          reference: mixedCardRef.trim() || null,
        });
      }
      if (tr > 0) {
        paymentsPayload.push({
          payment_method: 'transfer',
          amount: tr,
          amount_tendered: tr,
          reference: mixedCardRef.trim() || null,
        });
      }
    }

    setSubmitting(true);
    try {
      const { data } = await apiClient.post<ApiEnvelope<Sale>>('/sales', {
        cash_session_id: activeCashSession?.id ?? null,
        customer_id: selectedCustomer?.id ?? null,
        global_discount: globalDiscount,
        notes: notes.trim() || null,
        items: items.map((item) => ({
          product_id: item.product.id,
          quantity: item.quantity,
          unit_price: item.unitPrice,
          discount_amount: item.discountAmount,
        })),
        payments: paymentsPayload,
      });

      const createdSale = data.data;
      clearCart();
      setCheckoutOpen(false);
      setCompletedSale(createdSale);
      pushToast(`Venta ${createdSale.folio} cobrada exitosamente.`, 'success');

      // Refrescar stock y estado de caja en paralelo
      queryClient.invalidateQueries({ queryKey: ['pos-products'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      apiClient.get('/cash-sessions/status').then((res) => {
        setActiveCashSession(res.data.data.active_session);
      });
    } catch (err) {
      pushToast(extractErrorMessage(err, 'No se pudo procesar la venta'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Alerta si no hay caja abierta */}
      {!activeCashSession && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-amber-900 text-sm">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
            <span>
              <strong>Caja cerrada:</strong> Para poder cobrar ventas debes realizar primero la apertura de turno con
              fondo inicial.
            </span>
          </div>
          <Link
            to="/caja"
            className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold shrink-0"
          >
            Abrir Caja Ahora
          </Link>
        </div>
      )}

      {/* Barra rápida de atajos de teclado */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl px-4 py-2.5 shadow-xs">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-slate-100 font-medium">
            <kbd className="font-mono font-bold text-indigo-600">F1</kbd> Buscar / Escáner
          </span>
          <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-slate-100 font-medium">
            <kbd className="font-mono font-bold text-indigo-600">F2</kbd> Cantidad / Granel
          </span>
          <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-slate-100 font-medium">
            <kbd className="font-mono font-bold text-indigo-600">F4</kbd> Descuento Global
          </span>
          <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-slate-100 font-medium">
            <kbd className="font-mono font-bold text-indigo-600">F6</kbd> Ticket en Espera
          </span>
          <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-indigo-50 text-indigo-800 font-semibold">
            <kbd className="font-mono font-bold text-indigo-600">F8</kbd> Cobrar Venta
          </span>
        </div>

        <div className="flex items-center gap-2">
          {heldTickets.length > 0 && (
            <button
              type="button"
              onClick={() => setHeldModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-100 text-amber-900 text-xs font-semibold hover:bg-amber-200 cursor-pointer"
            >
              <Clock className="w-3.5 h-3.5" />
              En espera ({heldTickets.length})
            </button>
          )}
        </div>
      </div>

      {/* Layout Principal POS: Izquierda Catálogo / Derecha Carrito */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Panel Izquierdo: Buscador + Categorías + Productos */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex flex-col gap-4">
          <div className="relative">
            <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              ref={searchInputRef}
              type="text"
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && search.trim()) {
                  e.preventDefault();
                  // Si hay coincidencia exacta de código/SKU o un único resultado filtrado, agregar directo
                  const q = search.trim();
                  const exact = productsData?.find(
                    (p) => p.barcode === q || p.sku.toLowerCase() === q.toLowerCase()
                  );
                  if (exact) {
                    handleAddProductValidation(exact);
                    setSearch('');
                  } else if (filteredProducts.length === 1) {
                    handleAddProductValidation(filteredProducts[0]);
                    setSearch('');
                  } else {
                    handleBarcodeLookup(q);
                  }
                }
              }}
              placeholder="Escanea código de barras (750...) o busca por nombre / SKU y presiona Enter..."
              className="w-full pl-11 pr-10 py-3 rounded-xl bg-slate-50 border border-slate-300 text-sm font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Filtros de categoría */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCategory(null)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 transition-colors cursor-pointer ${
                selectedCategory === null
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Todos ({productsData?.length ?? 0})
            </button>
            {categoriesData?.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 transition-colors cursor-pointer ${
                  selectedCategory === cat.id
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>

          {/* Grid de Productos */}
          {loadingProducts ? (
            <div className="py-20 text-center text-sm text-slate-500 font-medium">
              Cargando catálogo de la sucursal...
            </div>
          ) : (productsData?.length ?? 0) === 0 ? (
            <div className="py-14 px-6 text-center rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/60 flex flex-col items-center max-w-md mx-auto my-4">
              <div className="w-12 h-12 rounded-2xl bg-indigo-100 text-indigo-600 flex items-center justify-center mb-3">
                <Plus className="w-6 h-6" />
              </div>
              <h3 className="text-base font-extrabold text-slate-900">Tu catálogo aún no tiene productos</h3>
              <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                El sistema está limpio y listo para tu negocio. Registra tus categorías y primeros productos para
                comenzar a escanear y cobrar en caja.
              </p>
              {hasPermission('catalog.manage') && (
                <Link
                  to="/productos"
                  className="mt-4 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-sm transition-colors"
                >
                  Ir a Dar de Alta Productos →
                </Link>
              )}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-500">
              No se encontraron coincidencias para "{search}".
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[62vh] overflow-y-auto pr-1">
              {filteredProducts.map((product) => {
                const outOfStock = product.track_stock && product.stock <= 0;
                return (
                  <button
                    key={product.id}
                    type="button"
                    disabled={outOfStock}
                    onClick={() => handleAddProductValidation(product)}
                    className={`group text-left p-3.5 rounded-2xl border transition-all flex flex-col justify-between gap-2.5 ${
                      outOfStock
                        ? 'bg-slate-50 border-slate-200 opacity-55 cursor-not-allowed'
                        : 'bg-white border-slate-200/90 hover:border-indigo-500 hover:shadow-md hover:shadow-indigo-950/5 cursor-pointer active:scale-[0.99]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1 text-[11px] text-slate-400 font-mono">
                        <span className="truncate">{product.sku}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full font-sans text-[10px] font-bold tabular-nums ${
                            outOfStock
                              ? 'bg-rose-100 text-rose-700'
                              : product.is_low_stock
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {formatQuantity(product.stock, product.unit?.allows_decimals)} {product.unit?.code}
                        </span>
                      </div>
                      <p className="font-bold text-xs sm:text-sm text-slate-900 line-clamp-2 mt-1.5 leading-snug group-hover:text-indigo-700 transition-colors">
                        {product.name}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex items-baseline justify-between gap-1">
                      <span className="font-extrabold text-base text-slate-900 tabular-nums">
                        {formatCurrency(product.sale_price)}
                      </span>
                      {(product.wholesale_price || (product.price_tiers && product.price_tiers.length > 0)) && (
                        <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md">
                          Mayoreo
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Panel Derecho: Ticket / Carrito Activo */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-2xl shadow-xs flex flex-col overflow-hidden">
          {/* Selector de Cliente */}
          <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <UserCheck className="w-4 h-4 text-indigo-600 shrink-0" />
              <select
                value={selectedCustomer?.id ?? ''}
                onChange={(e) => {
                  const found = customersData?.find((c) => c.id === Number(e.target.value)) ?? null;
                  setSelectedCustomer(found);
                }}
                className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {customersData?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {!c.is_default && c.credit_limit > 0
                      ? ` — Créd. Disp: ${formatCurrency(c.credit_limit - c.current_balance)}`
                      : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              {items.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      holdCurrentCart();
                      pushToast('Ticket guardado en espera (F6)', 'info');
                    }}
                    title="Poner venta en espera (F6)"
                    className="p-2 rounded-lg border border-slate-300 bg-white text-slate-600 hover:text-indigo-600 hover:border-indigo-300 cursor-pointer"
                  >
                    <PauseCircle className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={clearCart}
                    title="Vaciar carrito"
                    className="p-2 rounded-lg border border-slate-300 bg-white text-slate-600 hover:text-rose-600 hover:border-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Lista de Partidas en Carrito */}
          <div className="divide-y divide-slate-100 max-h-[42vh] overflow-y-auto">
            {items.length === 0 ? (
              <div className="py-16 px-6 text-center flex flex-col items-center gap-2 text-slate-400">
                <ShoppingCart className="w-10 h-10 stroke-[1.5]" />
                <p className="text-sm font-medium text-slate-500">Carrito vacío</p>
                <p className="text-xs">Escanea un código de barras o haz clic en un producto para iniciar la venta.</p>
              </div>
            ) : (
              items.map((item) => {
                const isSelected = selectedProductId === item.product.id;
                const lineNet = Math.max(0, roundMoney(item.quantity * item.unitPrice - item.discountAmount));
                const step = item.product.unit?.allows_decimals ? 0.25 : 1;

                return (
                  <div
                    key={item.product.id}
                    onClick={() => setSelectedProductId(item.product.id)}
                    className={`p-3.5 transition-colors ${isSelected ? 'bg-indigo-50/50' : 'hover:bg-slate-50'}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-900 leading-snug">{item.product.name}</p>
                        <div className="flex flex-wrap items-center gap-2 mt-0.5 text-xs text-slate-500">
                          <span>{formatCurrency(item.unitPrice)} / {item.product.unit?.code}</span>
                          {item.appliedTierName && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                              <Sparkles className="w-2.5 h-2.5" /> {item.appliedTierName}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="font-bold text-sm text-slate-900">{formatCurrency(lineNet)}</p>
                        {item.discountAmount > 0 && (
                          <p className="text-[11px] text-rose-600 font-medium">
                            Desc: -{formatCurrency(item.discountAmount)}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <div className="inline-flex items-center rounded-lg border border-slate-300 bg-white">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            updateQuantity(item.product.id, roundMoney(item.quantity - step));
                          }}
                          className="p-1.5 text-slate-600 hover:text-indigo-600 cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <input
                          type="number"
                          step={item.product.unit?.allows_decimals ? '0.001' : '1'}
                          min="0.001"
                          value={item.quantity}
                          onChange={(e) => {
                            const next = Number(e.target.value);
                            if (Number.isFinite(next) && next > 0) {
                              if (item.product.track_stock && next > item.product.stock) {
                                pushToast(`Stock máximo disponible: ${item.product.stock}`, 'warning');
                                return;
                              }
                              updateQuantity(item.product.id, next);
                            }
                          }}
                          className="w-16 text-center text-xs font-bold text-slate-900 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const next = roundMoney(item.quantity + step);
                            if (item.product.track_stock && next > item.product.stock) {
                              pushToast(`Stock máximo disponible: ${item.product.stock}`, 'warning');
                              return;
                            }
                            updateQuantity(item.product.id, next);
                          }}
                          className="p-1.5 text-slate-600 hover:text-indigo-600 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        {hasPermission('pos.discount') && (
                          <div className="flex items-center gap-1 text-xs">
                            <span className="text-slate-400">-$</span>
                            <input
                              type="number"
                              min="0"
                              step="0.50"
                              placeholder="Desc."
                              value={item.discountAmount || ''}
                              onChange={(e) => updateItemDiscount(item.product.id, Number(e.target.value || 0))}
                              className="w-16 px-2 py-1 rounded border border-slate-200 text-xs text-right bg-white"
                            />
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeItem(item.product.id);
                          }}
                          className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Resumen Financiero y Botón Cobrar */}
          <div className="p-4 bg-slate-900 text-white mt-auto space-y-3">
            <div className="space-y-1 text-xs text-slate-300">
              <div className="flex justify-between">
                <span>
                  Partidas ({totals.itemsCount}) • Unidades ({totals.totalUnits})
                </span>
                <span>Subtotal: {formatCurrency(totals.subtotal)}</span>
              </div>
              <div className="flex justify-between items-center">
                <button
                  type="button"
                  onClick={() => {
                    if (hasPermission('pos.discount')) {
                      setDiscountDraft(String(globalDiscount));
                      setDiscountModalOpen(true);
                    }
                  }}
                  className="inline-flex items-center gap-1 text-indigo-300 hover:text-indigo-200 underline cursor-pointer"
                >
                  <Percent className="w-3 h-3" /> Descuento total (F4):
                </button>
                <span className={totals.discountTotal > 0 ? 'text-amber-400 font-semibold' : ''}>
                  -{formatCurrency(totals.discountTotal)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>IVA Desglosado:</span>
                <span>{formatCurrency(totals.taxTotal)}</span>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-800 flex items-baseline justify-between">
              <span className="text-sm font-bold uppercase tracking-wider text-slate-300">Total a Pagar</span>
              <span className="text-3xl font-extrabold tracking-tight text-emerald-400">
                {formatCurrency(totals.total)}
              </span>
            </div>

            <button
              type="button"
              disabled={items.length === 0 || !activeCashSession}
              onClick={openCheckoutModal}
              className="w-full py-3.5 px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 font-extrabold text-base flex items-center justify-center gap-2 shadow-lg transition-colors cursor-pointer"
            >
              <Barcode className="w-5 h-5" />
              COBRAR VENTA (F8)
            </button>
          </div>
        </div>
      </div>

      {/* Modal F2: Ajustar Cantidad / Granel */}
      {qtyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (selectedProductId) {
                const target = items.find((i) => i.product.id === selectedProductId);
                const val = Number(qtyDraft);
                if (target && val > 0) {
                  if (target.product.track_stock && val > target.product.stock) {
                    pushToast(`Stock disponible insuficiente (${target.product.stock})`, 'warning');
                    return;
                  }
                  updateQuantity(selectedProductId, val);
                }
              }
              setQtyModalOpen(false);
            }}
            className="bg-white rounded-2xl p-6 w-full max-w-sm shadow-2xl space-y-4"
          >
            <h3 className="font-bold text-lg text-slate-900">Ajustar Cantidad (F2)</h3>
            <input
              type="number"
              step="0.001"
              min="0.001"
              autoFocus
              value={qtyDraft}
              onChange={(e) => setQtyDraft(e.target.value)}
              className="w-full px-4 py-3 rounded-xl border border-slate-300 text-2xl font-bold text-center focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setQtyModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold cursor-pointer"
              >
                Aplicar
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal F4: Descuento Global */}
      {discountModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setGlobalDiscount(Number(discountDraft || 0));
              setDiscountModalOpen(false);
            }}
            className="bg-white rounded-2xl p-6 w-full max-w-sm shadow-2xl space-y-4"
          >
            <h3 className="font-bold text-lg text-slate-900">Descuento Global en MXN (F4)</h3>
            <input
              type="number"
              step="0.50"
              min="0"
              autoFocus
              value={discountDraft}
              onChange={(e) => setDiscountDraft(e.target.value)}
              className="w-full px-4 py-3 rounded-xl border border-slate-300 text-2xl font-bold text-center focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDiscountModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold cursor-pointer"
              >
                Aplicar Descuento
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal F6: Ventas en Espera */}
      {heldModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="bg-white rounded-2xl p-6 w-full max-w-md shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg text-slate-900">Tickets en Espera</h3>
              <button type="button" onClick={() => setHeldModalOpen(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {heldTickets.map((t) => (
                <div
                  key={t.id}
                  className="p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-3"
                >
                  <div>
                    <p className="font-semibold text-sm">{t.label}</p>
                    <p className="text-xs text-slate-500">{t.items.length} partidas</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        resumeHeldTicket(t.id);
                        setHeldModalOpen(false);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <PlayCircle className="w-3.5 h-3.5" /> Retomar
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteHeldTicket(t.id)}
                      className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modal F8: Cobro de Venta (Efectivo, Tarjeta, Transferencia, Crédito y Pago Mixto) */}
      {checkoutOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 overflow-y-auto">
          <form
            onSubmit={handleConfirmSale}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl overflow-hidden my-auto"
          >
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h3 className="font-bold text-lg">Cobrar Venta</h3>
                <p className="text-xs text-slate-400">Cliente: {selectedCustomer?.name ?? 'Público en General'}</p>
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-400 uppercase">Total a Cobrar</p>
                <p className="text-2xl font-extrabold text-emerald-400">{formatCurrency(totals.total)}</p>
              </div>
            </div>

            <div className="p-6 space-y-5">
              {/* Selector Pago Único vs Pago Mixto */}
              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100">
                <button
                  type="button"
                  onClick={() => setPaymentMode('single')}
                  className={`py-2 rounded-lg text-xs font-bold uppercase tracking-wide cursor-pointer ${
                    paymentMode === 'single' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Pago Simple
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMode('mixed')}
                  className={`py-2 rounded-lg text-xs font-bold uppercase tracking-wide cursor-pointer ${
                    paymentMode === 'mixed' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Pago Mixto (Combinado)
                </button>
              </div>

              {paymentMode === 'single' ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      { id: 'cash' as const, label: 'Efectivo', icon: Banknote },
                      { id: 'card' as const, label: 'Tarjeta', icon: CreditCard },
                      { id: 'transfer' as const, label: 'Transferencia', icon: Landmark },
                      { id: 'credit' as const, label: 'Crédito', icon: UserCheck },
                    ].map((m) => {
                      const Icon = m.icon;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setSingleMethod(m.id)}
                          className={`p-3 rounded-xl border flex flex-col items-center gap-1.5 text-xs font-bold cursor-pointer ${
                            singleMethod === m.id
                              ? 'bg-indigo-600 border-indigo-600 text-white shadow-sm'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <Icon className="w-5 h-5" />
                          {m.label}
                        </button>
                      );
                    })}
                  </div>

                  {singleMethod === 'cash' ? (
                    <div className="space-y-3">
                      <label className="block text-xs font-bold uppercase text-slate-600">
                        Efectivo Recibido del Cliente
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min={totals.total}
                        autoFocus
                        value={cashTendered}
                        onChange={(e) => setCashTendered(e.target.value)}
                        className="w-full px-4 py-3 rounded-xl border-2 border-indigo-500 text-2xl font-extrabold text-slate-900 text-right focus:outline-none"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setCashTendered(totals.total.toFixed(2))}
                          className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                        >
                          Exacto
                        </button>
                        {QUICK_BILLS.map((bill) => (
                          <button
                            key={bill}
                            type="button"
                            onClick={() => setCashTendered(String(bill))}
                            className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-xs font-bold text-emerald-800 cursor-pointer"
                          >
                            ${bill}
                          </button>
                        ))}
                      </div>
                      <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between">
                        <span className="text-sm font-bold text-emerald-900">CAMBIO A ENTREGAR:</span>
                        <span className="text-2xl font-extrabold text-emerald-700">{formatCurrency(singleChange)}</span>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {singleMethod === 'credit' && selectedCustomer?.is_default && (
                        <p className="text-xs text-rose-600 font-semibold bg-rose-50 p-3 rounded-xl border border-rose-200">
                          Selecciona un cliente registrado con línea de crédito antes de cobrar a crédito.
                        </p>
                      )}
                      <div>
                        <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                          Referencia / Folio de Autorización (Opcional)
                        </label>
                        <input
                          type="text"
                          value={paymentRef}
                          onChange={(e) => setPaymentRef(e.target.value)}
                          placeholder="Ej. AUT-92831 o clave de rastreo SPEI"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                        />
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Efectivo Recibido ($)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={mixedCash}
                        onChange={(e) => setMixedCash(e.target.value)}
                        placeholder="0.00"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Monto en Tarjeta ($)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={mixedCard}
                        onChange={(e) => setMixedCard(e.target.value)}
                        placeholder="0.00"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Transferencia ($)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={mixedTransfer}
                        onChange={(e) => setMixedTransfer(e.target.value)}
                        placeholder="0.00"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold text-sm"
                      />
                    </div>
                  </div>
                  <input
                    type="text"
                    value={mixedCardRef}
                    onChange={(e) => setMixedCardRef(e.target.value)}
                    placeholder="Referencia voucher / SPEI (opcional)"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
                  />
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs font-semibold">
                    <span>
                      Por cubrir:{' '}
                      <strong className={mixedSummary.remaining > 0 ? 'text-rose-600' : 'text-emerald-600'}>
                        {formatCurrency(mixedSummary.remaining)}
                      </strong>
                    </span>
                    <span>
                      Cambio efectivo:{' '}
                      <strong className="text-emerald-700 text-base">{formatCurrency(mixedSummary.change)}</strong>
                    </span>
                  </div>
                </div>
              )}

              <div>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Nota opcional en el ticket..."
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setCheckoutOpen(false)}
                className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-semibold text-sm cursor-pointer"
              >
                Cancelar (ESC)
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-sm shadow-md cursor-pointer"
              >
                {submitting ? 'Registrando Venta...' : `Confirmar y Generar Ticket (${formatCurrency(totals.total)})`}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal de Ticket Térmico Imprimible tras cobrar */}
      <ThermalTicketModal sale={completedSale} onClose={() => setCompletedSale(null)} />
    </div>
  );
}
