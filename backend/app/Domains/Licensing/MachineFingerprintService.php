<?php

namespace App\Domains\Licensing;

class MachineFingerprintService
{
    private static ?string $cachedFingerprint = null;

    private static ?string $cachedLabel = null;

    private static ?string $overrideFingerprint = null;

    private static ?string $overrideLabel = null;

    public static function setTestOverride(?string $fingerprint, ?string $label = null): void
    {
        self::$overrideFingerprint = $fingerprint;
        self::$overrideLabel = $label;
    }

    public function fingerprint(): string
    {
        if (self::$overrideFingerprint !== null) {
            return self::$overrideFingerprint;
        }

        if (self::$cachedFingerprint !== null) {
            return self::$cachedFingerprint;
        }

        $machineGuid = $this->readWindowsMachineGuid();
        $volumeSerial = $this->readSystemDriveSerial();
        $host = strtolower((string) gethostname());
        $os = PHP_OS_FAMILY;

        $rawIdentity = implode('|', [
            'KOBRA_HW_V1',
            $os,
            $machineGuid !== '' ? $machineGuid : $host,
            $volumeSerial,
        ]);

        self::$cachedFingerprint = hash('sha256', $rawIdentity);

        return self::$cachedFingerprint;
    }

    public function shortCode(): string
    {
        $fp = strtoupper($this->fingerprint());

        return sprintf(
            'KBR-%s-%s-%s',
            substr($fp, 0, 4),
            substr($fp, 4, 4),
            substr($fp, 8, 4)
        );
    }

    public function machineLabel(): string
    {
        if (self::$overrideLabel !== null) {
            return self::$overrideLabel;
        }

        if (self::$cachedLabel !== null) {
            return self::$cachedLabel;
        }

        $host = strtoupper((string) gethostname()) ?: 'ESTACION-POS';
        self::$cachedLabel = "{$host} (".PHP_OS_FAMILY.')';

        return self::$cachedLabel;
    }

    private function readWindowsMachineGuid(): string
    {
        if (PHP_OS_FAMILY !== 'Windows') {
            foreach (['/etc/machine-id', '/var/lib/dbus/machine-id'] as $linuxId) {
                if (is_readable($linuxId)) {
                    return trim((string) file_get_contents($linuxId));
                }
            }

            return '';
        }

        $output = @shell_exec('reg query "HKLM\SOFTWARE\Microsoft\Cryptography" /v MachineGuid 2>NUL');
        if (is_string($output) && preg_match('/MachineGuid\s+REG_SZ\s+([A-Za-z0-9\-]+)/i', $output, $matches)) {
            return strtolower(trim($matches[1]));
        }

        return '';
    }

    private function readSystemDriveSerial(): string
    {
        if (PHP_OS_FAMILY !== 'Windows') {
            return '';
        }

        $drive = getenv('SystemDrive') ?: 'C:';
        $output = @shell_exec("vol {$drive} 2>NUL");
        if (is_string($output) && preg_match('/([A-F0-9]{4}-[A-F0-9]{4})/i', $output, $matches)) {
            return strtoupper($matches[1]);
        }

        return '';
    }
}
