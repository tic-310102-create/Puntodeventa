<?php

namespace App\Domains\Customers;

use App\Exceptions\DomainException;
use App\Models\Customer;
use App\Models\User;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;

class CustomerService
{
    public function listCustomers(User $actor, array $filters): LengthAwarePaginator
    {
        $query = Customer::query()
            ->withCount(['sales' => fn ($q) => $q->where('status', 'completed')])
            ->withSum(['sales as total_spent' => fn ($q) => $q->where('status', 'completed')], 'total')
            ->where('tenant_id', $actor->tenant_id);

        if (! empty($filters['search'])) {
            $term = trim($filters['search']);
            $query->where(function ($q) use ($term) {
                $q->where('name', 'like', "%{$term}%")
                    ->orWhere('code', 'like', "%{$term}%")
                    ->orWhere('phone', 'like', "%{$term}%")
                    ->orWhere('rfc', 'like', "%{$term}%");
            });
        }

        $perPage = min(100, max(10, (int) ($filters['per_page'] ?? 30)));

        return $query->orderByDesc('is_default')->orderBy('name')->paginate($perPage);
    }

    public function createCustomer(User $actor, array $data): Customer
    {
        return DB::transaction(function () use ($actor, $data) {
            $next = Customer::where('tenant_id', $actor->tenant_id)->lockForUpdate()->count() + 1;
            $code = ! empty($data['code'])
                ? strtoupper(trim($data['code']))
                : 'CLI-'.str_pad((string) $next, 4, '0', STR_PAD_LEFT);

            return Customer::create([
                'tenant_id' => $actor->tenant_id,
                'code' => $code,
                'name' => trim($data['name']),
                'rfc' => ! empty($data['rfc']) ? strtoupper(trim($data['rfc'])) : null,
                'phone' => $data['phone'] ?? null,
                'email' => $data['email'] ?? null,
                'address' => $data['address'] ?? null,
                'credit_limit' => $data['credit_limit'] ?? 0,
                'current_balance' => 0,
                'is_default' => false,
                'is_active' => $data['is_active'] ?? true,
            ]);
        });
    }

    public function updateCustomer(User $actor, Customer $customer, array $data): Customer
    {
        if ($customer->tenant_id !== $actor->tenant_id) {
            throw new DomainException('Cliente no encontrado.', 404);
        }

        if ($customer->is_default && isset($data['is_active']) && ! $data['is_active']) {
            throw new DomainException('No se puede desactivar el cliente Público en General.');
        }

        $customer->update([
            'name' => isset($data['name']) ? trim($data['name']) : $customer->name,
            'rfc' => array_key_exists('rfc', $data) ? (! empty($data['rfc']) ? strtoupper(trim($data['rfc'])) : null) : $customer->rfc,
            'phone' => array_key_exists('phone', $data) ? $data['phone'] : $customer->phone,
            'email' => array_key_exists('email', $data) ? $data['email'] : $customer->email,
            'address' => array_key_exists('address', $data) ? $data['address'] : $customer->address,
            'credit_limit' => $customer->is_default ? 0 : ($data['credit_limit'] ?? $customer->credit_limit),
            'is_active' => $data['is_active'] ?? $customer->is_active,
        ]);

        return $customer->refresh();
    }
}
