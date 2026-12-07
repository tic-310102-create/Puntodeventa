<?php

namespace App\Http\Controllers\Api\V1;

use App\Domains\Auth\AuthService;
use App\Http\Controllers\Controller;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class BusinessSettingsController extends Controller
{
    public function __construct(
        private readonly AuthService $authService
    ) {}

    public function show(Request $request): JsonResponse
    {
        $user = $request->user()->load(['tenant', 'branch']);

        return ApiResponse::success([
            'tenant' => $user->tenant,
            'branch' => $user->branch,
        ]);
    }

    public function update(Request $request): JsonResponse
    {
        $user = $request->user()->load(['tenant', 'branch']);

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:150'],
            'legal_name' => ['nullable', 'string', 'max:180'],
            'rfc' => ['nullable', 'string', 'max:20'],
            'address' => ['nullable', 'string', 'max:255'],
            'phone' => ['nullable', 'string', 'max:30'],
            'default_tax_rate' => ['required', 'numeric', 'min:0', 'max:100'],
            'ticket_header' => ['nullable', 'string', 'max:255'],
            'ticket_footer' => ['nullable', 'string', 'max:255'],
            'branch_name' => ['required', 'string', 'max:120'],
        ]);

        $user->tenant->update([
            'name' => trim($validated['name']),
            'legal_name' => $validated['legal_name'] ? trim($validated['legal_name']) : null,
            'rfc' => $validated['rfc'] ? strtoupper(trim($validated['rfc'])) : null,
            'address' => $validated['address'] ? trim($validated['address']) : null,
            'phone' => $validated['phone'] ? trim($validated['phone']) : null,
            'default_tax_rate' => $validated['default_tax_rate'],
            'ticket_header' => $validated['ticket_header'] ? trim($validated['ticket_header']) : null,
            'ticket_footer' => $validated['ticket_footer'] ? trim($validated['ticket_footer']) : null,
        ]);

        $user->branch->update([
            'name' => trim($validated['branch_name']),
            'address' => $validated['address'] ? trim($validated['address']) : null,
            'phone' => $validated['phone'] ? trim($validated['phone']) : null,
        ]);

        return ApiResponse::success([
            'user' => $this->authService->formatUser($user->refresh()),
        ], 'Configuración comercial actualizada correctamente.');
    }
}
