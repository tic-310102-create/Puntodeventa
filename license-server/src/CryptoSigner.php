<?php

declare(strict_types=1);

namespace KobraLicense;

use DateTimeImmutable;
use DateTimeZone;
use RuntimeException;

class CryptoSigner
{
    public static function base64UrlEncode(string $raw): string
    {
        return rtrim(strtr(base64_encode($raw), '+/', '-_'), '=');
    }

    public static function issueSignedToken(array $licenseRow, string $machineFingerprint, string $machineLabel): string
    {
        $secretB64 = Config::get('ED25519_SECRET_KEY');
        if ($secretB64 === '') {
            throw new RuntimeException('ED25519_SECRET_KEY no configurada en license-server/.env');
        }

        $secretKey = base64_decode($secretB64, true);
        if ($secretKey === false || strlen($secretKey) !== SODIUM_CRYPTO_SIGN_SECRETKEYBYTES) {
            throw new RuntimeException('ED25519_SECRET_KEY inválida.');
        }

        $tz = new DateTimeZone('America/Mexico_City');
        $now = time();

        // paid_until cubre hasta las 23:59:59 del día pagado en horario de México
        $paidEnd = new DateTimeImmutable($licenseRow['paid_until'].' 23:59:59', $tz);
        $paidUntilTs = $paidEnd->getTimestamp();

        $graceDays = max(0, (int) ($licenseRow['grace_days'] ?? 3));
        $offlineDays = max(1, (int) ($licenseRow['offline_lease_days'] ?? 5));

        $graceUntilTs = $paidUntilTs + ($graceDays * 86400);
        $leaseUntilTs = $now + ($offlineDays * 86400);

        $payload = [
            'v' => 1,
            'product' => 'Kobra POS',
            'license_key' => $licenseRow['license_key'],
            'customer_name' => $licenseRow['customer_name'],
            'plan_name' => $licenseRow['plan_name'],
            'status' => $licenseRow['status'], // active | suspended
            'machine_fingerprint' => $machineFingerprint,
            'machine_label' => $machineLabel,
            'issued_at' => $now,
            'server_time' => $now,
            'paid_until' => $paidUntilTs,
            'paid_until_date' => $licenseRow['paid_until'],
            'grace_days' => $graceDays,
            'grace_until' => $graceUntilTs,
            'offline_lease_days' => $offlineDays,
            'lease_until' => $leaseUntilTs,
            'support_contact' => Config::get('SUPPORT_CONTACT', 'Soporte Kobra POS'),
        ];

        $json = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
        $payloadEncoded = self::base64UrlEncode($json);
        $signature = sodium_crypto_sign_detached($payloadEncoded, $secretKey);

        return $payloadEncoded.'.'.self::base64UrlEncode($signature);
    }
}
