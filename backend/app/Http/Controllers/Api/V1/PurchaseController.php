<?php

namespace App\Http\Controllers\Api\V1;

use App\Domains\Purchases\PurchaseService;
use App\Http\Controllers\Controller;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class PurchaseController extends Controller
{
    public function __construct(
        private readonly PurchaseService $purchaseService
    ) {}

    public function index(Request $request): JsonResponse
    {
        $paginator = $this->purchaseService->listPurchases($request->user(), $request->all());

        return ApiResponse::paginated($paginator);
    }

    public function store(Request $request): JsonResponse
    {
        $actor = $request->user();

        $validated = $request->validate([
            'supplier_id' => ['required', 'integer', Rule::exists('suppliers', 'id')->where('tenant_id', $actor->tenant_id)],
            'invoice_number' => ['nullable', 'string', 'max:80'],
            'notes' => ['nullable', 'string', 'max:255'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.product_id' => ['required', 'integer', Rule::exists('products', 'id')->where('tenant_id', $actor->tenant_id)],
            'items.*.quantity' => ['required', 'numeric', 'min:0.001'],
            'items.*.unit_cost' => ['required', 'numeric', 'min:0'],
            'items.*.new_sale_price' => ['nullable', 'numeric', 'min:0.01'],
            'items.*.tax_rate' => ['nullable', 'numeric', 'min:0', 'max:100'],
        ]);

        $purchase = $this->purchaseService->createPurchase($actor, $validated);

        return ApiResponse::success($purchase, "Compra {$purchase->folio} registrada e inventario actualizado.", 201);
    }
}
