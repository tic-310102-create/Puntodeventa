<?php

declare(strict_types=1);

namespace KobraLicense;

use DateTimeImmutable;
use PDO;

class LicenseRepository
{
    public function __construct(
        private readonly PDO $pdo
    ) {}

    public static function generateLicenseKey(): string
    {
        $segments = [];
        for ($i = 0; $i < 3; $i++) {
            $segments[] = strtoupper(bin2hex(random_bytes(2)));
        }

        return 'KOBRA-'.implode('-', $segments);
    }

    public function listAll(): array
    {
        return $this->pdo->query('SELECT * FROM licenses ORDER BY id DESC')->fetchAll();
    }

    public function recentEvents(int $limit = 25): array
    {
        $stmt = $this->pdo->prepare('
            SELECT e.*, l.license_key, l.customer_name
            FROM license_events e
            JOIN licenses l ON l.id = e.license_id
            ORDER BY e.id DESC
            LIMIT ?
        ');
        $stmt->bindValue(1, $limit, PDO::PARAM_INT);
        $stmt->execute();

        return $stmt->fetchAll();
    }

    public function findByKey(string $key): ?array
    {
        $stmt = $this->pdo->prepare('SELECT * FROM licenses WHERE license_key = ? LIMIT 1');
        $stmt->execute([strtoupper(trim($key))]);
        $row = $stmt->fetch();

        return $row ?: null;
    }

    public function findById(int $id): ?array
    {
        $stmt = $this->pdo->prepare('SELECT * FROM licenses WHERE id = ? LIMIT 1');
        $stmt->execute([$id]);
        $row = $stmt->fetch();

        return $row ?: null;
    }

    public function createLicense(array $data): array
    {
        $key = ! empty($data['license_key']) ? strtoupper(trim($data['license_key'])) : self::generateLicenseKey();
        $paidUntil = ! empty($data['paid_until']) ? $data['paid_until'] : (new DateTimeImmutable('+30 days'))->format('Y-m-d');

        $stmt = $this->pdo->prepare('
            INSERT INTO licenses (license_key, customer_name, contact_phone, contact_email, plan_name, monthly_fee, status, paid_until, grace_days, offline_lease_days, notes)
            VALUES (?, ?, ?, ?, ?, ?, "active", ?, ?, ?, ?)
        ');
        $stmt->execute([
            $key,
            trim($data['customer_name']),
            $data['contact_phone'] ?? null,
            $data['contact_email'] ?? null,
            $data['plan_name'] ?? 'Mensual Estándar',
            (float) ($data['monthly_fee'] ?? 499.00),
            $paidUntil,
            (int) ($data['grace_days'] ?? 3),
            (int) ($data['offline_lease_days'] ?? 5),
            $data['notes'] ?? null,
        ]);

        $id = (int) $this->pdo->lastInsertId();
        $this->logEvent($id, 'created', null, null, "Licencia emitida con vigencia hasta {$paidUntil}");

        return $this->findById($id);
    }

    public function addMonthsPayment(int $licenseId, int $months, float $amount, ?string $reference = null): array
    {
        $lic = $this->findById($licenseId);
        if (! $lic) {
            throw new \RuntimeException('Licencia no encontrada.');
        }

        $today = new DateTimeImmutable('today');
        $currentPaid = new DateTimeImmutable($lic['paid_until']);
        $base = $currentPaid > $today ? $currentPaid : $today;
        $nextPaid = $base->modify("+{$months} month")->format('Y-m-d');

        $this->pdo->beginTransaction();
        $this->pdo->prepare('UPDATE licenses SET paid_until = ?, status = "active" WHERE id = ?')
            ->execute([$nextPaid, $licenseId]);

        $this->pdo->prepare('
            INSERT INTO license_payments (license_id, amount, months_added, previous_paid_until, new_paid_until, reference)
            VALUES (?, ?, ?, ?, ?, ?)
        ')->execute([$licenseId, $amount, $months, $lic['paid_until'], $nextPaid, $reference]);

        $this->logEvent($licenseId, 'payment_recorded', $lic['bound_fingerprint'], null, "Pago +{$months} mes(es). Nueva vigencia: {$nextPaid}");
        $this->pdo->commit();

        return $this->findById($licenseId);
    }

    public function updatePaidUntil(int $licenseId, string $newDate): void
    {
        $this->pdo->prepare('UPDATE licenses SET paid_until = ? WHERE id = ?')->execute([$newDate, $licenseId]);
        $this->logEvent($licenseId, 'date_adjusted', null, null, "Fecha de corte ajustada manualmente a {$newDate}");
    }

    public function setStatus(int $licenseId, string $status): void
    {
        $this->pdo->prepare('UPDATE licenses SET status = ? WHERE id = ?')->execute([$status, $licenseId]);
        $this->logEvent($licenseId, $status === 'suspended' ? 'suspended' : 'reactivated', null, null, "Estado cambiado a {$status}");
    }

    public function releaseMachine(int $licenseId): void
    {
        $lic = $this->findById($licenseId);
        $oldFp = $lic['bound_fingerprint'] ?? '';
        $this->pdo->prepare('UPDATE licenses SET bound_fingerprint = NULL, bound_machine_label = NULL, bound_at = NULL WHERE id = ?')
            ->execute([$licenseId]);
        $this->logEvent($licenseId, 'machine_released', $oldFp, null, 'Equipo liberado por administrador para permitir nueva activación');
    }

    /**
     * Activa una licencia en una PC (o reconfirma si es exactamente la misma PC).
     *
     * @return array{ok: bool, http: int, message: string, token?: string, license?: array}
     */
    public function activate(string $key, string $fingerprint, string $machineLabel, string $ip, ?string $appVersion = null): array
    {
        $lic = $this->findByKey($key);
        if (! $lic) {
            return ['ok' => false, 'http' => 404, 'message' => 'La clave de licencia ingresada no existe.'];
        }

        if ($lic['status'] === 'suspended') {
            $this->logEvent((int) $lic['id'], 'activate_blocked_suspended', $fingerprint, $ip, 'Intento de activación en licencia suspendida');

            return ['ok' => false, 'http' => 403, 'message' => 'Esta licencia se encuentra suspendida por el proveedor.'];
        }

        if (! empty($lic['bound_fingerprint']) && ! hash_equals($lic['bound_fingerprint'], $fingerprint)) {
            $boundName = $lic['bound_machine_label'] ?: 'otro equipo';
            $this->logEvent((int) $lic['id'], 'piracy_duplicate_blocked', $fingerprint, $ip, "Rechazo de copia en equipo '{$machineLabel}' (ya vinculada a '{$boundName}')");

            return [
                'ok' => false,
                'http' => 409,
                'message' => "Esta licencia ya está activada en otra computadora ({$boundName}). Si cambiaste de PC, solicita la liberación de equipo a soporte.",
            ];
        }

        $stmt = $this->pdo->prepare('
            UPDATE licenses
            SET bound_fingerprint = ?,
                bound_machine_label = ?,
                bound_at = COALESCE(bound_at, NOW()),
                last_heartbeat_at = NOW(),
                last_ip = ?,
                app_version = ?
            WHERE id = ?
        ');
        $stmt->execute([$fingerprint, $machineLabel, $ip, $appVersion, $lic['id']]);

        $updated = $this->findById((int) $lic['id']);
        $token = CryptoSigner::issueSignedToken($updated, $fingerprint, $machineLabel);
        $this->logEvent((int) $lic['id'], 'activated', $fingerprint, $ip, "Activada en equipo '{$machineLabel}'");

        return [
            'ok' => true,
            'http' => 200,
            'message' => 'Licencia activada y vinculada a este equipo correctamente.',
            'token' => $token,
            'license' => $updated,
        ];
    }

    /**
     * Renueva el pase digital diario (heartbeat) validando identidad de la PC y estado comercial.
     *
     * @return array{ok: bool, http: int, message: string, token?: string, code?: string}
     */
    public function heartbeat(string $key, string $fingerprint, string $machineLabel, string $ip, ?string $appVersion = null): array
    {
        $lic = $this->findByKey($key);
        if (! $lic) {
            return ['ok' => false, 'http' => 404, 'code' => 'NOT_FOUND', 'message' => 'Licencia no encontrada.'];
        }

        if (empty($lic['bound_fingerprint'])) {
            return ['ok' => false, 'http' => 409, 'code' => 'UNBOUND', 'message' => 'Equipo desvinculado. Vuelve a activar tu clave de licencia.'];
        }

        if (! hash_equals($lic['bound_fingerprint'], $fingerprint)) {
            $this->logEvent((int) $lic['id'], 'heartbeat_mismatch', $fingerprint, $ip, "Huella no coincide desde '{$machineLabel}'");

            return [
                'ok' => false,
                'http' => 409,
                'code' => 'MACHINE_MISMATCH',
                'message' => 'Esta instalación fue copiada a un equipo distinto al autorizado.',
            ];
        }

        $this->pdo->prepare('UPDATE licenses SET last_heartbeat_at = NOW(), last_ip = ?, app_version = ? WHERE id = ?')
            ->execute([$ip, $appVersion, $lic['id']]);

        $updated = $this->findById((int) $lic['id']);
        // Emitimos token firmado incluso si venció paid_until o si status=suspended, para que el cliente local
        // reciba inmediatamente la orden firmada de pasar a Modo Solo Lectura o Suspendida sin poder engañarlo.
        $token = CryptoSigner::issueSignedToken($updated, $fingerprint, $machineLabel);
        $this->logEvent((int) $lic['id'], 'heartbeat_ok', $fingerprint, $ip, "Sincronización correcta desde '{$machineLabel}'");

        return [
            'ok' => true,
            'http' => 200,
            'message' => 'Pase de licencia sincronizado.',
            'token' => $token,
        ];
    }

    public function logEvent(int $licenseId, string $type, ?string $fp, ?string $ip, string $details): void
    {
        $this->pdo->prepare('
            INSERT INTO license_events (license_id, event_type, machine_fingerprint, ip_address, details)
            VALUES (?, ?, ?, ?, ?)
        ')->execute([$licenseId, $type, $fp, $ip, $details]);
    }
}
