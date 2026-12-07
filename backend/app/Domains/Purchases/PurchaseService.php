<?php

namespace App\Domains\Purchases;

use App\Domains\Inventory\InventoryService;
use App\Exceptions\DomainException;
use App\Models\Product;
use App\Models\Purchase;
use App\Models\PurchaseItem;
use App\Models\Supplier;
use App\Models\User;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;

class PurchaseService
{
    public function __construct(
        private readonly InventoryService $inventoryService
    ) {}

    public function listPurchases(User $actor, array $filters): LengthAwarePaginator
    {
        $query = Purchase::with(['supplier:id,name,rfc', 'user:id,name', 'items.product:id,sku,name,unit_id', 'items.product.unit:id,code'])
            ->where('branch_id', $actor->branch_id);

        if (! empty($filters['supplier_id'])) {
            $query->where('supplier_id', (int) $filters['supplier_id']);
        }

        if (! empty($filters['search'])) {
            $term = trim($filters['search']);
            $query->where(function ($q) use ($term) {
                $q->where('folio', 'like', "%{$term}%")
                    ->orWhere('invoice_number', 'like', "%{$term}%")
                    ->orWhereHas('supplier', fn ($sq) => $sq->where('name', 'like', "%{$term}%"));
            });
        }

        $perPage = min(100, max(10, (int) ($filters['per_page'] ?? 20)));

        return $query->orderByDesc('id')->paginate($perPage);
    }

    public function createPurchase(User $actor, array $data): Purchase
    {
        return DB::transaction(function () use ($actor, $data) {
            $actor->loadMissing('tenant');

            $supplier = Supplier::where('tenant_id', $actor->tenant_id)
                ->findOrFail($data['supplier_id']);

            $rawItems = $data['items'];
            $productIds = array_values(array_unique(array_map(fn ($i) => (int) $i['product_id'], $rawItems)));
            $lockedStocks = $this->inventoryService->lockBranchStocks($actor->branch_id, $productIds);

            $products = Product::with('unit')
                ->where('tenant_id', $actor->tenant_id)
                ->whereIn('id', $productIds)
                ->lockForUpdate()
                ->get()
                ->keyBy('id');

            $nextNumber = Purchase::where('branch_id', $actor->branch_id)->lockForUpdate()->count() + 1;
            $folio = 'C-'.str_pad((string) $nextNumber, 6, '0', STR_PAD_LEFT);

            $subtotal = 0.0;
            $taxTotal = 0.0;
            $total = 0.0;
            $preparedItems = [];

            foreach ($rawItems as $line) {
                $pid = (int) $line['product_id'];
                /** @var Product|null $product */
                $product = $products->get($pid);
                if (! $product) {
                    throw new DomainException("Producto ID {$pid} no encontrado.");
                }

                $qty = round((float) $line['quantity'], 3);
                $unitCost = round((float) $line['unit_cost'], 4);
                if ($qty <= 0 || $unitCost < 0) {
                    throw new DomainException("Cantidad o costo unitario inválido en '{$product->name}'.");
                }

                $taxRate = isset($line['tax_rate']) ? (float) $line['tax_rate'] : (float) $product->tax_rate;
                $lineSubtotal = round($qty * $unitCost, 2);
                $lineTax = round($lineSubtotal * ($taxRate / 100), 2);
                $lineTotal = round($lineSubtotal + $lineTax, 2);

                $subtotal = round($subtotal + $lineSubtotal, 2);
                $taxTotal = round($taxTotal + $lineTax, 2);
                $total = round($total + $lineTotal, 2);

                $preparedItems[] = [
                    'product' => $product,
                    'quantity' => $qty,
                    'unit_cost' => $unitCost,
                    'new_sale_price' => ! empty($line['new_sale_price']) ? round((float) $line['new_sale_price'], 2) : null,
                    'tax_rate' => $taxRate,
                    'tax_amount' => $lineTax,
                    'subtotal' => $lineSubtotal,
                    'total' => $lineTotal,
                ];
            }

            $purchase = Purchase::create([
                'tenant_id' => $actor->tenant_id,
                'branch_id' => $actor->branch_id,
                'supplier_id' => $supplier->id,
                'user_id' => $actor->id,
                'folio' => $folio,
                'invoice_number' => $data['invoice_number'] ?? null,
                'status' => 'completed',
                'subtotal' => $subtotal,
                'tax_total' => $taxTotal,
                'total' => $total,
                'notes' => $data['notes'] ?? null,
                'purchased_at' => now(),
            ]);

            foreach ($preparedItems as $item) {
                /** @var Product $product */
                $product = $item['product'];

                PurchaseItem::create([
                    'purchase_id' => $purchase->id,
                    'product_id' => $product->id,
                    'quantity' => $item['quantity'],
                    'unit_cost' => $item['unit_cost'],
                    'tax_rate' => $item['tax_rate'],
                    'tax_amount' => $item['tax_amount'],
                    'subtotal' => $item['subtotal'],
                    'total' => $item['total'],
                ]);

                $productUpdates = ['cost_price' => $item['unit_cost']];
                if ($item['new_sale_price'] !== null && $item['new_sale_price'] > 0) {
                    $productUpdates['sale_price'] = $item['new_sale_price'];
                }
                $product->update($productUpdates);

                $this->inventoryService->recordStockChange(
                    actor: $actor,
                    product: $product,
                    lockedStock: $lockedStocks[$product->id],
                    movementType: 'purchase',
                    quantity: $item['quantity'],
                    isIncrement: true,
                    unitCost: $item['unit_cost'],
                    referenceType: 'Purchase',
                    referenceId: $purchase->id,
                    referenceFolio: $purchase->folio,
                    notes: 'Entrada por compra '.$purchase->folio.($purchase->invoice_number ? " (Fact: {$purchase->invoice_number})" : '')
                );
            }

            return $purchase->load(['supplier:id,name,rfc', 'user:id,name', 'items.product:id,sku,name,unit_id', 'items.product.unit:id,code']);
        });
    }
}
