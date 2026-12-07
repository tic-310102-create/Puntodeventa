<?php

namespace App\Domains\Licensing;

use App\Models\SystemSeal;
use Illuminate\Support\Facades\Schema;

class ClockGuardService
{
    private const SEAL_KEY = 'clock_high_water_v1';

    private static ?int $overrideNow = null;

    public function __construct(
        private readonly MachineFingerprintService $fingerprintService
    ) {}

    public static function setTestNow(?int $timestamp): void
    {
        self::$overrideNow = $timestamp;
    }

    public function currentSystemTime(): int
    {
        return self::$overrideNow ?? time();
    }

    /**
     * Evalúa el reloj actual contra la marca máxima histórica sellada con HMAC
     * en archivo local, base de datos MySQL y registro de Windows.
     *
     * @return array{tampered: bool, system_now: int, max_observed: int, effective_now: int}
     */
    public function evaluateAndAdvance(?int $authoritativeServerTime = null, bool $forcePersist = false): array
    {
        $systemNow = $this->currentSystemTime();
        $tolerance = (int) config('licensing.clock_tolerance_seconds', 600);

        [$maxObserved, $corrupted] = $this->readMaxSealedTimestamp();

        if ($authoritativeServerTime !== null) {
            // Cuando el servidor de licencias nos envía una hora firmada criptográficamente:
            $newHighWater = max($maxObserved, $authoritativeServerTime);
            $clockStillBehindServer = ($systemNow + $tolerance) < $authoritativeServerTime;

            if (! $clockStillBehindServer) {
                $newHighWater = max($newHighWater, $systemNow);
            }

            $this->persistSignedTimestamp($newHighWater);

            return [
                'tampered' => $clockStillBehindServer,
                'system_now' => $systemNow,
                'max_observed' => $newHighWater,
                'effective_now' => max($systemNow, $newHighWater),
            ];
        }

        if ($corrupted || ($maxObserved > 0 && ($systemNow + $tolerance) < $maxObserved)) {
            return [
                'tampered' => true,
                'system_now' => $systemNow,
                'max_observed' => $maxObserved,
                'effective_now' => max($systemNow, $maxObserved),
            ];
        }

        $effectiveNow = max($systemNow, $maxObserved);

        // Avanzar el sello si han pasado >= 5 minutos o si es la primera marca
        if ($forcePersist || $maxObserved === 0 || ($systemNow - $maxObserved) >= 300) {
            $this->persistSignedTimestamp($effectiveNow);
        }

        return [
            'tampered' => false,
            'system_now' => $systemNow,
            'max_observed' => $effectiveNow,
            'effective_now' => $effectiveNow,
        ];
    }

    public function resetForTests(): void
    {
        $file = $this->sealFilePath();
        if (is_file($file)) {
            @unlink($file);
        }
        if ($this->hasSealsTable()) {
            SystemSeal::where('seal_key', self::SEAL_KEY)->delete();
        }
    }

    /**
     * @return array{0: int, 1: bool} [maxTimestamp, wasTamperedOrCorrupted]
     */
    private function readMaxSealedTimestamp(): array
    {
        $candidates = [];
        $corrupted = false;

        // 1. Archivo local oculto
        $filePath = $this->sealFilePath();
        if (is_file($filePath)) {
            $raw = trim((string) @file_get_contents($filePath));
            if ($raw !== '') {
                $parsed = $this->verifySignedValue($raw);
                if ($parsed === null) {
                    $corrupted = true;
                } else {
                    $candidates[] = $parsed;
                }
            }
        }

        // 2. Tabla MySQL system_seals
        if ($this->hasSealsTable()) {
            $dbSeal = SystemSeal::find(self::SEAL_KEY);
            if ($dbSeal && $dbSeal->seal_value !== '') {
                $parsed = $this->verifySignedValue($dbSeal->seal_value);
                if ($parsed === null) {
                    $corrupted = true;
                } else {
                    $candidates[] = $parsed;
                }
            }
        }

        // 3. Registro del usuario en Windows (HKCU\Software\KobraPOS)
        if ($this->useWindowsRegistry()) {
            $regRaw = $this->readWindowsRegistrySeal();
            if ($regRaw !== '') {
                $parsed = $this->verifySignedValue($regRaw);
                if ($parsed !== null) {
                    $candidates[] = $parsed;
                }
            }
        }

        $max = empty($candidates) ? 0 : max($candidates);

        return [$max, $corrupted];
    }

    private function persistSignedTimestamp(int $timestamp): void
    {
        $signed = $this->signTimestamp($timestamp);

        $dir = dirname($this->sealFilePath());
        if (! is_dir($dir)) {
            @mkdir($dir, 0755, true);
        }
        @file_put_contents($this->sealFilePath(), $signed);

        if ($this->hasSealsTable()) {
            SystemSeal::updateOrCreate(
                ['seal_key' => self::SEAL_KEY],
                ['seal_value' => $signed, 'updated_at' => now()]
            );
        }

        if ($this->useWindowsRegistry()) {
            $escaped = escapeshellarg($signed);
            @shell_exec("reg add \"HKCU\\Software\\KobraPOS\" /v ClockSeal /t REG_SZ /d {$escaped} /f 2>NUL");
        }
    }

    private function readWindowsRegistrySeal(): string
    {
        $out = @shell_exec('reg query "HKCU\Software\KobraPOS" /v ClockSeal 2>NUL');
        if (is_string($out) && preg_match('/ClockSeal\s+REG_SZ\s+([^\r\n]+)/i', $out, $m)) {
            return trim($m[1]);
        }

        return '';
    }

    private function signTimestamp(int $timestamp): string
    {
        $mac = hash_hmac('sha256', 'CLOCK_V1|'.$timestamp, $this->hmacSecret());

        return $timestamp.'.'.$mac;
    }

    private function verifySignedValue(string $value): ?int
    {
        if (! str_contains($value, '.')) {
            return null;
        }
        [$tsStr, $mac] = explode('.', $value, 2);
        if (! ctype_digit($tsStr)) {
            return null;
        }
        $ts = (int) $tsStr;
        $expected = hash_hmac('sha256', 'CLOCK_V1|'.$ts, $this->hmacSecret());
        if (! hash_equals($expected, trim($mac))) {
            return null;
        }

        return $ts;
    }

    private function hmacSecret(): string
    {
        return hash('sha256', 'KOBRA_CLOCK_SEAL|'.$this->fingerprintService->fingerprint().'|'.config('licensing.public_key'));
    }

    private function sealFilePath(): string
    {
        return rtrim((string) config('licensing.storage_dir'), '/\\').DIRECTORY_SEPARATOR.'.clock_seal';
    }

    private function useWindowsRegistry(): bool
    {
        return PHP_OS_FAMILY === 'Windows'
            && (bool) config('licensing.use_windows_registry', true)
            && ! app()->runningUnitTests();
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
