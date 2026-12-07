<?php

namespace App\Http\Controllers\Api\V1;

use App\Domains\Licensing\LicenseService;
use App\Http\Controllers\Controller;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class LicenseController extends Controller
{
    public function __construct(
        private readonly LicenseService $licenseService
    ) {}

    public function status(): JsonResponse
    {
        return ApiResponse::success($this->licenseService->getStatus());
    }

    public function activate(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'license_key' => ['required', 'string', 'min:8', 'max:50'],
        ]);

        $status = $this->licenseService->activate($validated['license_key']);

        return ApiResponse::success($status, 'Licencia activada exitosamente en este equipo.');
    }

    public function sync(): JsonResponse
    {
        $status = $this->licenseService->syncWithServer(true);

        return ApiResponse::success($status, 'Estado de suscripción sincronizado con el servidor.');
    }
}
