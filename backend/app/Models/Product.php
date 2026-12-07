<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Product extends Model
{
    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'cost_price' => 'float',
            'sale_price' => 'float',
            'wholesale_price' => 'float',
            'wholesale_min_qty' => 'float',
            'tax_rate' => 'float',
            'tax_included' => 'boolean',
            'track_stock' => 'boolean',
            'is_active' => 'boolean',
        ];
    }

    public function tenant(): BelongsTo
    {
        return $this->belongsTo(Tenant::class);
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class);
    }

    public function unit(): BelongsTo
    {
        return $this->belongsTo(Unit::class);
    }

    public function priceTiers(): HasMany
    {
        return $this->hasMany(ProductPriceTier::class)->orderBy('min_quantity');
    }

    public function branchStocks(): HasMany
    {
        return $this->hasMany(BranchProductStock::class);
    }

    public function stockForBranch(int $branchId): ?BranchProductStock
    {
        if ($this->relationLoaded('branchStocks')) {
            return $this->branchStocks->firstWhere('branch_id', $branchId);
        }

        return $this->branchStocks()->where('branch_id', $branchId)->first();
    }
}
