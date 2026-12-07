<?php

namespace Tests\Feature;

use App\Models\BranchProductStock;
use App\Models\CashRegister;
use App\Models\CashSession;
use App\Models\InventoryMovement;
use App\Models\Unit;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PosSystemFlowTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(DatabaseSeeder::class);
    }

    public function test_rbac_enforces_module_permissions_by_role(): void
    {
        $loginCashier = $this->postJson('/api/v1/auth/login', [
            'email' => 'cajero@pos.mx',
            'password' => 'Caja2026*',
        ])->assertOk();

        $cashierToken = $loginCashier->json('data.token');

        $this->withToken($cashierToken)
            ->getJson('/api/v1/products')
            ->assertOk();

        $this->withToken($cashierToken)
            ->postJson('/api/v1/products', ['sku' => 'X-1', 'name' => 'Test'])
            ->assertStatus(403);

        $this->app['auth']->forgetGuards();

        $loginWarehouse = $this->postJson('/api/v1/auth/login', [
            'email' => 'almacen@pos.mx',
            'password' => 'Almacen2026*',
        ])->assertOk();

        $warehouseToken = $loginWarehouse->json('data.token');

        $this->withToken($warehouseToken)
            ->getJson('/api/v1/inventory/kardex')
            ->assertOk();

        $this->withToken($warehouseToken)
            ->postJson('/api/v1/sales', ['items' => [], 'payments' => []])
            ->assertStatus(403);
    }

    public function test_pos_sale_mixed_payment_updates_stock_kardex_and_cash_drawer_atomically(): void
    {
        $login = $this->postJson('/api/v1/auth/login', [
            'email' => 'admin@pos.mx',
            'password' => 'Admin2026*',
        ])->assertOk();

        $token = $login->json('data.token');
        $unitId = Unit::where('code', 'PZA')->value('id');
        $registerId = CashRegister::firstOrFail()->id;

        // 1. Abrir turno de caja desde cero con $1,000.00
        $this->withToken($token)->postJson('/api/v1/cash-sessions/open', [
            'cash_register_id' => $registerId,
            'opening_amount' => 1000.00,
        ])->assertCreated();

        // 2. Crear producto nuevo con stock inicial 50 y escala Six Pack
        $prodRes = $this->withToken($token)->postJson('/api/v1/products', [
            'unit_id' => $unitId,
            'sku' => 'PROD-001',
            'barcode' => '7501055300075',
            'name' => 'Refresco Prueba 600ml',
            'cost_price' => 13.50,
            'sale_price' => 20.00,
            'tax_rate' => 16.00,
            'tax_included' => true,
            'track_stock' => true,
            'initial_stock' => 50,
            'min_stock' => 10,
            'price_tiers' => [
                ['name' => 'Six Pack (6+)', 'min_quantity' => 6, 'unit_price' => 18.00],
            ],
        ])->assertCreated();

        $productId = $prodRes->json('data.id');

        // 3. Cobrar 6 piezas ($108.00) con pago mixto: $58 efectivo (entrega $100 -> cambio $42) + $50 tarjeta
        $saleRes = $this->withToken($token)->postJson('/api/v1/sales', [
            'items' => [
                ['product_id' => $productId, 'quantity' => 6],
            ],
            'payments' => [
                ['payment_method' => 'cash', 'amount' => 58.00, 'amount_tendered' => 100.00],
                ['payment_method' => 'card', 'amount' => 50.00, 'reference' => 'VOUCHER-991'],
            ],
        ])->assertCreated();

        $saleData = $saleRes->json('data');
        $this->assertEquals(108.00, $saleData['total']);
        $this->assertEquals(42.00, $saleData['payments'][0]['change_given']);
        $this->assertEquals('Six Pack (6+)', $saleData['items'][0]['applied_tier_name']);

        $this->assertEquals(44.0, (float) BranchProductStock::where('product_id', $productId)->value('stock'));

        $kardex = InventoryMovement::where('reference_type', 'Sale')->where('reference_id', $saleData['id'])->first();
        $this->assertNotNull($kardex);
        $this->assertEquals(50.0, (float) $kardex->previous_stock);
        $this->assertEquals(44.0, (float) $kardex->new_stock);

        $session = CashSession::where('status', 'open')->firstOrFail();
        $this->assertEquals(1058.00, (float) $session->expected_cash);

        // 4. Cancelar venta revierte stock y efectivo esperado
        $this->withToken($token)->postJson("/api/v1/sales/{$saleData['id']}/cancel", [
            'reason' => 'Devolución inmediata',
        ])->assertOk();

        $this->assertEquals(50.0, (float) BranchProductStock::where('product_id', $productId)->value('stock'));
        $this->assertEquals(1000.00, (float) $session->refresh()->expected_cash);
    }

    public function test_insufficient_stock_rolls_back_and_purchase_plus_cash_close_work(): void
    {
        $login = $this->postJson('/api/v1/auth/login', [
            'email' => 'admin@pos.mx',
            'password' => 'Admin2026*',
        ])->assertOk();
        $token = $login->json('data.token');

        $unitId = Unit::where('code', 'PZA')->value('id');
        $registerId = CashRegister::firstOrFail()->id;

        $sessionRes = $this->withToken($token)->postJson('/api/v1/cash-sessions/open', [
            'cash_register_id' => $registerId,
            'opening_amount' => 500.00,
        ])->assertCreated();
        $sessionId = $sessionRes->json('data.id');

        $prodRes = $this->withToken($token)->postJson('/api/v1/products', [
            'unit_id' => $unitId,
            'sku' => 'LIM-001',
            'name' => 'Detergente 1kg',
            'cost_price' => 20.00,
            'sale_price' => 30.00,
            'tax_rate' => 16.00,
            'initial_stock' => 3,
        ])->assertCreated();
        $productId = $prodRes->json('data.id');

        // Stock insuficiente (solicita 10, hay 3)
        $this->withToken($token)->postJson('/api/v1/sales', [
            'items' => [['product_id' => $productId, 'quantity' => 10]],
            'payments' => [['payment_method' => 'cash', 'amount' => 300.00, 'amount_tendered' => 300.00]],
        ])->assertStatus(422);

        $this->assertEquals(3.0, (float) BranchProductStock::where('product_id', $productId)->value('stock'));

        // Crear proveedor y compra de 20 unidades
        $supRes = $this->withToken($token)->postJson('/api/v1/suppliers', [
            'name' => 'Proveedor Mayorista S.A.',
        ])->assertCreated();

        $this->withToken($token)->postJson('/api/v1/purchases', [
            'supplier_id' => $supRes->json('data.id'),
            'invoice_number' => 'F-100',
            'items' => [
                ['product_id' => $productId, 'quantity' => 20, 'unit_cost' => 22.00, 'new_sale_price' => 34.00, 'tax_rate' => 16],
            ],
        ])->assertCreated();

        $this->assertEquals(23.0, (float) BranchProductStock::where('product_id', $productId)->value('stock'));

        // Cierre de caja con faltante de $5
        $closeRes = $this->withToken($token)->postJson("/api/v1/cash-sessions/{$sessionId}/close", [
            'counted_cash' => 495.00,
            'closing_notes' => 'Arqueo final',
        ])->assertOk();

        $this->assertEquals('closed', $closeRes->json('data.status'));
        $this->assertEquals(-5.00, (float) $closeRes->json('data.difference'));
    }

    public function test_categories_and_multiple_cash_registers_can_be_edited_and_deleted(): void
    {
        $login = $this->postJson('/api/v1/auth/login', [
            'email' => 'admin@pos.mx',
            'password' => 'Admin2026*',
        ])->assertOk();
        $token = $login->json('data.token');
        $unitId = Unit::where('code', 'PZA')->value('id');

        // 1. Crear, editar y eliminar categoría con producto asociado
        $catRes = $this->withToken($token)->postJson('/api/v1/categories', [
            'name' => 'Bebidas',
            'color' => '#dc2626',
        ])->assertCreated();
        $catId = $catRes->json('data.id');

        $this->withToken($token)->putJson("/api/v1/categories/{$catId}", [
            'name' => 'Bebidas Frías',
            'color' => '#2563eb',
        ])->assertOk()->assertJsonPath('data.name', 'Bebidas Frías');

        $prodRes = $this->withToken($token)->postJson('/api/v1/products', [
            'category_id' => $catId,
            'unit_id' => $unitId,
            'sku' => 'BEB-10',
            'name' => 'Agua Mineral',
            'cost_price' => 10,
            'sale_price' => 18,
            'tax_rate' => 16,
        ])->assertCreated();

        $this->withToken($token)->deleteJson("/api/v1/categories/{$catId}")->assertOk();
        $this->assertDatabaseMissing('categories', ['id' => $catId]);
        $this->assertDatabaseHas('products', ['id' => $prodRes->json('data.id'), 'category_id' => null]);

        // 2. Abrir Caja 1, crear Caja 2, abrir Caja 2 en paralelo, cerrar y eliminar Caja 2
        $reg1 = CashRegister::firstOrFail();
        $this->withToken($token)->postJson('/api/v1/cash-sessions/open', [
            'cash_register_id' => $reg1->id,
            'opening_amount' => 500,
        ])->assertCreated();

        $reg2Res = $this->withToken($token)->postJson('/api/v1/cash-registers', [
            'name' => 'Caja 2 - Express',
        ])->assertCreated();
        $reg2Id = $reg2Res->json('data.id');

        $this->withToken($token)->putJson("/api/v1/cash-registers/{$reg2Id}", [
            'name' => 'Caja 2 - Mostrador Norte',
        ])->assertOk()->assertJsonPath('data.name', 'Caja 2 - Mostrador Norte');

        $openReg2 = $this->withToken($token)->postJson('/api/v1/cash-sessions/open', [
            'cash_register_id' => $reg2Id,
            'opening_amount' => 300,
        ])->assertCreated();
        $session2Id = $openReg2->json('data.id');

        // No debe permitir eliminar mientras está abierta
        $this->withToken($token)->deleteJson("/api/v1/cash-registers/{$reg2Id}")->assertStatus(422);

        // Cerrar turno de Caja 2 y ahora sí eliminarla
        $this->withToken($token)->postJson("/api/v1/cash-sessions/{$session2Id}/close", [
            'counted_cash' => 300,
        ])->assertOk();

        $this->withToken($token)->deleteJson("/api/v1/cash-registers/{$reg2Id}")->assertOk();
        $this->assertDatabaseHas('cash_registers', ['id' => $reg2Id, 'is_active' => false]);
    }
}
