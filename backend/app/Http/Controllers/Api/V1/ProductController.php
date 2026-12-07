<?php

namespace App\Http\Controllers\Api\V1;

use App\Domains\Catalog\CatalogService;
use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Models\Unit;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class ProductController extends Controller
{
    public function __construct(
        private readonly CatalogService $catalogService
    ) {}

    public function index(Request $request): JsonResponse
    {
        $actor = $request->user();
        $paginator = $this->catalogService->listProducts($actor, $request->all());

        $items = collect($paginator->items())->map(
            fn (Product $p) => $this->catalogService->formatProduct($p, $actor->branch_id)
        )->values()->all();

        return ApiResponse::paginated($paginator, $items);
    }

    public function lookupByCode(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'code' => ['required', 'string', 'max:64'],
        ]);

        $product = $this->catalogService->findByCode($request->user(), $validated['code']);

        return ApiResponse::success($product);
    }

    public function catalogsMeta(Request $request): JsonResponse
    {
        $actor = $request->user();

        return ApiResponse::success([
            'categories' => $this->catalogService->listCategories($actor),
            'units' => Unit::where('tenant_id', $actor->tenant_id)->orderBy('id')->get(),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $actor = $request->user();

        $validated = $request->validate([
            'category_id' => ['nullable', 'integer', Rule::exists('categories', 'id')->where('tenant_id', $actor->tenant_id)],
            'unit_id' => ['required', 'integer', Rule::exists('units', 'id')->where('tenant_id', $actor->tenant_id)],
            'sku' => [
                'required',
                'string',
                'max:60',
                Rule::unique('products', 'sku')->where('tenant_id', $actor->tenant_id),
            ],
            'barcode' => [
                'nullable',
                'string',
                'max:64',
                Rule::unique('products', 'barcode')->where('tenant_id', $actor->tenant_id),
            ],
            'name' => ['required', 'string', 'max:180'],
            'description' => ['nullable', 'string', 'max:1000'],
            'cost_price' => ['required', 'numeric', 'min:0'],
            'sale_price' => ['required', 'numeric', 'min:0.01'],
            'wholesale_price' => ['nullable', 'numeric', 'min:0'],
            'wholesale_min_qty' => ['nullable', 'numeric', 'min:0.001'],
            'tax_rate' => ['required', 'numeric', 'min:0', 'max:100'],
            'tax_included' => ['boolean'],
            'track_stock' => ['boolean'],
            'is_active' => ['boolean'],
            'initial_stock' => ['nullable', 'numeric', 'min:0'],
            'min_stock' => ['nullable', 'numeric', 'min:0'],
            'location' => ['nullable', 'string', 'max:80'],
            'price_tiers' => ['nullable', 'array'],
            'price_tiers.*.name' => ['required_with:price_tiers', 'string', 'max:80'],
            'price_tiers.*.min_quantity' => ['required_with:price_tiers', 'numeric', 'min:0.001'],
            'price_tiers.*.unit_price' => ['required_with:price_tiers', 'numeric', 'min:0.01'],
        ]);

        $created = $this->catalogService->createProduct($actor, $validated);

        return ApiResponse::success($created, 'Producto registrado exitosamente.', 201);
    }

    public function update(Request $request, Product $product): JsonResponse
    {
        $actor = $request->user();

        $validated = $request->validate([
            'category_id' => ['nullable', 'integer', Rule::exists('categories', 'id')->where('tenant_id', $actor->tenant_id)],
            'unit_id' => ['sometimes', 'integer', Rule::exists('units', 'id')->where('tenant_id', $actor->tenant_id)],
            'sku' => [
                'sometimes',
                'string',
                'max:60',
                Rule::unique('products', 'sku')->where('tenant_id', $actor->tenant_id)->ignore($product->id),
            ],
            'barcode' => [
                'nullable',
                'string',
                'max:64',
                Rule::unique('products', 'barcode')->where('tenant_id', $actor->tenant_id)->ignore($product->id),
            ],
            'name' => ['sometimes', 'string', 'max:180'],
            'description' => ['nullable', 'string', 'max:1000'],
            'cost_price' => ['sometimes', 'numeric', 'min:0'],
            'sale_price' => ['sometimes', 'numeric', 'min:0.01'],
            'wholesale_price' => ['nullable', 'numeric', 'min:0'],
            'wholesale_min_qty' => ['nullable', 'numeric', 'min:0.001'],
            'tax_rate' => ['sometimes', 'numeric', 'min:0', 'max:100'],
            'tax_included' => ['boolean'],
            'track_stock' => ['boolean'],
            'is_active' => ['boolean'],
            'min_stock' => ['nullable', 'numeric', 'min:0'],
            'location' => ['nullable', 'string', 'max:80'],
            'price_tiers' => ['nullable', 'array'],
            'price_tiers.*.name' => ['required_with:price_tiers', 'string', 'max:80'],
            'price_tiers.*.min_quantity' => ['required_with:price_tiers', 'numeric', 'min:0.001'],
            'price_tiers.*.unit_price' => ['required_with:price_tiers', 'numeric', 'min:0.01'],
        ]);

        $updated = $this->catalogService->updateProduct($actor, $product, $validated);

        return ApiResponse::success($updated, 'Producto actualizado correctamente.');
    }
}
