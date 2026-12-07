export type RoleSlug = 'admin' | 'cashier' | 'warehouse';

export interface Tenant {
  id: number;
  name: string;
  legal_name: string | null;
  rfc: string | null;
  address: string | null;
  phone: string | null;
  currency: string;
  default_tax_rate: number;
  ticket_header: string | null;
  ticket_footer: string | null;
}

export interface Branch {
  id: number;
  tenant_id: number;
  code: string;
  name: string;
  address: string | null;
  phone: string | null;
  is_main: boolean;
}

export interface User {
  id: number;
  name: string;
  email: string;
  role: {
    id: number;
    slug: RoleSlug;
    name: string;
  };
  permissions: string[];
  tenant: Tenant;
  branch: Branch;
}

export interface Category {
  id: number;
  name: string;
  description: string | null;
  color: string;
  is_active: boolean;
  products_count?: number;
}

export interface Unit {
  id: number;
  code: string;
  name: string;
  allows_decimals: boolean;
}

export interface ProductPriceTier {
  id?: number;
  name: string;
  min_quantity: number;
  unit_price: number;
}

export interface Product {
  id: number;
  category_id: number | null;
  unit_id: number;
  sku: string;
  barcode: string | null;
  name: string;
  description: string | null;
  cost_price: number;
  sale_price: number;
  wholesale_price: number | null;
  wholesale_min_qty: number | null;
  tax_rate: number;
  tax_included: boolean;
  track_stock: boolean;
  is_active: boolean;
  stock: number;
  min_stock: number;
  location: string | null;
  is_low_stock: boolean;
  category?: Category | null;
  unit?: Unit;
  price_tiers?: ProductPriceTier[];
}

export type InventoryMovementType =
  | 'initial'
  | 'sale'
  | 'sale_cancel'
  | 'purchase'
  | 'adjustment_in'
  | 'adjustment_out'
  | 'waste';

export interface InventoryMovement {
  id: number;
  branch_id: number;
  product_id: number;
  user_id: number;
  movement_type: InventoryMovementType;
  quantity: number;
  previous_stock: number;
  new_stock: number;
  unit_cost: number;
  reference_type: string | null;
  reference_id: number | null;
  reference_folio: string | null;
  notes: string | null;
  created_at: string;
  product?: Pick<Product, 'id' | 'sku' | 'barcode' | 'name'> & { unit?: Unit };
  user?: Pick<User, 'id' | 'name'>;
}

export type PaymentMethod = 'cash' | 'card' | 'transfer' | 'credit';

export interface SaleItem {
  id: number;
  product_id: number;
  product_sku: string;
  product_barcode: string | null;
  product_name: string;
  unit_code: string;
  quantity: number;
  unit_price: number;
  unit_cost: number;
  discount_amount: number;
  tax_rate: number;
  tax_amount: number;
  subtotal: number;
  total: number;
  applied_tier_name: string | null;
}

export interface SalePayment {
  id?: number;
  payment_method: PaymentMethod;
  amount: number;
  amount_tendered: number | null;
  change_given: number;
  reference: string | null;
}

export interface Customer {
  id: number;
  code: string;
  name: string;
  rfc: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  credit_limit: number;
  current_balance: number;
  is_default: boolean;
  is_active: boolean;
  sales_count?: number;
  total_spent?: number;
}

export interface Sale {
  id: number;
  folio: string;
  branch_id: number;
  cash_session_id: number | null;
  customer_id: number;
  user_id: number;
  status: 'completed' | 'cancelled';
  subtotal: number;
  discount_total: number;
  tax_total: number;
  total: number;
  cost_total: number;
  notes: string | null;
  sold_at: string;
  cancelled_at: string | null;
  cancel_reason: string | null;
  customer?: Customer;
  user?: Pick<User, 'id' | 'name'>;
  items?: SaleItem[];
  payments?: SalePayment[];
  tenant?: Tenant;
  branch?: Branch;
}

export interface CashRegister {
  id: number;
  branch_id: number;
  code: string;
  name: string;
  is_active: boolean;
}

export interface CashMovement {
  id: number;
  cash_session_id: number;
  user_id: number;
  type: 'in' | 'out';
  amount: number;
  concept: string;
  notes: string | null;
  created_at: string;
  user?: Pick<User, 'id' | 'name'>;
}

export interface CashSession {
  id: number;
  folio: string;
  cash_register_id: number;
  opened_by: number;
  closed_by: number | null;
  status: 'open' | 'closed';
  opening_amount: number;
  sales_cash_total: number;
  sales_card_total: number;
  sales_transfer_total: number;
  sales_credit_total: number;
  cash_in_total: number;
  cash_out_total: number;
  expected_cash: number;
  counted_cash: number | null;
  difference: number | null;
  opening_notes: string | null;
  closing_notes: string | null;
  opened_at: string;
  closed_at: string | null;
  cash_register?: CashRegister;
  opener?: Pick<User, 'id' | 'name'>;
  closer?: Pick<User, 'id' | 'name'> | null;
  movements?: CashMovement[];
}

export interface Supplier {
  id: number;
  name: string;
  business_name: string | null;
  rfc: string | null;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  is_active: boolean;
  purchases_count?: number;
}

export interface PurchaseItem {
  id?: number;
  product_id: number;
  product_sku?: string;
  product_name?: string;
  unit_code?: string;
  quantity: number;
  unit_cost: number;
  new_sale_price?: number | null;
  tax_rate: number;
  tax_amount?: number;
  subtotal?: number;
  total?: number;
}

export interface Purchase {
  id: number;
  folio: string;
  supplier_id: number;
  user_id: number;
  invoice_number: string | null;
  status: 'completed' | 'cancelled';
  subtotal: number;
  tax_total: number;
  total: number;
  notes: string | null;
  purchased_at: string;
  supplier?: Supplier;
  user?: Pick<User, 'id' | 'name'>;
  items?: PurchaseItem[];
}

export interface DashboardData {
  kpis: {
    today_sales_total: number;
    today_tickets_count: number;
    today_average_ticket: number;
    today_estimated_profit: number;
    today_margin_percent: number;
    month_sales_total: number;
    low_stock_count: number;
  };
  payment_breakdown: {
    payment_method: PaymentMethod;
    total: number;
  }[];
  daily_trend: {
    date: string;
    total: number;
    profit: number;
    tickets: number;
  }[];
  top_products: {
    product_id: number;
    product_sku: string;
    product_name: string;
    unit_code: string;
    qty_sold: number;
    revenue: number;
    profit: number;
  }[];
  low_stock_products: Product[];
  recent_sales: Sale[];
  active_cash_session: CashSession | null;
}

export interface PaginatedMeta {
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
}

export type LicenseState =
  | 'active'
  | 'grace'
  | 'expired_readonly'
  | 'lease_expired_readonly'
  | 'clock_tampered'
  | 'unlicensed'
  | 'machine_mismatch'
  | 'suspended';

export interface LicenseStatus {
  enforced: boolean;
  state: LicenseState;
  can_transact: boolean;
  can_read: boolean;
  message: string;
  warning_banner: string | null;
  customer_name?: string | null;
  plan_name?: string | null;
  license_key_masked?: string | null;
  paid_until_date?: string | null;
  days_to_expiry?: number | null;
  offline_days_remaining?: number | null;
  lease_until_formatted?: string | null;
  last_synced_at?: string | null;
  machine_short_code: string;
  machine_label: string;
  support_contact?: string;
}

export interface ApiEnvelope<T> {
  success: boolean;
  message: string;
  data: T;
  meta?: PaginatedMeta;
  errors?: Record<string, string[]>;
}
