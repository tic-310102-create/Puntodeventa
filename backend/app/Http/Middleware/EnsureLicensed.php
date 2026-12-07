<?php

namespace App\Http\Middleware;

use App\Domains\Licensing\LicenseService;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureLicensed
{
    public function __construct(
        private readonly LicenseService $licenseService
    ) {}

    public function handle(Request $request, Closure $next): Response
    {
        $status = $this->licenseService->getStatus();

        // Activa o en días de gracia -> operación completa
        if ($status['can_transact']) {
            return $next($request);
        }

        // Vencida por falta de pago / más de 5 días offline / reloj alterado -> Modo Solo Consulta (GET permitido, escrituras bloqueadas)
        if ($status['can_read']) {
            if (in_array($request->method(), ['GET', 'HEAD', 'OPTIONS'], true)) {
                return $next($request);
            }

            return response()->json([
                'success' => false,
                'code' => 'LICENSE_READONLY',
                'message' => $status['message'],
                'license' => $status,
                'data' => null,
            ], 402);
        }

        // Sin licencia activada, copiada a otra PC o suspendida por fraude -> requiere pantalla de activación
        return response()->json([
            'success' => false,
            'code' => 'LICENSE_REQUIRED',
            'message' => $status['message'],
            'license' => $status,
            'data' => null,
        ], 402);
    }
}
