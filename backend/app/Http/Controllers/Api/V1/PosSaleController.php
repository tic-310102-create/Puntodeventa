<?php

namespace App\Http\Controllers\Api\V1;

use App\Domains\Pos\PosSaleService;
use App\Http\Controllers\Controller;
use App\Models\Sale;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class PosSaleController extends Controller
{
    public function __construct(
        private readonly PosSaleService $posSaleService
    ) {}

    public function index(Request $request): JsonResponse
    {
        $paginator = $this->posSaleService->listSales($request->user(), $request->all());

        return ApiResponse::paginated($paginator);
    }

    public function show(Request $request, Sale $sale): JsonResponse
    {
        return ApiResponse::success($this->posSaleService->getSaleDetail($request->user(), $sale));
    }

    public function store(Request $request): JsonResponse
    {
        $actor = $request->user();

        $validated = $request->validate([
            'cash_session_id' => ['nullable', 'integer', Rule::exists('cash_sessions', 'id')->where('branch_id', $actor->branch_id)],
            'customer_id' => ['nullable', 'integer', Rule::exists('customers', 'id')->where('tenant_id', $actor->tenant_id)],
            'global_discount' => ['nullable', 'numeric', 'min:0'],
            'notes' => ['nullable', 'string', 'max:255'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.product_id' => ['required', 'integer', Rule::exists('products', 'id')->where('tenant_id', $actor->tenant_id)],
            'items.*.quantity' => ['required', 'numeric', 'min:0.001'],
            'items.*.unit_price' => ['nullable', 'numeric', 'min:0.01'],
            'items.*.discount_amount' => ['nullable', 'numeric', 'min:0'],
            'payments' => ['required', 'array', 'min:1'],
            'payments.*.payment_method' => ['required', Rule::in(['cash', 'card', 'transfer', 'credit'])],
            'payments.*.amount' => ['required', 'numeric', 'min:0.01'],
            'payments.*.amount_tendered' => ['nullable', 'numeric', 'min:0'],
            'payments.*.reference' => ['nullable', 'string', 'max:100'],
        ]);

        $sale = $this->posSaleService->createSale($actor, $validated);

        return ApiResponse::success($sale, "Venta {$sale->folio} registrada correctamente.", 201);
    }

    public function cancel(Request $request, Sale $sale): JsonResponse
    {
        $validated = $request->validate([
            'reason' => ['required', 'string', 'min:3', 'max:255'],
        ]);

        $cancelled = $this->posSaleService->cancelSale($request->user(), $sale, $validated['reason']);

        return ApiResponse::success($cancelled, "Venta {$cancelled->folio} cancelada y existencias devueltas al Kardex.");
    }
}
