<?php

namespace App\Domains\Inventory;

use App\Exceptions\DomainException;
use App\Models\BranchProductStock;
use App\Models\InventoryMovement;
use App\Models\Product;
use App\Models\User;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;

class InventoryService
{
    /**
     * Garantiza que existan y bloquea en orden determinista las filas de stock (SELECT ... FOR UPDATE)
     * para evitar condiciones de carrera y deadlocks en transacciones concurrentes.
     *
     * @param  list<int>  $productIds
     * @return array<int, BranchProductStock>
     */
    public function lockBranchStocks(int $branchId, array $productIds): array
    {
        $sortedIds = array_values(array_unique(array_map('intval', $productIds)));
        sort($sortedIds);

        foreach ($sortedIds as $pid) {
            BranchProductStock::firstOrCreate(
                ['branch_id' => $branchId, 'product_id' => $pid],
                ['stock' => 0, 'min_stock' => 0]
            );
        }

        $locked = BranchProductStock::where('branch_id', $branchId)
            ->whereIn('product_id', $sortedIds)
            ->orderBy('product_id')
            ->lockForUpdate()
            ->get();

        $map = [];
        foreach ($locked as $row) {
            $map[$row->product_id] = $row;
        }

        return $map;
    }

    /**
     * Registra un cambio de stock y genera el movimiento inmutable en el Kardex.
     * Debe invocarse dentro de un DB::transaction().
     */
    public function recordStockChange(
        User $actor,
        Product $product,
        BranchProductStock $lockedStock,
        string $movementType,
        float $quantity,
        bool $isIncrement,
        float $unitCost,
        ?string $referenceType = null,
        ?int $referenceId = null,
        ?string $referenceFolio = null,
        ?string $notes = null,
        bool $enforceStockAvailability = true
    ): InventoryMovement {
        $qty = round(abs($quantity), 3);
        if ($qty <= 0) {
            throw new DomainException("La cantidad del movimiento para '{$product->name}' debe ser mayor a cero.");
        }

        $previousStock = round((float) $lockedStock->stock, 3);
        $newStock = $isIncrement
            ? round($previousStock + $qty, 3)
            : round($previousStock - $qty, 3);

        if (
            ! $isIncrement
            && $enforceStockAvailability
            && $product->track_stock
            && ! $actor->tenant->allow_negative_stock
            && $newStock < 0
        ) {
            throw new DomainException(
                "Stock insuficiente para '{$product->name}' (Disponible: {$previousStock}, Solicitado: {$qty})."
            );
        }

        $lockedStock->update([
            'stock' => $newStock,
        ]);

        return InventoryMovement::create([
            'tenant_id' => $actor->tenant_id,
            'branch_id' => $actor->branch_id,
            'product_id' => $product->id,
            'user_id' => $actor->id,
            'movement_type' => $movementType,
            'quantity' => $qty,
            'previous_stock' => $previousStock,
            'new_stock' => $newStock,
            'unit_cost' => round($unitCost, 4),
            'reference_type' => $referenceType,
            'reference_id' => $referenceId,
            'reference_folio' => $referenceFolio,
            'notes' => $notes,
            'created_at' => now(),
        ]);
    }

    public function createManualAdjustment(User $actor, array $data): InventoryMovement
    {
        return DB::transaction(function () use ($actor, $data) {
            $actor->loadMissing('tenant');

            $product = Product::where('tenant_id', $actor->tenant_id)
                ->findOrFail($data['product_id']);

            $lockedMap = $this->lockBranchStocks($actor->branch_id, [$product->id]);
            $lockedStock = $lockedMap[$product->id];

            $type = $data['movement_type']; // adjustment_in | adjustment_out | waste
            $isIncrement = $type === 'adjustment_in';
            $unitCost = isset($data['unit_cost']) ? (float) $data['unit_cost'] : (float) $product->cost_price;

            $prefix = match ($type) {
                'adjustment_in' => 'AJ-ENT',
                'adjustment_out' => 'AJ-SAL',
                'waste' => 'MERMA',
                default => 'AJUSTE',
            };

            $movement = $this->recordStockChange(
                actor: $actor,
                product: $product,
                lockedStock: $lockedStock,
                movementType: $type,
                quantity: (float) $data['quantity'],
                isIncrement: $isIncrement,
                unitCost: $unitCost,
                referenceType: 'ManualAdjustment',
                referenceId: null,
                referenceFolio: $prefix.'-'.now()->format('His'),
                notes: $data['notes'] ?? null,
                enforceStockAvailability: true
            );

            return $movement->load(['product.unit', 'user:id,name']);
        });
    }

    public function listKardex(User $actor, array $filters): LengthAwarePaginator
    {
        $query = InventoryMovement::with(['product:id,sku,barcode,name,unit_id', 'product.unit:id,code,name,allows_decimals', 'user:id,name'])
            ->where('branch_id', $actor->branch_id);

        if (! empty($filters['product_id'])) {
            $query->where('product_id', (int) $filters['product_id']);
        }

        if (! empty($filters['movement_type'])) {
            $query->where('movement_type', $filters['movement_type']);
        }

        if (! empty($filters['date_from'])) {
            $query->whereDate('created_at', '>=', $filters['date_from']);
        }

        if (! empty($filters['date_to'])) {
            $query->whereDate('created_at', '<=', $filters['date_to']);
        }

        if (! empty($filters['search'])) {
            $term = trim($filters['search']);
            $query->where(function ($q) use ($term) {
                $q->where('reference_folio', 'like', "%{$term}%")
                    ->orWhere('notes', 'like', "%{$term}%")
                    ->orWhereHas('product', function ($pq) use ($term) {
                        $pq->where('name', 'like', "%{$term}%")
                            ->orWhere('sku', 'like', "%{$term}%")
                            ->orWhere('barcode', 'like', "%{$term}%");
                    });
            });
        }

        $perPage = min(100, max(10, (int) ($filters['per_page'] ?? 25)));

        return $query->orderByDesc('id')->paginate($perPage);
    }
}
