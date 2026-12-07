<?php

namespace Tests\Feature;

use App\Domains\Licensing\ClockGuardService;
use App\Domains\Licensing\LicenseService;
use App\Domains\Licensing\MachineFingerprintService;
use App\Models\Product;
use App\Models\Unit;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class LicensingProtectionTest extends TestCase
{
    use RefreshDatabase;

    private string $testSecretKey = '';

    private string $testPublicKey = '';

    private string $testStorageDir = '';

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(DatabaseSeeder::class);

        $kp = sodium_crypto_sign_keypair();
        $this->testPublicKey = base64_encode(sodium_crypto_sign_publickey($kp));
        $this->testSecretKey = sodium_crypto_sign_secretkey($kp);
        $this->testStorageDir = storage_path('framework/testing/licensing_'.uniqid());

        Config::set('licensing.enforced', true);
        Config::set('licensing.public_key', $this->testPublicKey);
        Config::set('licensing.storage_dir', $this->testStorageDir);
        Config::set('licensing.server_url', 'https://licencias.kobrapos.test');
        Config::set('licensing.use_windows_registry', false);

        MachineFingerprintService::setTestOverride(hash('sha256', 'PC-TIENDA-ORIGINAL-01'), 'CAJA-MATRIZ-01');
        ClockGuardService::setTestNow(1_765_000_000);
    }

    protected function tearDown(): void
    {
        app(LicenseService::class)->clearForTests();
        if (is_dir($this->testStorageDir)) {
            @rmdir($this->testStorageDir);
        }
        MachineFingerprintService::setTestOverride(null, null);
        ClockGuardService::setTestNow(null);
        parent::tearDown();
    }

    private function forgeServerSignedToken(array $overrides = []): string
    {
        $now = 1_765_000_000;
        $payload = array_merge([
            'v' => 1,
            'product' => 'Kobra POS',
            'license_key' => 'KOBRA-TEST-2026-9999',
            'customer_name' => 'Abarrotes La Esquina',
            'plan_name' => 'Mensual Comercial',
            'status' => 'active',
            'machine_fingerprint' => hash('sha256', 'PC-TIENDA-ORIGINAL-01'),
            'machine_label' => 'CAJA-MATRIZ-01',
            'issued_at' => $now,
            'server_time' => $now,
            'paid_until' => $now + (30 * 86400),
            'paid_until_date' => '2027-01-06',
            'grace_days' => 3,
            'grace_until' => $now + (33 * 86400),
            'offline_lease_days' => 5,
            'lease_until' => $now + (5 * 86400),
            'support_contact' => 'WhatsApp Soporte: 55-0000-0000',
        ], $overrides);

        $json = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $b64Url = fn (string $raw) => rtrim(strtr(base64_encode($raw), '+/', '-_'), '=');
        $payloadB64 = $b64Url($json);
        $sig = sodium_crypto_sign_detached($payloadB64, $this->testSecretKey);

        return $payloadB64.'.'.$b64Url($sig);
    }

    private function adminToken(): string
    {
        $res = $this->postJson('/api/v1/auth/login', [
            'email' => 'admin@pos.mx',
            'password' => 'Admin2026*',
        ])->assertOk();

        return (string) $res->json('data.token');
    }

    public function test_unlicensed_pc_is_blocked_until_activated_and_works_offline_within_5_day_lease(): void
    {
        $authToken = $this->adminToken();

        // 1. Sin licencia activada -> bloqueado con 402 LICENSE_REQUIRED
        $this->withToken($authToken)
            ->getJson('/api/v1/products')
            ->assertStatus(402)
            ->assertJsonPath('code', 'LICENSE_REQUIRED');

        // 2. Activar contra el servidor de licencias
        $signedToken = $this->forgeServerSignedToken();
        Http::fake([
            'https://licencias.kobrapos.test/api/v1/licenses/activate' => Http::response([
                'ok' => true,
                'token' => $signedToken,
            ], 200),
        ]);

        $this->postJson('/api/v1/license/activate', [
            'license_key' => 'KOBRA-TEST-2026-9999',
        ])->assertOk()->assertJsonPath('data.state', 'active');

        // 3. Se corta el internet en la tienda por 3 días -> sigue operando y creando productos sin problema
        ClockGuardService::setTestNow(1_765_000_000 + (3 * 86400));
        $unitId = Unit::where('code', 'PZA')->value('id');

        $this->withToken($authToken)->postJson('/api/v1/products', [
            'unit_id' => $unitId,
            'sku' => 'OFF-001',
            'name' => 'Producto Creado Sin Internet',
            'cost_price' => 10,
            'sale_price' => 18,
            'tax_rate' => 16,
        ])->assertCreated();

        $this->assertEquals(1, Product::count());
    }

    public function test_cloning_files_and_database_to_another_pc_is_blocked_immediately(): void
    {
        $authToken = $this->adminToken();
        $signedToken = $this->forgeServerSignedToken();

        Http::fake([
            'https://licencias.kobrapos.test/api/v1/licenses/activate' => Http::response([
                'ok' => true,
                'token' => $signedToken,
            ], 200),
        ]);

        $this->postJson('/api/v1/license/activate', [
            'license_key' => 'KOBRA-TEST-2026-9999',
        ])->assertOk();

        // Simular que el cliente copió la carpeta y MySQL a OTRA computadora con distinto MachineGuid
        MachineFingerprintService::setTestOverride(hash('sha256', 'PC-CLONADA-PIRATA-02'), 'LAPTOP-PIRATA');

        $this->withToken($authToken)
            ->getJson('/api/v1/products')
            ->assertStatus(402)
            ->assertJsonPath('code', 'LICENSE_REQUIRED')
            ->assertJsonPath('license.state', 'machine_mismatch');
    }

    public function test_tampering_license_file_or_rolling_back_windows_clock_blocks_writes(): void
    {
        $authToken = $this->adminToken();
        $baseNow = 1_765_000_000;
        $signedToken = $this->forgeServerSignedToken();

        Http::fake([
            'https://licencias.kobrapos.test/api/v1/licenses/activate' => Http::response([
                'ok' => true,
                'token' => $signedToken,
            ], 200),
        ]);

        $this->postJson('/api/v1/license/activate', [
            'license_key' => 'KOBRA-TEST-2026-9999',
        ])->assertOk();

        // 1. El tiempo avanza 2 días y luego el usuario ATRASA el reloj de Windows 10 días para intentar engañar al sistema
        ClockGuardService::setTestNow($baseNow + (2 * 86400));
        $this->withToken($authToken)->getJson('/api/v1/products')->assertOk();

        ClockGuardService::setTestNow($baseNow - (8 * 86400)); // Reloj atrasado!

        // Lectura permitida (no pierde acceso visual a sus datos), pero ESCRITURA bloqueada con 402 LICENSE_READONLY
        $this->withToken($authToken)->getJson('/api/v1/products')->assertOk();
        $this->withToken($authToken)->postJson('/api/v1/categories', ['name' => 'Intento Con Reloj Atrasado'])
            ->assertStatus(402)
            ->assertJsonPath('code', 'LICENSE_READONLY')
            ->assertJsonPath('license.state', 'clock_tampered');

        // 2. Si además intenta editar manualmente el archivo license.dat para falsificar la fecha, la firma Ed25519 lo rechaza
        $licenseFile = $this->testStorageDir.DIRECTORY_SEPARATOR.'license.dat';
        file_put_contents($licenseFile, 'eyJ0YW1wZXJlZCI6dHJ1ZX0.invalid_signature_bytes');

        $this->withToken($authToken)->getJson('/api/v1/products')
            ->assertStatus(402)
            ->assertJsonPath('code', 'LICENSE_REQUIRED');
    }

    public function test_non_payment_enters_readonly_preserving_all_data_and_unlocks_upon_renewal(): void
    {
        $authToken = $this->adminToken();
        $baseNow = 1_765_000_000;

        // Licencia cuya fecha pagada venció hace 5 días (ya pasaron los 3 días de gracia), pero sincronizó hoy
        $expiredToken = $this->forgeServerSignedToken([
            'paid_until' => $baseNow - (5 * 86400),
            'paid_until_date' => '2026-11-25',
            'grace_until' => $baseNow - (2 * 86400),
            'lease_until' => $baseNow + (5 * 86400),
        ]);

        // Y preparar respuesta cuando el cliente pague su mensualidad y presione "Sincronizar"
        $renewedToken = $this->forgeServerSignedToken([
            'paid_until' => $baseNow + (30 * 86400),
            'paid_until_date' => '2027-01-06',
            'grace_until' => $baseNow + (33 * 86400),
            'lease_until' => $baseNow + (5 * 86400),
        ]);

        Http::fake([
            'https://licencias.kobrapos.test/api/v1/licenses/activate' => Http::response([
                'ok' => true,
                'token' => $expiredToken,
            ], 200),
            'https://licencias.kobrapos.test/api/v1/licenses/heartbeat' => Http::response([
                'ok' => true,
                'token' => $renewedToken,
            ], 200),
        ]);

        // Primero crear 1 categoría antes de activar vencida? No, activemos vencida:
        $this->postJson('/api/v1/license/activate', [
            'license_key' => 'KOBRA-TEST-2026-9999',
        ])->assertOk()->assertJsonPath('data.state', 'expired_readonly');

        // En Modo Solo Consulta: PUEDE leer su catálogo y clientes (ningún dato dañado ni borrado)
        $this->withToken($authToken)->getJson('/api/v1/customers')
            ->assertOk()
            ->assertJsonPath('data.0.name', 'Público en General');

        // Pero NO PUEDE crear ventas, productos ni categorías
        $this->withToken($authToken)->postJson('/api/v1/categories', ['name' => 'Bloqueada por Falta de Pago'])
            ->assertStatus(402)
            ->assertJsonPath('code', 'LICENSE_READONLY');

        // El cliente paga su mes -> presiona "Sincronizar Licencia" -> desbloqueo inmediato
        $this->withToken($authToken)->postJson('/api/v1/license/sync')
            ->assertOk()
            ->assertJsonPath('data.state', 'active')
            ->assertJsonPath('data.can_transact', true);

        // Ahora sí puede volver a operar normalmente
        $this->withToken($authToken)->postJson('/api/v1/categories', ['name' => 'Desbloqueada Tras Renovar'])
            ->assertCreated();
    }
}
