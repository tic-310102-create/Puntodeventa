<?php

namespace App\Domains\CashRegister;

use App\Exceptions\DomainException;
use App\Models\CashMovement;
use App\Models\CashRegister;
use App\Models\CashSession;
use App\Models\SalePayment;
use App\Models\User;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class CashSessionService
{
    public function listRegisters(User $actor): Collection
    {
        return CashRegister::where('branch_id', $actor->branch_id)
            ->where('is_active', true)
            ->orderBy('code')
            ->get();
    }

    public function createRegister(User $actor, array $data): CashRegister
    {
        return DB::transaction(function () use ($actor, $data) {
            $count = CashRegister::where('branch_id', $actor->branch_id)->lockForUpdate()->count() + 1;
            $code = ! empty($data['code'])
                ? strtoupper(trim($data['code']))
                : 'CAJA-'.str_pad((string) $count, 2, '0', STR_PAD_LEFT);

            $exists = CashRegister::where('branch_id', $actor->branch_id)
                ->where('code', $code)
                ->where('is_active', true)
                ->exists();

            if ($exists) {
                throw new DomainException("Ya existe una caja activa con el código '{$code}'.");
            }

            return CashRegister::create([
                'tenant_id' => $actor->tenant_id,
                'branch_id' => $actor->branch_id,
                'code' => $code,
                'name' => trim($data['name']),
                'is_active' => true,
            ]);
        });
    }

    public function updateRegister(User $actor, CashRegister $register, array $data): CashRegister
    {
        if ($register->branch_id !== $actor->branch_id || ! $register->is_active) {
            throw new DomainException('Caja no encontrada en esta sucursal.', 404);
        }

        $newCode = isset($data['code']) ? strtoupper(trim($data['code'])) : $register->code;

        $duplicate = CashRegister::where('branch_id', $actor->branch_id)
            ->where('code', $newCode)
            ->where('id', '!=', $register->id)
            ->exists();

        if ($duplicate) {
            throw new DomainException("Ya existe otra caja con el código '{$newCode}'.");
        }

        $register->update([
            'code' => $newCode,
            'name' => isset($data['name']) ? trim($data['name']) : $register->name,
        ]);

        return $register->refresh();
    }

    public function deleteRegister(User $actor, CashRegister $register): void
    {
        if ($register->branch_id !== $actor->branch_id) {
            throw new DomainException('Caja no encontrada en esta sucursal.', 404);
        }

        DB::transaction(function () use ($register) {
            $locked = CashRegister::lockForUpdate()->findOrFail($register->id);

            $hasOpenSession = CashSession::where('cash_register_id', $locked->id)
                ->where('status', 'open')
                ->exists();

            if ($hasOpenSession) {
                throw new DomainException(
                    "No puedes eliminar '{$locked->name}' mientras tiene un turno abierto. Realiza primero el corte de caja."
                );
            }

            $totalSessions = CashSession::where('cash_register_id', $locked->id)->count();
            if ($totalSessions === 0) {
                $locked->delete();
            } else {
                // Archivar preservando historial de cortes cerrados y liberando el código original
                $archivedSuffix = '-DEL'.$locked->id;
                $locked->update([
                    'code' => substr($locked->code, 0, 20).$archivedSuffix,
                    'is_active' => false,
                ]);
            }
        });
    }

    public function getOpenSessions(User $actor): Collection
    {
        $sessions = CashSession::with(['cashRegister', 'opener:id,name', 'closer:id,name', 'movements.user:id,name'])
            ->where('branch_id', $actor->branch_id)
            ->where('status', 'open')
            ->orderByDesc('opened_at')
            ->get();

        return $sessions->map(fn (CashSession $s) => $this->recalculateSessionTotals($s));
    }

    public function getActiveSession(User $actor): ?CashSession
    {
        // Prioriza la caja abierta por el usuario actual; si no, la más reciente abierta en la sucursal
        $session = CashSession::with(['cashRegister', 'opener:id,name', 'closer:id,name', 'movements.user:id,name'])
            ->where('branch_id', $actor->branch_id)
            ->where('status', 'open')
            ->orderByRaw('CASE WHEN opened_by = ? THEN 0 ELSE 1 END', [$actor->id])
            ->latest('opened_at')
            ->first();

        if ($session) {
            $this->recalculateSessionTotals($session);
        }

        return $session;
    }

    public function listSessions(User $actor, int $perPage = 20): LengthAwarePaginator
    {
        return CashSession::with(['cashRegister', 'opener:id,name', 'closer:id,name'])
            ->where('branch_id', $actor->branch_id)
            ->orderByDesc('id')
            ->paginate($perPage);
    }

    public function recalculateSessionTotals(CashSession $session): CashSession
    {
        $paymentsByMethod = SalePayment::query()
            ->selectRaw('sale_payments.payment_method, COALESCE(SUM(sale_payments.amount), 0) as total_amount')
            ->join('sales', 'sales.id', '=', 'sale_payments.sale_id')
            ->where('sales.cash_session_id', $session->id)
            ->where('sales.status', 'completed')
            ->groupBy('sale_payments.payment_method')
            ->pluck('total_amount', 'payment_method');

        $salesCash = round((float) ($paymentsByMethod['cash'] ?? 0), 2);
        $salesCard = round((float) ($paymentsByMethod['card'] ?? 0), 2);
        $salesTransfer = round((float) ($paymentsByMethod['transfer'] ?? 0), 2);
        $salesCredit = round((float) ($paymentsByMethod['credit'] ?? 0), 2);

        $movementsByType = CashMovement::query()
            ->selectRaw('type, COALESCE(SUM(amount), 0) as total_amount')
            ->where('cash_session_id', $session->id)
            ->groupBy('type')
            ->pluck('total_amount', 'type');

        $cashIn = round((float) ($movementsByType['in'] ?? 0), 2);
        $cashOut = round((float) ($movementsByType['out'] ?? 0), 2);

        $expectedCash = round((float) $session->opening_amount + $salesCash + $cashIn - $cashOut, 2);

        $updates = [
            'sales_cash_total' => $salesCash,
            'sales_card_total' => $salesCard,
            'sales_transfer_total' => $salesTransfer,
            'sales_credit_total' => $salesCredit,
            'cash_in_total' => $cashIn,
            'cash_out_total' => $cashOut,
            'expected_cash' => $expectedCash,
        ];

        if ($session->status === 'closed' && $session->counted_cash !== null) {
            $updates['difference'] = round((float) $session->counted_cash - $expectedCash, 2);
        }

        $session->update($updates);

        return $session->refresh()->load(['cashRegister', 'opener:id,name', 'closer:id,name', 'movements.user:id,name']);
    }

    public function openSession(User $actor, array $data): CashSession
    {
        return DB::transaction(function () use ($actor, $data) {
            $register = CashRegister::where('branch_id', $actor->branch_id)
                ->where('is_active', true)
                ->lockForUpdate()
                ->findOrFail($data['cash_register_id']);

            // Solo bloqueamos si ESA MISMA caja física ya tiene turno abierto (permite operar Caja 1, Caja 2, etc.)
            $existingOpenOnRegister = CashSession::where('cash_register_id', $register->id)
                ->where('status', 'open')
                ->lockForUpdate()
                ->first();

            if ($existingOpenOnRegister) {
                throw new DomainException(
                    "'{$register->name}' ya tiene un turno abierto ({$existingOpenOnRegister->folio}). Ciérralo antes de abrir otro en esa misma caja."
                );
            }

            $nextNumber = CashSession::where('branch_id', $actor->branch_id)->lockForUpdate()->count() + 1;
            $folio = 'CAJ-'.str_pad((string) $nextNumber, 6, '0', STR_PAD_LEFT);
            $openingAmount = round((float) $data['opening_amount'], 2);

            $session = CashSession::create([
                'tenant_id' => $actor->tenant_id,
                'branch_id' => $actor->branch_id,
                'cash_register_id' => $register->id,
                'opened_by' => $actor->id,
                'folio' => $folio,
                'status' => 'open',
                'opening_amount' => $openingAmount,
                'expected_cash' => $openingAmount,
                'opening_notes' => $data['opening_notes'] ?? null,
                'opened_at' => now(),
            ]);

            return $session->load(['cashRegister', 'opener:id,name', 'closer:id,name', 'movements.user:id,name']);
        });
    }

    public function registerMovement(User $actor, CashSession $session, array $data): CashSession
    {
        return DB::transaction(function () use ($actor, $session, $data) {
            $lockedSession = CashSession::where('branch_id', $actor->branch_id)
                ->lockForUpdate()
                ->findOrFail($session->id);

            if ($lockedSession->status !== 'open') {
                throw new DomainException('No se pueden registrar movimientos en una caja ya cerrada.');
            }

            $this->recalculateSessionTotals($lockedSession);

            $amount = round((float) $data['amount'], 2);
            if ($data['type'] === 'out' && $amount > (float) $lockedSession->expected_cash) {
                throw new DomainException(
                    "Efectivo insuficiente en caja para retirar \${$amount}. Disponible estimado: \${$lockedSession->expected_cash}."
                );
            }

            CashMovement::create([
                'cash_session_id' => $lockedSession->id,
                'user_id' => $actor->id,
                'type' => $data['type'],
                'amount' => $amount,
                'concept' => trim($data['concept']),
                'notes' => $data['notes'] ?? null,
            ]);

            return $this->recalculateSessionTotals($lockedSession);
        });
    }

    public function closeSession(User $actor, CashSession $session, array $data): CashSession
    {
        return DB::transaction(function () use ($actor, $session, $data) {
            $lockedSession = CashSession::where('branch_id', $actor->branch_id)
                ->lockForUpdate()
                ->findOrFail($session->id);

            if ($lockedSession->status !== 'open') {
                throw new DomainException('Este turno de caja ya fue cerrado previamente.');
            }

            $this->recalculateSessionTotals($lockedSession);

            $countedCash = round((float) $data['counted_cash'], 2);
            $expectedCash = round((float) $lockedSession->expected_cash, 2);
            $difference = round($countedCash - $expectedCash, 2);

            $lockedSession->update([
                'status' => 'closed',
                'closed_by' => $actor->id,
                'counted_cash' => $countedCash,
                'difference' => $difference,
                'closing_notes' => $data['closing_notes'] ?? null,
                'closed_at' => now(),
            ]);

            return $lockedSession->refresh()->load(['cashRegister', 'opener:id,name', 'closer:id,name', 'movements.user:id,name']);
        });
    }
}
