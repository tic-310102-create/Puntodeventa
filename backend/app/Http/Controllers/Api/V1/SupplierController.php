<?php

namespace App\Http\Controllers\Api\V1;

use App\Exceptions\DomainException;
use App\Http\Controllers\Controller;
use App\Models\Supplier;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SupplierController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $actor = $request->user();
        $query = Supplier::withCount('purchases')->where('tenant_id', $actor->tenant_id);

        if ($request->filled('search')) {
            $term = trim((string) $request->input('search'));
            $query->where(function ($q) use ($term) {
                $q->where('name', 'like', "%{$term}%")
                    ->orWhere('business_name', 'like', "%{$term}%")
                    ->orWhere('rfc', 'like', "%{$term}%")
                    ->orWhere('contact_name', 'like', "%{$term}%");
            });
        }

        return ApiResponse::success($query->orderBy('name')->get());
    }

    public function store(Request $request): JsonResponse
    {
        $actor = $request->user();
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:160'],
            'business_name' => ['nullable', 'string', 'max:180'],
            'rfc' => ['nullable', 'string', 'max:20'],
            'contact_name' => ['nullable', 'string', 'max:120'],
            'phone' => ['nullable', 'string', 'max:30'],
            'email' => ['nullable', 'email', 'max:120'],
            'address' => ['nullable', 'string', 'max:255'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'is_active' => ['boolean'],
        ]);

        $supplier = Supplier::create(array_merge($validated, [
            'tenant_id' => $actor->tenant_id,
            'rfc' => ! empty($validated['rfc']) ? strtoupper(trim($validated['rfc'])) : null,
            'is_active' => $validated['is_active'] ?? true,
        ]));

        return ApiResponse::success($supplier, 'Proveedor registrado.', 201);
    }

    public function update(Request $request, Supplier $supplier): JsonResponse
    {
        if ($supplier->tenant_id !== $request->user()->tenant_id) {
            throw new DomainException('Proveedor no encontrado.', 404);
        }

        $validated = $request->validate([
            'name' => ['sometimes', 'string', 'max:160'],
            'business_name' => ['nullable', 'string', 'max:180'],
            'rfc' => ['nullable', 'string', 'max:20'],
            'contact_name' => ['nullable', 'string', 'max:120'],
            'phone' => ['nullable', 'string', 'max:30'],
            'email' => ['nullable', 'email', 'max:120'],
            'address' => ['nullable', 'string', 'max:255'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'is_active' => ['boolean'],
        ]);

        if (isset($validated['rfc'])) {
            $validated['rfc'] = ! empty($validated['rfc']) ? strtoupper(trim($validated['rfc'])) : null;
        }

        $supplier->update($validated);

        return ApiResponse::success($supplier, 'Proveedor actualizado.');
    }
}
