<?php

namespace App\Http\Controllers\Api\V1;

use App\Domains\CashRegister\CashSessionService;
use App\Http\Controllers\Controller;
use App\Models\CashRegister;
use App\Models\CashSession;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class CashSessionController extends Controller
{
    public function __construct(
        private readonly CashSessionService $cashSessionService
    ) {}

    public function status(Request $request): JsonResponse
    {
        $actor = $request->user();
        $openSessions = $this->cashSessionService->getOpenSessions($actor);

        return ApiResponse::success([
            'registers' => $this->cashSessionService->listRegisters($actor),
            'open_sessions' => $openSessions,
            'active_session' => $this->cashSessionService->getActiveSession($actor),
        ]);
    }

    public function storeRegister(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'code' => ['nullable', 'string', 'max:30'],
            'name' => ['required', 'string', 'max:100'],
        ]);

        $register = $this->cashSessionService->createRegister($request->user(), $validated);

        return ApiResponse::success($register, "Caja '{$register->name}' creada correctamente.", 201);
    }

    public function updateRegister(Request $request, CashRegister $cashRegister): JsonResponse
    {
        $validated = $request->validate([
            'code' => ['sometimes', 'required', 'string', 'max:30'],
            'name' => ['sometimes', 'required', 'string', 'max:100'],
        ]);

        $updated = $this->cashSessionService->updateRegister($request->user(), $cashRegister, $validated);

        return ApiResponse::success($updated, 'Datos de la caja actualizados.');
    }

    public function destroyRegister(Request $request, CashRegister $cashRegister): JsonResponse
    {
        $this->cashSessionService->deleteRegister($request->user(), $cashRegister);

        return ApiResponse::success(null, 'Caja eliminada correctamente.');
    }

    public function index(Request $request): JsonResponse
    {
        $paginator = $this->cashSessionService->listSessions(
            $request->user(),
            (int) ($request->input('per_page', 20))
        );

        return ApiResponse::paginated($paginator);
    }

    public function open(Request $request): JsonResponse
    {
        $actor = $request->user();
        $validated = $request->validate([
            'cash_register_id' => [
                'required',
                'integer',
                Rule::exists('cash_registers', 'id')->where('branch_id', $actor->branch_id)->where('is_active', true),
            ],
            'opening_amount' => ['required', 'numeric', 'min:0'],
            'opening_notes' => ['nullable', 'string', 'max:255'],
        ]);

        $session = $this->cashSessionService->openSession($actor, $validated);

        return ApiResponse::success($session, "Turno de caja {$session->folio} abierto exitosamente.", 201);
    }

    public function addMovement(Request $request, CashSession $cashSession): JsonResponse
    {
        $validated = $request->validate([
            'type' => ['required', Rule::in(['in', 'out'])],
            'amount' => ['required', 'numeric', 'min:0.01'],
            'concept' => ['required', 'string', 'min:3', 'max:140'],
            'notes' => ['nullable', 'string', 'max:255'],
        ]);

        $updatedSession = $this->cashSessionService->registerMovement($request->user(), $cashSession, $validated);

        return ApiResponse::success($updatedSession, 'Movimiento de efectivo registrado.', 201);
    }

    public function close(Request $request, CashSession $cashSession): JsonResponse
    {
        $validated = $request->validate([
            'counted_cash' => ['required', 'numeric', 'min:0'],
            'closing_notes' => ['nullable', 'string', 'max:255'],
        ]);

        $closedSession = $this->cashSessionService->closeSession($request->user(), $cashSession, $validated);

        return ApiResponse::success($closedSession, "Corte de caja {$closedSession->folio} realizado correctamente.");
    }
}
