<?php

namespace App\Domains\Licensing;

use App\Exceptions\DomainException;
use App\Models\SystemSeal;
use Carbon\Carbon;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Schema;

class LicenseService
{
    private const TOKEN_SEAL_KEY = 'signed_license_token_v1';

    private const SYNC_META_KEY = 'last_online_sync_ts_v1';

    public function __construct(
        private readonly MachineFingerprintService $fingerprintService,
        private readonly LicenseTokenVerifier $verifier,
        private readonly ClockGuardService $clockGuard,
    ) {}

    public function activate(string $licenseKey): array
    {
        $cleanKey = strtoupper(trim($licenseKey));
        $fp = $this->fingerprintService->fingerprint();
        $label = $this->fingerprintService->machineLabel();
        $serverUrl = (string) config('licensing.server_url');

        try {
            $response = Http::timeout(6)
                ->acceptJson()
                ->post("{$serverUrl}/api/v1/licenses/activate", [
                    'license_key' => $cleanKey,
                    'machine_fingerprint' => $fp,
                    'machine_label' => $label,
                    'app_version' => '1.0.0',
                ]);
        } catch (\Throwable) {
            throw new DomainException(
                'No fue posible conectar con el servidor de licencias. Verifica tu conexión a internet para realizar la activación inicial.',
                503
            );
        }

        $body = $response->json() ?: [];
        if (! $response->successful() || empty($body['token'])) {
            throw new DomainException(
                $body['message'] ?? 'No se pudo activar la licencia.',
                $response->status() >= 400 ? $response->status() : 422
            );
        }

        $token = (string) $body['token'];
        $payload = $this->verifier->verifyAndDecode($token);

        if (! hash_equals((string) $payload['machine_fingerprint'], $fp)) {
            throw new DomainException('El certificado recibido no corresponde a la huella de esta computadora.', 403);
        }

        $this->storeToken($token);
        $this->clockGuard->evaluateAndAdvance((int) ($payload['server_time'] ?? time()), true);

        return $this->getStatus(false);
    }

    public function syncWithServer(bool $throwOnNetworkError = false): array
    {
        $storedToken = $this->readStoredToken();
        if ($storedToken === null) {
            if ($throwOnNetworkError) {
                throw new DomainException('Este equipo aún no tiene ninguna licencia activada.', 422);
            }

            return $this->getStatus(false);
        }

        try {
            $currentPayload = $this->verifier->verifyAndDecode($storedToken);
        } catch (DomainException $e) {
            if ($throwOnNetworkError) {
                throw $e;
            }

            return $this->getStatus(false);
        }

        $fp = $this->fingerprintService->fingerprint();
        $label = $this->fingerprintService->machineLabel();
        $serverUrl = (string) config('licensing.server_url');

        try {
            $response = Http::timeout($throwOnNetworkError ? 6 : 2)
                ->acceptJson()
                ->post("{$serverUrl}/api/v1/licenses/heartbeat", [
                    'license_key' => $currentPayload['license_key'],
                    'machine_fingerprint' => $fp,
                    'machine_label' => $label,
                    'app_version' => '1.0.0',
                ]);

            $body = $response->json() ?: [];

            if ($response->successful() && ! empty($body['token'])) {
                $newToken = (string) $body['token'];
                $newPayload = $this->verifier->verifyAndDecode($newToken);

                if (hash_equals((string) $newPayload['machine_fingerprint'], $fp)) {
                    $this->storeToken($newToken);
                    $this->clockGuard->evaluateAndAdvance((int) ($newPayload['server_time'] ?? time()), true);
                }
            } elseif (in_array($body['code'] ?? '', ['UNBOUND', 'MACHINE_MISMATCH', 'NOT_FOUND'], true)) {
                // El administrador liberó este equipo o eliminó la licencia -> pedir nueva activación
                $this->clearStoredToken();
                if ($throwOnNetworkError) {
                    throw new DomainException($body['message'] ?? 'Equipo desvinculado.', 409);
                }
            } elseif ($throwOnNetworkError && ! $response->successful()) {
                throw new DomainException($body['message'] ?? 'Error al sincronizar licencia.', 422);
            }
        } catch (DomainException $e) {
            throw $e;
        } catch (\Throwable) {
            if ($throwOnNetworkError) {
                throw new DomainException(
                    'Sin conexión con el servidor de licencias. Tu sistema seguirá operando con el pase local vigente.',
                    503
                );
            }
        }

        return $this->getStatus(false);
    }

    public function getStatus(bool $allowAutoSync = true): array
    {
        $shortCode = $this->fingerprintService->shortCode();
        $machineLabel = $this->fingerprintService->machineLabel();
        $currentFp = $this->fingerprintService->fingerprint();

        if (! config('licensing.enforced', true)) {
            return [
                'enforced' => false,
                'state' => 'active',
                'can_transact' => true,
                'can_read' => true,
                'message' => 'Licencia activa.',
                'warning_banner' => null,
                'machine_short_code' => $shortCode,
                'machine_label' => $machineLabel,
            ];
        }

        $rawToken = $this->readStoredToken();
        if ($rawToken === null) {
            return $this->buildResponse(
                state: 'unlicensed',
                canTransact: false,
                canRead: false,
                message: 'Este equipo requiere activación con una clave de licencia Kobra POS.',
                warningBanner: null,
                payload: null
            );
        }

        try {
            $payload = $this->verifier->verifyAndDecode($rawToken);
        } catch (DomainException) {
            return $this->buildResponse(
                state: 'unlicensed',
                canTransact: false,
                canRead: false,
                message: 'El archivo de licencia local fue alterado o es inválido. Ingresa nuevamente tu clave.',
                warningBanner: null,
                payload: null
            );
        }

        // 1. Validar Anticopia: ¿La huella de hardware del token coincide con ESTA computadora?
        if (! hash_equals((string) $payload['machine_fingerprint'], $currentFp)) {
            return $this->buildResponse(
                state: 'machine_mismatch',
                canTransact: false,
                canRead: false,
                message: 'Se detectó que esta instalación fue copiada desde otro equipo. Cada computadora requiere su propia licencia activada.',
                warningBanner: null,
                payload: $payload
            );
        }

        // 2. Sincronización silenciosa oportunista cada 12 h ( o si ya venció para verificar si ya pagó )
        if ($allowAutoSync && $this->shouldAttemptAutoSync($payload)) {
            return $this->syncWithServer(false);
        }

        // 3. Evaluar manipulación del reloj de Windows
        $clock = $this->clockGuard->evaluateAndAdvance();
        $effectiveNow = $clock['effective_now'];

        // 4. ¿Suspendida manualmente desde el panel del dueño?
        if (($payload['status'] ?? 'active') === 'suspended') {
            return $this->buildResponse(
                state: 'suspended',
                canTransact: false,
                canRead: false,
                message: 'Esta licencia fue suspendida por el proveedor. Comunícate con soporte para aclaraciones.',
                warningBanner: null,
                payload: $payload
            );
        }

        // 5. ¿Atrasaron el reloj de Windows? -> Modo Solo Consulta (no daña datos, impide burlar fecha)
        if ($clock['tampered']) {
            return $this->buildResponse(
                state: 'clock_tampered',
                canTransact: false,
                canRead: true,
                message: 'Se detectó que el reloj de Windows fue atrasado. Ajusta la fecha y hora real o sincroniza tu licencia por internet para volver a cobrar.',
                warningBanner: 'MODO SOLO CONSULTA: El reloj de Windows fue atrasado respecto a la última fecha registrada. Corrige la hora o haz clic en "Sincronizar Licencia".',
                payload: $payload,
                effectiveNow: $effectiveNow
            );
        }

        $paidUntil = (int) $payload['paid_until'];
        $graceUntil = (int) $payload['grace_until'];
        $leaseUntil = (int) $payload['lease_until'];

        // 6. ¿Pasó más de 5 días sin internet (lease_until vencido)?
        if ($effectiveNow > $leaseUntil) {
            return $this->buildResponse(
                state: 'lease_expired_readonly',
                canTransact: false,
                canRead: true,
                message: 'Se agotó el pase offline de 5 días sin conexión. Conecta el equipo un momento a internet y presiona "Sincronizar Licencia".',
                warningBanner: 'MODO SOLO CONSULTA: Han pasado más de 5 días sin conexión con el servidor de licencias. Conéctate a internet y sincroniza para continuar cobrando.',
                payload: $payload,
                effectiveNow: $effectiveNow
            );
        }

        // 7. ¿Venció la mensualidad Y también los 3 días de gracia? -> Falta de pago (Solo Consulta, 0 pérdida de datos)
        if ($effectiveNow > $graceUntil) {
            return $this->buildResponse(
                state: 'expired_readonly',
                canTransact: false,
                canRead: true,
                message: 'Tu suscripción mensual se encuentra vencida. Tus datos están intactos en Modo Solo Consulta; renueva tu mensualidad para reactivar cobros y movimientos.',
                warningBanner: 'SUSCRIPCIÓN VENCIDA (MODO SOLO CONSULTA): Puedes consultar tu inventario, clientes y reportes, pero las ventas y movimientos están pausados hasta renovar.',
                payload: $payload,
                effectiveNow: $effectiveNow
            );
        }

        // 8. ¿Venció la fecha de pago pero está dentro de los 3 días de gracia?
        if ($effectiveNow > $paidUntil) {
            $graceHoursLeft = max(1, (int) ceil(($graceUntil - $effectiveNow) / 3600));
            $graceDaysLeft = max(1, (int) ceil($graceHoursLeft / 24));

            return $this->buildResponse(
                state: 'grace',
                canTransact: true,
                canRead: true,
                message: "Suscripción vencida en periodo de gracia ({$graceDaysLeft} día(s) restantes).",
                warningBanner: "Aviso importante: Tu mensualidad venció el {$payload['paid_until_date']}. Cuentas con {$graceDaysLeft} día(s) de gracia antes de pasar a Modo Solo Consulta.",
                payload: $payload,
                effectiveNow: $effectiveNow
            );
        }

        // 9. Suscripción Activa y al corriente
        $daysToExpiry = max(0, (int) ceil(($paidUntil - $effectiveNow) / 86400));
        $warning = $daysToExpiry <= 5
            ? "Tu suscripción mensual vence en {$daysToExpiry} día(s) ({$payload['paid_until_date']}). Recuerda programar tu renovación."
            : null;

        return $this->buildResponse(
            state: 'active',
            canTransact: true,
            canRead: true,
            message: 'Licencia activa y al corriente.',
            warningBanner: $warning,
            payload: $payload,
            effectiveNow: $effectiveNow
        );
    }

    public function clearForTests(): void
    {
        $this->clearStoredToken();
        $this->clockGuard->resetForTests();
    }

    private function shouldAttemptAutoSync(array $payload): bool
    {
        if (app()->runningUnitTests()) {
            return false;
        }

        $now = $this->clockGuard->currentSystemTime();
        $lastSync = $this->readLastSyncTimestamp() ?: (int) ($payload['issued_at'] ?? 0);
        $interval = (int) config('licensing.auto_sync_interval_seconds', 43200);

        if (($now - $lastSync) >= $interval) {
            // Registrar intento para no reintentar en cada request si no hay internet (espera 15 min antes de reintentar)
            $this->writeLastSyncTimestamp($now - $interval + 900);

            return true;
        }

        return false;
    }

    private function buildResponse(
        string $state,
        bool $canTransact,
        bool $canRead,
        string $message,
        ?string $warningBanner,
        ?array $payload,
        ?int $effectiveNow = null
    ): array {
        $now = $effectiveNow ?? $this->clockGuard->currentSystemTime();
        $paidUntil = $payload ? (int) $payload['paid_until'] : null;
        $leaseUntil = $payload ? (int) $payload['lease_until'] : null;

        $maskedKey = null;
        if (! empty($payload['license_key'])) {
            $k = (string) $payload['license_key'];
            $maskedKey = strlen($k) > 10 ? substr($k, 0, 10).'••••'.substr($k, -4) : $k;
        }

        return [
            'enforced' => true,
            'state' => $state,
            'can_transact' => $canTransact,
            'can_read' => $canRead,
            'message' => $message,
            'warning_banner' => $warningBanner,
            'customer_name' => $payload['customer_name'] ?? null,
            'plan_name' => $payload['plan_name'] ?? null,
            'license_key_masked' => $maskedKey,
            'paid_until_date' => $payload['paid_until_date'] ?? null,
            'days_to_expiry' => $paidUntil ? (int) ceil(($paidUntil - $now) / 86400) : null,
            'offline_days_remaining' => $leaseUntil ? max(0, (int) ceil(($leaseUntil - $now) / 86400)) : null,
            'lease_until_formatted' => $leaseUntil ? Carbon::createFromTimestamp($leaseUntil)->format('Y-m-d H:i') : null,
            'last_synced_at' => ! empty($payload['issued_at'])
                ? Carbon::createFromTimestamp((int) $payload['issued_at'])->format('Y-m-d H:i')
                : null,
            'machine_short_code' => $this->fingerprintService->shortCode(),
            'machine_label' => $this->fingerprintService->machineLabel(),
            'support_contact' => $payload['support_contact'] ?? 'Soporte Comercial Kobra POS',
        ];
    }

    private function storeToken(string $token): void
    {
        $path = $this->tokenFilePath();
        $dir = dirname($path);
        if (! is_dir($dir)) {
            @mkdir($dir, 0755, true);
        }
        file_put_contents($path, trim($token));

        if ($this->hasSealsTable()) {
            SystemSeal::updateOrCreate(
                ['seal_key' => self::TOKEN_SEAL_KEY],
                ['seal_value' => trim($token), 'updated_at' => now()]
            );
        }

        $this->writeLastSyncTimestamp($this->clockGuard->currentSystemTime());
    }

    private function readStoredToken(): ?string
    {
        $path = $this->tokenFilePath();
        if (is_file($path)) {
            $val = trim((string) @file_get_contents($path));
            if ($val !== '') {
                return $val;
            }
        }

        if ($this->hasSealsTable()) {
            $seal = SystemSeal::find(self::TOKEN_SEAL_KEY);
            if ($seal && trim($seal->seal_value) !== '') {
                return trim($seal->seal_value);
            }
        }

        return null;
    }

    private function clearStoredToken(): void
    {
        $path = $this->tokenFilePath();
        if (is_file($path)) {
            @unlink($path);
        }
        $syncPath = $this->syncMetaFilePath();
        if (is_file($syncPath)) {
            @unlink($syncPath);
        }
        if ($this->hasSealsTable()) {
            SystemSeal::whereIn('seal_key', [self::TOKEN_SEAL_KEY, self::SYNC_META_KEY])->delete();
        }
    }

    private function readLastSyncTimestamp(): int
    {
        $p = $this->syncMetaFilePath();
        if (is_file($p)) {
            return (int) trim((string) @file_get_contents($p));
        }

        return 0;
    }

    private function writeLastSyncTimestamp(int $ts): void
    {
        $p = $this->syncMetaFilePath();
        $dir = dirname($p);
        if (! is_dir($dir)) {
            @mkdir($dir, 0755, true);
        }
        @file_put_contents($p, (string) $ts);
    }

    private function tokenFilePath(): string
    {
        return rtrim((string) config('licensing.storage_dir'), '/\\').DIRECTORY_SEPARATOR.'license.dat';
    }

    private function syncMetaFilePath(): string
    {
        return rtrim((string) config('licensing.storage_dir'), '/\\').DIRECTORY_SEPARATOR.'.last_sync';
    }

    private function hasSealsTable(): bool
    {
        try {
            return Schema::hasTable('system_seals');
        } catch (\Throwable) {
            return false;
        }
    }
}
