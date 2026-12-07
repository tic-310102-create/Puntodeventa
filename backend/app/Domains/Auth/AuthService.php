<?php

namespace App\Domains\Auth;

use App\Exceptions\DomainException;
use App\Models\CashSession;
use App\Models\User;
use Illuminate\Support\Facades\Hash;

class AuthService
{
    public function login(string $email, string $password, string $deviceName = 'pos-spa'): array
    {
        $user = User::with(['role.permissions', 'tenant', 'branch'])
            ->where('email', strtolower(trim($email)))
            ->first();

        if (! $user || ! Hash::check($password, $user->password)) {
            throw new DomainException('Credenciales inválidas. Verifica tu correo y contraseña.', 401);
        }

        if (! $user->is_active) {
            throw new DomainException('Tu cuenta de usuario está desactivada. Contacta al administrador.', 403);
        }

        $token = $user->createToken($deviceName)->plainTextToken;

        return [
            'token' => $token,
            'user' => $this->formatUser($user),
            'active_cash_session' => $this->getActiveCashSession($user),
        ];
    }

    public function formatUser(User $user): array
    {
        $user->loadMissing(['role.permissions', 'tenant', 'branch']);

        return [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'role' => [
                'id' => $user->role->id,
                'slug' => $user->role->slug,
                'name' => $user->role->name,
            ],
            'permissions' => $user->permissionSlugs(),
            'tenant' => [
                'id' => $user->tenant->id,
                'name' => $user->tenant->name,
                'legal_name' => $user->tenant->legal_name,
                'rfc' => $user->tenant->rfc,
                'address' => $user->tenant->address,
                'phone' => $user->tenant->phone,
                'currency' => $user->tenant->currency,
                'default_tax_rate' => (float) $user->tenant->default_tax_rate,
                'ticket_header' => $user->tenant->ticket_header,
                'ticket_footer' => $user->tenant->ticket_footer,
            ],
            'branch' => [
                'id' => $user->branch->id,
                'tenant_id' => $user->branch->tenant_id,
                'code' => $user->branch->code,
                'name' => $user->branch->name,
                'address' => $user->branch->address,
                'phone' => $user->branch->phone,
                'is_main' => (bool) $user->branch->is_main,
            ],
        ];
    }

    public function getActiveCashSession(User $user): ?CashSession
    {
        return CashSession::with(['cashRegister', 'opener', 'movements.user'])
            ->where('branch_id', $user->branch_id)
            ->where('status', 'open')
            ->latest('opened_at')
            ->first();
    }
}
