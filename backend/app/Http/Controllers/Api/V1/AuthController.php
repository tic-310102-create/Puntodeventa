<?php

namespace App\Http\Controllers\Api\V1;

use App\Domains\Auth\AuthService;
use App\Http\Controllers\Controller;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AuthController extends Controller
{
    public function __construct(
        private readonly AuthService $authService
    ) {}

    public function login(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
            'device_name' => ['nullable', 'string', 'max:60'],
        ]);

        $payload = $this->authService->login(
            $validated['email'],
            $validated['password'],
            $validated['device_name'] ?? 'pos-web'
        );

        return ApiResponse::success($payload, 'Sesión iniciada correctamente.');
    }

    public function me(Request $request): JsonResponse
    {
        $user = $request->user();

        return ApiResponse::success([
            'user' => $this->authService->formatUser($user),
            'active_cash_session' => $this->authService->getActiveCashSession($user),
        ]);
    }

    public function logout(Request $request): JsonResponse
    {
        $request->user()?->currentAccessToken()?->delete();

        return ApiResponse::success(null, 'Sesión cerrada correctamente.');
    }
}
