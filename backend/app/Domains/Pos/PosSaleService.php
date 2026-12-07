<?php

namespace App\Domains\Pos;

use App\Domains\CashRegister\CashSessionService;
use App\Domains\Inventory\InventoryService;
use App\Exceptions\DomainException;
use App\Models\CashSession;
use App\Models\Customer;
use App\Models\Product;
use App\Models\Sale;
use App\Models\SaleItem;
use App\Models\SalePayment;
use App\Models\User;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;

class PosSaleService
{
    public function __construct(
        private readonly InventoryService $inventoryService,
        private readonly CashSessionService $cashSessionService,
    ) {}

    public function listSales(User $actor, array $filters): LengthAwarePaginator
    {
        $query = Sale::with(['customer:id,code,name,is_default', 'user:id,name', 'payments', 'items'])
            ->where('branch_id', $actor->branch_id);

        if (! empty($filters['status']) && $filters['status'] !== 'all') {
            $query->where('status', $filters['status']);
        }

        if (! empty($filters['date_from'])) {
            $query->whereDate('sold_at', '>=', $filters['date_from']);
        }

        if (! empty($filters['date_to'])) {
            $query->whereDate('sold_at', '<=', $filters['date_to']);
        }

        if (! empty($filters['search'])) {
            $term = trim($filters['search']);
            $query->where(function ($q) use ($term) {
                $q->where('folio', 'like', "%{$term}%")
                    ->orWhereHas('customer', fn ($cq) => $cq->where('name', 'like', "%{$term}%"));
            });
        }

        $perPage = min(100, max(10, (int) ($filters['per_page'] ?? 20)));

        return $query->orderByDesc('id')->paginate($perPage);
    }

    public function getSaleDetail(User $actor, Sale $sale): Sale
    {
        if ($sale->branch_id !== $actor->branch_id) {
            throw new DomainException('Venta no encontrada en esta sucursal.', 404);
        }

        return $sale->load(['tenant', 'branch', 'customer', 'user:id,name', 'items', 'payments']);
    }

    public function createSale(User $actor, array $data): Sale
    {
        return DB::transaction(function () use ($actor, $data) {
            $actor->loadMissing('tenant');

            // 1. Validar y bloquear turno de caja abierto (específico o del cajero actual)
            $sessionQuery = CashSession::where('branch_id', $actor->branch_id)
                ->where('status', 'open')
                ->lockForUpdate();

            if (! empty($data['cash_session_id'])) {
                $cashSession = (clone $sessionQuery)->where('id', (int) $data['cash_session_id'])->first();
            } else {
                $cashSession = (clone $sessionQuery)
                    ->orderByRaw('CASE WHEN opened_by = ? THEN 0 ELSE 1 END', [$actor->id])
                    ->latest('opened_at')
                    ->first();
            }

            if (! $cashSession) {
                throw new DomainException('No hay ninguna caja abierta. Abre un turno en el módulo de Caja para poder cobrar.');
            }

            // 2. Resolver cliente (o Público en General por defecto)
            $customer = ! empty($data['customer_id'])
                ? Customer::where('tenant_id', $actor->tenant_id)->lockForUpdate()->findOrFail($data['customer_id'])
                : Customer::where('tenant_id', $actor->tenant_id)->where('is_default', true)->lockForUpdate()->firstOrFail();

            // 3. Consolidar productos y bloquear stock de sucursal en orden determinista
            $rawItems = $data['items'];
            $productIds = array_values(array_unique(array_map(fn ($i) => (int) $i['product_id'], $rawItems)));
            $lockedStocks = $this->inventoryService->lockBranchStocks($actor->branch_id, $productIds);

            $products = Product::with(['unit', 'priceTiers'])
                ->where('tenant_id', $actor->tenant_id)
                ->whereIn('id', $productIds)
                ->get()
                ->keyBy('id');

            $preparedLines = [];
            $preGlobalTotal = 0.0;
            $lineDiscountsSum = 0.0;

            foreach ($rawItems as $line) {
                $pid = (int) $line['product_id'];
                /** @var Product|null $product */
                $product = $products->get($pid);
                if (! $product || ! $product->is_active) {
                    throw new DomainException("Uno de los productos del carrito no existe o está inactivo (ID: {$pid}).");
                }

                $qty = round((float) $line['quantity'], 3);
                if ($qty <= 0) {
                    throw new DomainException("Cantidad inválida para '{$product->name}'.");
                }

                if (! $product->unit->allows_decimals && fmod($qty, 1.0) !== 0.0) {
                    throw new DomainException("El producto '{$product->name}' se vende por {$product->unit->name} entera (no admite decimales).");
                }

                [$resolvedPrice, $tierName] = $this->resolvePriceAndTier($product, $qty);
                $unitPrice = isset($line['unit_price']) ? round((float) $line['unit_price'], 2) : $resolvedPrice;
                $gross = round($qty * $unitPrice, 2);
                $lineDiscount = min($gross, max(0.0, round((float) ($line['discount_amount'] ?? 0), 2)));
                $afterLineDiscount = round($gross - $lineDiscount, 2);

                $lineDiscountsSum = round($lineDiscountsSum + $lineDiscount, 2);
                $preGlobalTotal = round($preGlobalTotal + $afterLineDiscount, 2);

                $preparedLines[] = [
                    'product' => $product,
                    'quantity' => $qty,
                    'unit_price' => $unitPrice,
                    'applied_tier_name' => $unitPrice === $resolvedPrice ? $tierName : null,
                    'line_discount' => $lineDiscount,
                    'after_line_discount' => $afterLineDiscount,
                ];
            }

            $globalDiscount = min($preGlobalTotal, max(0.0, round((float) ($data['global_discount'] ?? 0), 2)));
            if (($lineDiscountsSum > 0 || $globalDiscount > 0) && ! $actor->hasPermission('pos.discount')) {
                throw new DomainException('Tu rol no tiene permiso para aplicar descuentos en caja.', 403);
            }

            $subtotal = 0.0;
            $taxTotal = 0.0;
            $saleTotal = 0.0;
            $costTotal = 0.0;
            $distributedGlobal = 0.0;
            $finalItemsPayload = [];

            foreach ($preparedLines as $idx => $entry) {
                /** @var Product $product */
                $product = $entry['product'];
                $afterLineDisc = $entry['after_line_discount'];

                $shareGlobal = 0.0;
                if ($globalDiscount > 0 && $preGlobalTotal > 0) {
                    if ($idx === count($preparedLines) - 1) {
                        $shareGlobal = round($globalDiscount - $distributedGlobal, 2);
                    } else {
                        $shareGlobal = round(($afterLineDisc / $preGlobalTotal) * $globalDiscount, 2);
                        $distributedGlobal = round($distributedGlobal + $shareGlobal, 2);
                    }
                }

                $netLineAmount = max(0.0, round($afterLineDisc - $shareGlobal, 2));
                $taxRate = (float) $product->tax_rate;

                if ($product->tax_included) {
                    $lineBase = $taxRate > 0 ? round($netLineAmount / (1 + ($taxRate / 100)), 2) : $netLineAmount;
                    $lineTax = round($netLineAmount - $lineBase, 2);
                    $lineTotal = $netLineAmount;
                } else {
                    $lineBase = $netLineAmount;
                    $lineTax = round($lineBase * ($taxRate / 100), 2);
                    $lineTotal = round($lineBase + $lineTax, 2);
                }

                $unitCost = round((float) $product->cost_price, 4);
                $lineCost = round($unitCost * $entry['quantity'], 4);

                $subtotal = round($subtotal + $lineBase, 2);
                $taxTotal = round($taxTotal + $lineTax, 2);
                $saleTotal = round($saleTotal + $lineTotal, 2);
                $costTotal = round($costTotal + $lineCost, 4);

                $finalItemsPayload[] = [
                    'product' => $product,
                    'quantity' => $entry['quantity'],
                    'unit_price' => $entry['unit_price'],
                    'unit_cost' => $unitCost,
                    'discount_amount' => round($entry['line_discount'] + $shareGlobal, 2),
                    'tax_rate' => $taxRate,
                    'tax_amount' => $lineTax,
                    'subtotal' => $lineBase,
                    'total' => $lineTotal,
                    'applied_tier_name' => $entry['applied_tier_name'],
                ];
            }

            // 4. Validar métodos de pago (simples o mixtos)
            $paymentsInput = $data['payments'];
            $paymentsSum = 0.0;
            $creditTotal = 0.0;
            $normalizedPayments = [];

            foreach ($paymentsInput as $pay) {
                $method = $pay['payment_method'];
                $amount = round((float) $pay['amount'], 2);
                if ($amount <= 0 && $saleTotal > 0) {
                    throw new DomainException('Cada monto de pago debe ser mayor a cero.');
                }

                $tendered = isset($pay['amount_tendered']) ? round((float) $pay['amount_tendered'], 2) : $amount;
                $change = 0.0;

                if ($method === 'cash') {
                    if ($tendered < $amount) {
                        throw new DomainException('El efectivo recibido no puede ser menor al monto aplicado en efectivo.');
                    }
                    $change = round($tendered - $amount, 2);
                } else {
                    $tendered = $amount;
                }

                if ($method === 'credit') {
                    $creditTotal = round($creditTotal + $amount, 2);
                }

                $paymentsSum = round($paymentsSum + $amount, 2);
                $normalizedPayments[] = [
                    'payment_method' => $method,
                    'amount' => $amount,
                    'amount_tendered' => $tendered,
                    'change_given' => $change,
                    'reference' => $pay['reference'] ?? null,
                ];
            }

            if (abs($paymentsSum - $saleTotal) > 0.01) {
                throw new DomainException(
                    "La suma de los pagos (\${$paymentsSum}) no coincide con el total de la venta (\${$saleTotal})."
                );
            }

            if ($creditTotal > 0) {
                if ($customer->is_default) {
                    throw new DomainException('No se puede otorgar crédito a Público en General. Selecciona un cliente registrado.');
                }
                $availableCredit = round((float) $customer->credit_limit - (float) $customer->current_balance, 2);
                if ($creditTotal > $availableCredit) {
                    throw new DomainException(
                        "Crédito insuficiente para '{$customer->name}'. Disponible: \${$availableCredit}, Solicitado: \${$creditTotal}."
                    );
                }
                $customer->update([
                    'current_balance' => round((float) $customer->current_balance + $creditTotal, 2),
                ]);
            }

            // 5. Generar folio consecutivo seguro por sucursal
            $nextNumber = Sale::where('branch_id', $actor->branch_id)->lockForUpdate()->count() + 1;
            $folio = 'V-'.str_pad((string) $nextNumber, 6, '0', STR_PAD_LEFT);

            $sale = Sale::create([
                'tenant_id' => $actor->tenant_id,
                'branch_id' => $actor->branch_id,
                'cash_session_id' => $cashSession->id,
                'customer_id' => $customer->id,
                'user_id' => $actor->id,
                'folio' => $folio,
                'status' => 'completed',
                'subtotal' => $subtotal,
                'discount_total' => round($lineDiscountsSum + $globalDiscount, 2),
                'tax_total' => $taxTotal,
                'total' => $saleTotal,
                'cost_total' => $costTotal,
                'notes' => $data['notes'] ?? null,
                'sold_at' => now(),
            ]);

            // 6. Insertar partidas, descontar stock y registrar Kardex
            foreach ($finalItemsPayload as $itemRow) {
                /** @var Product $product */
                $product = $itemRow['product'];

                SaleItem::create([
                    'sale_id' => $sale->id,
                    'product_id' => $product->id,
                    'product_sku' => $product->sku,
                    'product_barcode' => $product->barcode,
                    'product_name' => $product->name,
                    'unit_code' => $product->unit->code,
                    'quantity' => $itemRow['quantity'],
                    'unit_price' => $itemRow['unit_price'],
                    'unit_cost' => $itemRow['unit_cost'],
                    'discount_amount' => $itemRow['discount_amount'],
                    'tax_rate' => $itemRow['tax_rate'],
                    'tax_amount' => $itemRow['tax_amount'],
                    'subtotal' => $itemRow['subtotal'],
                    'total' => $itemRow['total'],
                    'applied_tier_name' => $itemRow['applied_tier_name'],
                ]);

                if ($product->track_stock) {
                    $this->inventoryService->recordStockChange(
                        actor: $actor,
                        product: $product,
                        lockedStock: $lockedStocks[$product->id],
                        movementType: 'sale',
                        quantity: $itemRow['quantity'],
                        isIncrement: false,
                        unitCost: $itemRow['unit_cost'],
                        referenceType: 'Sale',
                        referenceId: $sale->id,
                        referenceFolio: $sale->folio,
                        notes: "Venta POS {$sale->folio}",
                        enforceStockAvailability: true
                    );
                }
            }

            foreach ($normalizedPayments as $payRow) {
                SalePayment::create(array_merge($payRow, ['sale_id' => $sale->id]));
            }

            // 7. Recalcular acumulados de la caja abierta
            $this->cashSessionService->recalculateSessionTotals($cashSession);

            return $sale->load(['tenant', 'branch', 'customer', 'user:id,name', 'items', 'payments']);
        });
    }

    public function cancelSale(User $actor, Sale $sale, string $reason): Sale
    {
        return DB::transaction(function () use ($actor, $sale, $reason) {
            $actor->loadMissing('tenant');

            $lockedSale = Sale::with(['items', 'payments', 'customer'])
                ->where('branch_id', $actor->branch_id)
                ->lockForUpdate()
                ->findOrFail($sale->id);

            if ($lockedSale->status !== 'completed') {
                throw new DomainException("La venta {$lockedSale->folio} ya se encuentra cancelada.");
            }

            $productIds = $lockedSale->items->pluck('product_id')->unique()->values()->all();
            $lockedStocks = $this->inventoryService->lockBranchStocks($actor->branch_id, $productIds);
            $products = Product::whereIn('id', $productIds)->get()->keyBy('id');

            foreach ($lockedSale->items as $item) {
                $product = $products->get($item->product_id);
                if ($product && $product->track_stock) {
                    $this->inventoryService->recordStockChange(
                        actor: $actor,
                        product: $product,
                        lockedStock: $lockedStocks[$product->id],
                        movementType: 'sale_cancel',
                        quantity: (float) $item->quantity,
                        isIncrement: true,
                        unitCost: (float) $item->unit_cost,
                        referenceType: 'SaleCancel',
                        referenceId: $lockedSale->id,
                        referenceFolio: $lockedSale->folio,
                        notes: "Cancelación de venta {$lockedSale->folio}: {$reason}",
                        enforceStockAvailability: false
                    );
                }
            }

            $creditPaid = (float) $lockedSale->payments->where('payment_method', 'credit')->sum('amount');
            if ($creditPaid > 0 && $lockedSale->customer) {
                $customer = Customer::lockForUpdate()->find($lockedSale->customer_id);
                if ($customer) {
                    $customer->update([
                        'current_balance' => max(0.0, round((float) $customer->current_balance - $creditPaid, 2)),
                    ]);
                }
            }

            $lockedSale->update([
                'status' => 'cancelled',
                'cancelled_at' => now(),
                'cancelled_by' => $actor->id,
                'cancel_reason' => trim($reason),
            ]);

            if ($lockedSale->cash_session_id) {
                $session = CashSession::lockForUpdate()->find($lockedSale->cash_session_id);
                if ($session && $session->status === 'open') {
                    $this->cashSessionService->recalculateSessionTotals($session);
                }
            }

            return $lockedSale->refresh()->load(['tenant', 'branch', 'customer', 'user:id,name', 'items', 'payments']);
        });
    }

    /**
     * @return array{0: float, 1: ?string}
     */
    private function resolvePriceAndTier(Product $product, float $quantity): array
    {
        $bestPrice = round((float) $product->sale_price, 2);
        $bestTier = null;

        if ($product->wholesale_min_qty && $product->wholesale_price && $quantity >= (float) $product->wholesale_min_qty) {
            if ((float) $product->wholesale_price < $bestPrice) {
                $bestPrice = round((float) $product->wholesale_price, 2);
                $bestTier = 'Mayoreo';
            }
        }

        foreach ($product->priceTiers as $tier) {
            if ($quantity >= (float) $tier->min_quantity && (float) $tier->unit_price < (float) $product->sale_price) {
                if ((float) $tier->unit_price <= $bestPrice || $bestTier === null) {
                    $bestPrice = round((float) $tier->unit_price, 2);
                    $bestTier = $tier->name;
                }
            }
        }

        return [$bestPrice, $bestTier];
    }
}
