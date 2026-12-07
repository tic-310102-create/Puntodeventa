<?php

namespace App\Http\Controllers\Api\V1;

use App\Domains\Catalog\CatalogService;
use App\Exceptions\DomainException;
use App\Http\Controllers\Controller;
use App\Models\Category;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class CategoryController extends Controller
{
    public function __construct(
        private readonly CatalogService $catalogService
    ) {}

    public function index(Request $request): JsonResponse
    {
        return ApiResponse::success($this->catalogService->listCategories($request->user()));
    }

    public function store(Request $request): JsonResponse
    {
        $actor = $request->user();
        $validated = $request->validate([
            'name' => [
                'required',
                'string',
                'max:100',
                Rule::unique('categories', 'name')->where('tenant_id', $actor->tenant_id),
            ],
            'description' => ['nullable', 'string', 'max:255'],
            'color' => ['nullable', 'string', 'max:20'],
            'is_active' => ['boolean'],
        ]);

        $category = Category::create([
            'tenant_id' => $actor->tenant_id,
            'name' => trim($validated['name']),
            'description' => $validated['description'] ?? null,
            'color' => $validated['color'] ?? '#4f46e5',
            'is_active' => $validated['is_active'] ?? true,
        ]);

        return ApiResponse::success($category->loadCount('products'), 'Categoría creada correctamente.', 201);
    }

    public function update(Request $request, Category $category): JsonResponse
    {
        $actor = $request->user();
        if ($category->tenant_id !== $actor->tenant_id) {
            throw new DomainException('Categoría no encontrada.', 404);
        }

        $validated = $request->validate([
            'name' => [
                'sometimes',
                'required',
                'string',
                'max:100',
                Rule::unique('categories', 'name')->where('tenant_id', $actor->tenant_id)->ignore($category->id),
            ],
            'description' => ['nullable', 'string', 'max:255'],
            'color' => ['nullable', 'string', 'max:20'],
            'is_active' => ['boolean'],
        ]);

        if (isset($validated['name'])) {
            $validated['name'] = trim($validated['name']);
        }

        $category->update($validated);

        return ApiResponse::success($category->refresh()->loadCount('products'), 'Categoría actualizada correctamente.');
    }

    public function destroy(Request $request, Category $category): JsonResponse
    {
        $actor = $request->user();
        if ($category->tenant_id !== $actor->tenant_id) {
            throw new DomainException('Categoría no encontrada.', 404);
        }

        DB::transaction(function () use ($category) {
            // Los productos asociados pasan limpiamente a "Sin categoría" (category_id = null)
            $category->products()->update(['category_id' => null]);
            $category->delete();
        });

        return ApiResponse::success(null, 'Categoría eliminada correctamente.');
    }
}
