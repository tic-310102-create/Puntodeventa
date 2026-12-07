<?php

namespace Database\Seeders;

use App\Models\Branch;
use App\Models\CashRegister;
use App\Models\Customer;
use App\Models\Permission;
use App\Models\Role;
use App\Models\Tenant;
use App\Models\Unit;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        DB::transaction(function () {
            // 1. Empresa y Sucursal Principal (limpias, listas para personalizar)
            $tenant = Tenant::create([
                'name' => 'Mi Negocio',
                'legal_name' => null,
                'rfc' => null,
                'address' => null,
                'phone' => null,
                'email' => null,
                'currency' => 'MXN',
                'default_tax_rate' => 16.00,
                'allow_negative_stock' => false,
                'ticket_header' => '¡Gracias por visitarnos!',
                'ticket_footer' => 'Gracias por su compra. Conserve su comprobante.',
                'is_active' => true,
            ]);

            $branch = Branch::create([
                'tenant_id' => $tenant->id,
                'code' => 'SUC-01',
                'name' => 'Sucursal Principal',
                'address' => null,
                'phone' => null,
                'is_main' => true,
                'is_active' => true,
            ]);

            // 2. Permisos y Roles base (RBAC)
            $permissionsList = [
                ['slug' => 'pos.access', 'module' => 'pos', 'name' => 'Operar Punto de Venta'],
                ['slug' => 'pos.discount', 'module' => 'pos', 'name' => 'Aplicar descuentos en caja'],
                ['slug' => 'pos.cancel_sale', 'module' => 'pos', 'name' => 'Cancelar ventas'],
                ['slug' => 'cash.manage', 'module' => 'cash', 'name' => 'Apertura, movimientos y corte de caja'],
                ['slug' => 'catalog.view', 'module' => 'catalog', 'name' => 'Consultar catálogo de productos'],
                ['slug' => 'catalog.manage', 'module' => 'catalog', 'name' => 'Crear y editar productos/categorías'],
                ['slug' => 'inventory.view', 'module' => 'inventory', 'name' => 'Consultar existencias y Kardex'],
                ['slug' => 'inventory.adjust', 'module' => 'inventory', 'name' => 'Registrar ajustes y mermas'],
                ['slug' => 'purchases.view', 'module' => 'purchases', 'name' => 'Consultar compras'],
                ['slug' => 'purchases.create', 'module' => 'purchases', 'name' => 'Registrar entradas de mercancía'],
                ['slug' => 'suppliers.manage', 'module' => 'purchases', 'name' => 'Gestionar proveedores'],
                ['slug' => 'customers.view', 'module' => 'customers', 'name' => 'Consultar clientes'],
                ['slug' => 'customers.manage', 'module' => 'customers', 'name' => 'Crear y editar clientes'],
                ['slug' => 'reports.view', 'module' => 'reports', 'name' => 'Ver dashboard y reportes'],
                ['slug' => 'settings.manage', 'module' => 'settings', 'name' => 'Configurar datos del negocio y ticket'],
            ];

            $permissionIdsBySlug = [];
            foreach ($permissionsList as $perm) {
                $created = Permission::create($perm);
                $permissionIdsBySlug[$perm['slug']] = $created->id;
            }

            $adminRole = Role::create([
                'slug' => 'admin',
                'name' => 'Administrador',
                'description' => 'Control total del sistema, reportes, catálogo y configuración.',
            ]);
            $adminRole->permissions()->sync(array_values($permissionIdsBySlug));

            $cashierRole = Role::create([
                'slug' => 'cashier',
                'name' => 'Cajero',
                'description' => 'Operación de punto de venta, cobros, clientes y corte de caja.',
            ]);
            $cashierRole->permissions()->sync([
                $permissionIdsBySlug['pos.access'],
                $permissionIdsBySlug['pos.discount'],
                $permissionIdsBySlug['cash.manage'],
                $permissionIdsBySlug['catalog.view'],
                $permissionIdsBySlug['customers.view'],
                $permissionIdsBySlug['customers.manage'],
            ]);

            $warehouseRole = Role::create([
                'slug' => 'warehouse',
                'name' => 'Almacén',
                'description' => 'Gestión de catálogo, compras, proveedores, ajustes y Kardex.',
            ]);
            $warehouseRole->permissions()->sync([
                $permissionIdsBySlug['catalog.view'],
                $permissionIdsBySlug['catalog.manage'],
                $permissionIdsBySlug['inventory.view'],
                $permissionIdsBySlug['inventory.adjust'],
                $permissionIdsBySlug['purchases.view'],
                $permissionIdsBySlug['purchases.create'],
                $permissionIdsBySlug['suppliers.manage'],
            ]);

            // 3. Cuentas iniciales por rol
            User::create([
                'tenant_id' => $tenant->id,
                'branch_id' => $branch->id,
                'role_id' => $adminRole->id,
                'name' => 'Administrador General',
                'email' => 'admin@pos.mx',
                'password' => Hash::make('Admin2026*'),
                'is_active' => true,
            ]);

            User::create([
                'tenant_id' => $tenant->id,
                'branch_id' => $branch->id,
                'role_id' => $cashierRole->id,
                'name' => 'Operador de Caja',
                'email' => 'cajero@pos.mx',
                'password' => Hash::make('Caja2026*'),
                'is_active' => true,
            ]);

            User::create([
                'tenant_id' => $tenant->id,
                'branch_id' => $branch->id,
                'role_id' => $warehouseRole->id,
                'name' => 'Encargado de Almacén',
                'email' => 'almacen@pos.mx',
                'password' => Hash::make('Almacen2026*'),
                'is_active' => true,
            ]);

            // 4. Unidades de medida estándar (requeridas para dar de alta productos)
            $unitsData = [
                ['code' => 'PZA', 'name' => 'Pieza', 'allows_decimals' => false],
                ['code' => 'KG', 'name' => 'Kilogramo', 'allows_decimals' => true],
                ['code' => 'LT', 'name' => 'Litro', 'allows_decimals' => true],
                ['code' => 'MT', 'name' => 'Metro', 'allows_decimals' => true],
                ['code' => 'PAQ', 'name' => 'Paquete', 'allows_decimals' => false],
                ['code' => 'CAJA', 'name' => 'Caja', 'allows_decimals' => false],
            ];
            foreach ($unitsData as $u) {
                Unit::create(array_merge($u, ['tenant_id' => $tenant->id]));
            }

            // 5. Cliente Mostrador base (indispensable para ventas rápidas sin cliente específico)
            Customer::create([
                'tenant_id' => $tenant->id,
                'code' => 'CLI-0001',
                'name' => 'Público en General',
                'rfc' => 'XAXX010101000',
                'credit_limit' => 0,
                'current_balance' => 0,
                'is_default' => true,
                'is_active' => true,
            ]);

            // 6. Caja física inicial lista para abrir turno cuando el usuario lo decida
            CashRegister::create([
                'tenant_id' => $tenant->id,
                'branch_id' => $branch->id,
                'code' => 'CAJA-01',
                'name' => 'Caja 1 - Principal',
                'is_active' => true,
            ]);
        });
    }
}
