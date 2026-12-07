import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Customer, Product } from '../types';
import { roundMoney } from '../utils/format';

export interface CartItem {
  product: Product;
  quantity: number;
  unitPrice: number;
  discountAmount: number;
  appliedTierName: string | null;
}

export interface HeldTicket {
  id: string;
  label: string;
  createdAt: string;
  items: CartItem[];
  customer: Customer | null;
  globalDiscount: number;
  notes: string;
}

export interface CartTotals {
  itemsCount: number;
  totalUnits: number;
  subtotal: number;
  lineDiscounts: number;
  globalDiscount: number;
  discountTotal: number;
  taxTotal: number;
  total: number;
}

const resolveUnitPrice = (product: Product, quantity: number): { unitPrice: number; tierName: string | null } => {
  let bestPrice = Number(product.sale_price);
  let bestTier: string | null = null;

  if (product.wholesale_min_qty && product.wholesale_price && quantity >= Number(product.wholesale_min_qty)) {
    if (Number(product.wholesale_price) < bestPrice) {
      bestPrice = Number(product.wholesale_price);
      bestTier = 'Mayoreo';
    }
  }

  if (product.price_tiers && product.price_tiers.length > 0) {
    const eligible = product.price_tiers
      .filter((t) => quantity >= Number(t.min_quantity))
      .sort((a, b) => Number(b.min_quantity) - Number(a.min_quantity));

    if (eligible.length > 0 && Number(eligible[0].unit_price) < Number(product.sale_price)) {
      if (Number(eligible[0].unit_price) <= bestPrice || bestTier === null) {
        bestPrice = Number(eligible[0].unit_price);
        bestTier = eligible[0].name;
      }
    }
  }

  return { unitPrice: bestPrice, tierName: bestTier };
};

interface PosCartState {
  items: CartItem[];
  selectedCustomer: Customer | null;
  globalDiscount: number;
  notes: string;
  selectedProductId: number | null;
  heldTickets: HeldTicket[];
  addProduct: (product: Product, qtyToAdd?: number) => void;
  updateQuantity: (productId: number, quantity: number) => void;
  updateItemDiscount: (productId: number, discountAmount: number) => void;
  removeItem: (productId: number) => void;
  setSelectedCustomer: (customer: Customer | null) => void;
  setGlobalDiscount: (discount: number) => void;
  setNotes: (notes: string) => void;
  setSelectedProductId: (productId: number | null) => void;
  clearCart: () => void;
  holdCurrentCart: (label?: string) => boolean;
  resumeHeldTicket: (ticketId: string) => void;
  deleteHeldTicket: (ticketId: string) => void;
  getTotals: () => CartTotals;
}

export const usePosCartStore = create<PosCartState>()(
  persist(
    (set, get) => ({
      items: [],
      selectedCustomer: null,
      globalDiscount: 0,
      notes: '',
      selectedProductId: null,
      heldTickets: [],

      addProduct: (product, qtyToAdd = 1) => {
        const items = [...get().items];
        const idx = items.findIndex((i) => i.product.id === product.id);
        if (idx >= 0) {
          const nextQty = roundMoney(items[idx].quantity + qtyToAdd);
          const { unitPrice, tierName } = resolveUnitPrice(product, nextQty);
          items[idx] = {
            ...items[idx],
            product,
            quantity: nextQty,
            unitPrice,
            appliedTierName: tierName,
          };
        } else {
          const { unitPrice, tierName } = resolveUnitPrice(product, qtyToAdd);
          items.push({
            product,
            quantity: qtyToAdd,
            unitPrice,
            discountAmount: 0,
            appliedTierName: tierName,
          });
        }
        set({ items, selectedProductId: product.id });
      },

      updateQuantity: (productId, quantity) => {
        if (quantity <= 0) {
          get().removeItem(productId);
          return;
        }
        const items = get().items.map((item) => {
          if (item.product.id !== productId) return item;
          const normalizedQty = item.product.unit?.allows_decimals
            ? Math.round(quantity * 1000) / 1000
            : Math.max(1, Math.round(quantity));
          const { unitPrice, tierName } = resolveUnitPrice(item.product, normalizedQty);
          const maxDiscount = roundMoney(normalizedQty * unitPrice);
          return {
            ...item,
            quantity: normalizedQty,
            unitPrice,
            appliedTierName: tierName,
            discountAmount: Math.min(item.discountAmount, maxDiscount),
          };
        });
        set({ items });
      },

      updateItemDiscount: (productId, discountAmount) => {
        const items = get().items.map((item) => {
          if (item.product.id !== productId) return item;
          const gross = roundMoney(item.quantity * item.unitPrice);
          const clamped = Math.max(0, Math.min(roundMoney(discountAmount), gross));
          return { ...item, discountAmount: clamped };
        });
        set({ items });
      },

      removeItem: (productId) => {
        const remaining = get().items.filter((i) => i.product.id !== productId);
        const currentSelected = get().selectedProductId;
        set({
          items: remaining,
          selectedProductId:
            currentSelected === productId
              ? remaining[remaining.length - 1]?.product.id ?? null
              : currentSelected,
        });
      },

      setSelectedCustomer: (selectedCustomer) => set({ selectedCustomer }),

      setGlobalDiscount: (discount) => set({ globalDiscount: Math.max(0, roundMoney(discount)) }),

      setNotes: (notes) => set({ notes }),

      setSelectedProductId: (selectedProductId) => set({ selectedProductId }),

      clearCart: () =>
        set({
          items: [],
          selectedCustomer: null,
          globalDiscount: 0,
          notes: '',
          selectedProductId: null,
        }),

      holdCurrentCart: (label) => {
        const { items, selectedCustomer, globalDiscount, notes, heldTickets } = get();
        if (items.length === 0) return false;
        const ticket: HeldTicket = {
          id: `${Date.now()}`,
          label: label?.trim() || selectedCustomer?.name || `Ticket #${heldTickets.length + 1}`,
          createdAt: new Date().toISOString(),
          items,
          customer: selectedCustomer,
          globalDiscount,
          notes,
        };
        set({
          heldTickets: [ticket, ...heldTickets],
          items: [],
          selectedCustomer: null,
          globalDiscount: 0,
          notes: '',
          selectedProductId: null,
        });
        return true;
      },

      resumeHeldTicket: (ticketId) => {
        const { heldTickets } = get();
        const found = heldTickets.find((t) => t.id === ticketId);
        if (!found) return;
        set({
          items: found.items,
          selectedCustomer: found.customer,
          globalDiscount: found.globalDiscount,
          notes: found.notes,
          selectedProductId: found.items[0]?.product.id ?? null,
          heldTickets: heldTickets.filter((t) => t.id !== ticketId),
        });
      },

      deleteHeldTicket: (ticketId) => {
        set({ heldTickets: get().heldTickets.filter((t) => t.id !== ticketId) });
      },

      getTotals: () => {
        const { items, globalDiscount } = get();
        let lineDiscounts = 0;
        let preGlobalTotal = 0;

        const prepared = items.map((item) => {
          const gross = roundMoney(item.quantity * item.unitPrice);
          const lineDisc = Math.min(gross, Math.max(0, item.discountAmount));
          lineDiscounts = roundMoney(lineDiscounts + lineDisc);
          const afterLineDisc = roundMoney(gross - lineDisc);
          preGlobalTotal = roundMoney(preGlobalTotal + afterLineDisc);
          return { item, gross, lineDisc, afterLineDisc };
        });

        const effectiveGlobalDiscount = Math.min(preGlobalTotal, Math.max(0, globalDiscount));
        let subtotal = 0;
        let taxTotal = 0;
        let total = 0;
        let totalUnits = 0;
        let distributedGlobal = 0;

        prepared.forEach((entry, idx) => {
          const { item, afterLineDisc } = entry;
          totalUnits += item.quantity;

          let shareGlobal = 0;
          if (effectiveGlobalDiscount > 0 && preGlobalTotal > 0) {
            if (idx === prepared.length - 1) {
              shareGlobal = roundMoney(effectiveGlobalDiscount - distributedGlobal);
            } else {
              shareGlobal = roundMoney((afterLineDisc / preGlobalTotal) * effectiveGlobalDiscount);
              distributedGlobal = roundMoney(distributedGlobal + shareGlobal);
            }
          }

          const netAmount = Math.max(0, roundMoney(afterLineDisc - shareGlobal));
          const taxRate = Number(item.product.tax_rate ?? 0);

          if (item.product.tax_included) {
            const lineBase = taxRate > 0 ? roundMoney(netAmount / (1 + taxRate / 100)) : netAmount;
            const lineTax = roundMoney(netAmount - lineBase);
            subtotal = roundMoney(subtotal + lineBase);
            taxTotal = roundMoney(taxTotal + lineTax);
            total = roundMoney(total + netAmount);
          } else {
            const lineBase = netAmount;
            const lineTax = roundMoney(lineBase * (taxRate / 100));
            const lineFinal = roundMoney(lineBase + lineTax);
            subtotal = roundMoney(subtotal + lineBase);
            taxTotal = roundMoney(taxTotal + lineTax);
            total = roundMoney(total + lineFinal);
          }
        });

        return {
          itemsCount: items.length,
          totalUnits: Math.round(totalUnits * 1000) / 1000,
          subtotal,
          lineDiscounts,
          globalDiscount: effectiveGlobalDiscount,
          discountTotal: roundMoney(lineDiscounts + effectiveGlobalDiscount),
          taxTotal,
          total,
        };
      },
    }),
    {
      name: 'pos_sicar_cart_state',
    }
  )
);
