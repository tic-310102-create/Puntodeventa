<?php

namespace App\Domains\Catalog;

use App\Domains\Inventory\InventoryService;
use App\Exceptions\DomainException;
use App\Models\BranchProductStock;
use App\Models\Category;
use App\Models\Product;
use App\Models\User;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class CatalogService
{
    public function __construct(
        private readonly InventoryService $inventoryService
    ) {}

    public function formatProduct(Product $product, int $branchId): array
    {
        $product->loadMissing(['category', 'unit', 'priceTiers']);
        $stockRow = $product->stockForBranch($branchId);
        $stock = $stockRow ? (float) $stockRow->stock : 0.0;
        $minStock = $stockRow ? (float) $stockRow->min_stock : 0.0;

        return [
            'id' => $product->id,
            'category_id' => $product->category_id,
            'unit_id' => $product->unit_id,
            'sku' => $product->sku,
            'barcode' => $product->barcode,
            'name' => $product->name,
            'description' => $product->description,
            'cost_price' => (float) $product->cost_price,
            'sale_price' => (float) $product->sale_price,
            'wholesale_price' => $product->wholesale_price !== null ? (float) $product->wholesale_price : null,
            'wholesale_min_qty' => $product->wholesale_min_qty !== null ? (float) $product->wholesale_min_qty : null,
            'tax_rate' => (float) $product->tax_rate,
            'tax_included' => (bool) $product->tax_included,
            'track_stock' => (bool) $product->track_stock,
            'is_active' => (bool) $product->is_active,
            'stock' => $stock,
            'min_stock' => $minStock,
            'location' => $stockRow?->location,
            'is_low_stock' => $product->track_stock && $minStock > 0 && $stock <= $minStock,
            'category' => $product->category ? [
                'id' => $product->category->id,
                'name' => $product->category->name,
                'description' => $product->category->description,
                'color' => $product->category->color,
                'is_active' => (bool) $product->category->is_active,
            ] : null,
            'unit' => $product->unit ? [
                'id' => $product->unit->id,
                'code' => $product->unit->code,
                'name' => $product->unit->name,
                'allows_decimals' => (bool) $product->unit->allows_decimals,
            ] : null,
            'price_tiers' => $product->priceTiers->map(fn ($t) => [
                'id' => $t->id,
                'name' => $t->name,
                'min_quantity' => (float) $t->min_quantity,
                'unit_price' => (float) $t->unit_price,
            ])->values()->all(),
        ];
    }

    public function listProducts(User $actor, array $filters): LengthAwarePaginator
    {
        $branchId = $actor->branch_id;

        $query = Product::with([
            'category',
            'unit',
            'priceTiers',
            'branchStocks' => fn ($q) => $q->where('branch_id', $branchId),
        ])->where('tenant_id', $actor->tenant_id);

        if (isset($filters['active_only']) && filter_var($filters['active_only'], FILTER_VALIDATE_BOOLEAN)) {
            $query->where('is_active', true);
        } elseif (isset($filters['status']) && $filters['status'] !== 'all') {
            $query->where('is_active', $filters['status'] === 'active');
        }

        if (! empty($filters['category_id'])) {
            $query->where('category_id', (int) $filters['category_id']);
        }

        if (! empty($filters['low_stock']) && filter_var($filters['low_stock'], FILTER_VALIDATE_BOOLEAN)) {
            $query->where('track_stock', true)->whereHas('branchStocks', function ($sq) use ($branchId) {
                $sq->where('branch_id', $branchId)
                    ->where('min_stock', '>', 0)
                    ->whereColumn('stock', '<=', 'min_stock');
            });
        }

        if (! empty($filters['search'])) {
            $term = trim($filters['search']);
            $query->where(function ($q) use ($term) {
                $q->where('barcode', $term)
                    ->orWhere('sku', 'like', "{$term}%")
                    ->orWhere('barcode', 'like', "{$term}%")
                    ->orWhere('name', 'like', "%{$term}%");
            });
        }

        $perPage = min(200, max(10, (int) ($filters['per_page'] ?? 30)));

        return $query->orderBy('name')->paginate($perPage);
    }

    public function findByCode(User $actor, string $code): array
    {
        $clean = trim($code);
        $branchId = $actor->branch_id;

        $product = Product::with([
            'category',
            'unit',
            'priceTiers',
            'branchStocks' => fn ($q) => $q->where('branch_id', $branchId),
        ])
            ->where('tenant_id', $actor->tenant_id)
            ->where('is_active', true)
            ->where(function ($q) use ($clean) {
                $q->where('barcode', $clean)
                    ->orWhere('sku', $clean);
            })
            ->first();

        if (! $product) {
            throw new DomainException("No se encontró un producto activo con código '{$clean}'.", 404);
        }

        return $this->formatProduct($product, $branchId);
    }

    public function createProduct(User $actor, array $data): array
    {
        return DB::transaction(function () use ($actor, $data) {
            $actor->loadMissing('tenant');

            $product = Product::create([
                'tenant_id' => $actor->tenant_id,
                'category_id' => $data['category_id'] ?? null,
                'unit_id' => $data['unit_id'],
                'sku' => strtoupper(trim($data['sku'])),
                'barcode' => ! empty($data['barcode']) ? trim($data['barcode']) : null,
                'name' => trim($data['name']),
                'description' => $data['description'] ?? null,
                'cost_price' => $data['cost_price'] ?? 0,
                'sale_price' => $data['sale_price'],
                'wholesale_price' => $data['wholesale_price'] ?? null,
                'wholesale_min_qty' => $data['wholesale_min_qty'] ?? null,
                'tax_rate' => $data['tax_rate'] ?? $actor->tenant->default_tax_rate,
                'tax_included' => $data['tax_included'] ?? true,
                'track_stock' => $data['track_stock'] ?? true,
                'is_active' => $data['is_active'] ?? true,
            ]);

            if (! empty($data['price_tiers']) && is_array($data['price_tiers'])) {
                foreach ($data['price_tiers'] as $tier) {
                    $product->priceTiers()->create([
                        'name' => trim($tier['name']),
                        'min_quantity' => $tier['min_quantity'],
                        'unit_price' => $tier['unit_price'],
                    ]);
                }
            }

            $stockRow = BranchProductStock::create([
                'branch_id' => $actor->branch_id,
                'product_id' => $product->id,
                'stock' => 0,
                'min_stock' => $data['min_stock'] ?? 0,
                'location' => $data['location'] ?? null,
            ]);

            $initialStock = isset($data['initial_stock']) ? (float) $data['initial_stock'] : 0.0;
            if ($initialStock > 0) {
                $locked = $this->inventoryService->lockBranchStocks($actor->branch_id, [$product->id]);
                $this->inventoryService->recordStockChange(
                    actor: $actor,
                    product: $product,
                    lockedStock: $locked[$product->id] ?? $stockRow,
                    movementType: 'initial',
                    quantity: $initialStock,
                    isIncrement: true,
                    unitCost: (float) $product->cost_price,
                    referenceType: 'ProductCreate',
                    referenceId: $product->id,
                    referenceFolio: 'ALT-'.$product->sku,
                    notes: 'Existencia inicial al dar de alta el producto'
                );
            }

            $product->load(['category', 'unit', 'priceTiers', 'branchStocks' => fn ($q) => $q->where('branch_id', $actor->branch_id)]);

            return $this->formatProduct($product, $actor->branch_id);
        });
    }

    public function updateProduct(User $actor, Product $product, array $data): array
    {
        if ($product->tenant_id !== $actor->tenant_id) {
            throw new DomainException('Producto no encontrado en tu empresa.', 404);
        }

        return DB::transaction(function () use ($actor, $product, $data) {
            $product->update([
                'category_id' => array_key_exists('category_id', $data) ? $data['category_id'] : $product->category_id,
                'unit_id' => $data['unit_id'] ?? $product->unit_id,
                'sku' => isset($data['sku']) ? strtoupper(trim($data['sku'])) : $product->sku,
                'barcode' => array_key_exists('barcode', $data) ? (! empty($data['barcode']) ? trim($data['barcode']) : null) : $product->barcode,
                'name' => isset($data['name']) ? trim($data['name']) : $product->name,
                'description' => array_key_exists('description', $data) ? $data['description'] : $product->description,
                'cost_price' => $data['cost_price'] ?? $product->cost_price,
                'sale_price' => $data['sale_price'] ?? $product->sale_price,
                'wholesale_price' => array_key_exists('wholesale_price', $data) ? $data['wholesale_price'] : $product->wholesale_price,
                'wholesale_min_qty' => array_key_exists('wholesale_min_qty', $data) ? $data['wholesale_min_qty'] : $product->wholesale_min_qty,
                'tax_rate' => $data['tax_rate'] ?? $product->tax_rate,
                'tax_included' => $data['tax_included'] ?? $product->tax_included,
                'track_stock' => $data['track_stock'] ?? $product->track_stock,
                'is_active' => $data['is_active'] ?? $product->is_active,
            ]);

            if (array_key_exists('price_tiers', $data) && is_array($data['price_tiers'])) {
                $product->priceTiers()->delete();
                foreach ($data['price_tiers'] as $tier) {
                    $product->priceTiers()->create([
                        'name' => trim($tier['name']),
                        'min_quantity' => $tier['min_quantity'],
                        'unit_price' => $tier['unit_price'],
                    ]);
                }
            }

            if (array_key_exists('min_stock', $data) || array_key_exists('location', $data)) {
                $stockRow = BranchProductStock::firstOrCreate(
                    ['branch_id' => $actor->branch_id, 'product_id' => $product->id],
                    ['stock' => 0, 'min_stock' => 0]
                );
                $stockRow->update([
                    'min_stock' => array_key_exists('min_stock', $data) ? ($data['min_stock'] ?? 0) : $stockRow->min_stock,
                    'location' => array_key_exists('location', $data) ? $data['location'] : $stockRow->location,
                ]);
            }

            $product->load(['category', 'unit', 'priceTiers', 'branchStocks' => fn ($q) => $q->where('branch_id', $actor->branch_id)]);

            return $this->formatProduct($product, $actor->branch_id);
        });
    }

    public function listCategories(User $actor): Collection
    {
        return Category::withCount('products')
            ->where('tenant_id', $actor->tenant_id)
            ->orderBy('name')
            ->get();
    }
}
