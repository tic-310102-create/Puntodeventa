<?php

namespace App\Http\Controllers\Api\V1;

use App\Domains\Inventory\InventoryService;
use App\Http\Controllers\Controller;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class InventoryController extends Controller
{
    public function __construct(
        private readonly InventoryService $inventoryService
    ) {}

    public function kardex(Request $request): JsonResponse
    {
        $paginator = $this->inventoryService->listKardex($request->user(), $request->all());

        return ApiResponse::paginated($paginator);
    }

    public function adjust(Request $request): JsonResponse
    {
        $actor = $request->user();

        $validated = $request->validate([
            'product_id' => ['required', 'integer', Rule::exists('products', 'id')->where('tenant_id', $actor->tenant_id)],
            'movement_type' => ['required', Rule::in(['adjustment_in', 'adjustment_out', 'waste'])],
            'quantity' => ['required', 'numeric', 'min:0.001'],
            'unit_cost' => ['nullable', 'numeric', 'min:0'],
            'notes' => ['required', 'string', 'min:3', 'max:255'],
        ]);

        $movement = $this->inventoryService->createManualAdjustment($actor, $validated);

        return ApiResponse::success($movement, 'Movimiento de inventario registrado en Kardex.', 201);
    }
}
