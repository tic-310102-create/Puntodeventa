<?php

namespace App\Domains\Licensing;

use App\Exceptions\DomainException;

class LicenseTokenVerifier
{
    public static function base64UrlDecode(string $encoded): string|false
    {
        $remainder = strlen($encoded) % 4;
        if ($remainder > 0) {
            $encoded .= str_repeat('=', 4 - $remainder);
        }

        return base64_decode(strtr($encoded, '-_', '+/'), true);
    }

    /**
     * Verifica criptográficamente el pase digital Ed25519 usando únicamente la llave pública.
     * Si alguien altera una sola letra (fecha, huella, estado), la verificación falla.
     */
    public function verifyAndDecode(string $token): array
    {
        $parts = explode('.', trim($token));
        if (count($parts) !== 2) {
            throw new DomainException('Formato de certificado de licencia inválido.', 422);
        }

        [$payloadB64, $sigB64] = $parts;
        $signature = self::base64UrlDecode($sigB64);
        if ($signature === false || strlen($signature) !== SODIUM_CRYPTO_SIGN_BYTES) {
            throw new DomainException('Firma digital de licencia malformada.', 422);
        }

        $publicKeyB64 = (string) config('licensing.public_key');
        $publicKey = base64_decode($publicKeyB64, true);
        if ($publicKey === false || strlen($publicKey) !== SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES) {
            throw new DomainException('Llave pública de verificación no configurada correctamente.', 500);
        }

        $isValid = sodium_crypto_sign_verify_detached($signature, $payloadB64, $publicKey);
        if (! $isValid) {
            throw new DomainException('Certificado de licencia alterado o firma digital inválida.', 403);
        }

        $rawJson = self::base64UrlDecode($payloadB64);
        if ($rawJson === false) {
            throw new DomainException('Contenido de licencia ilegible.', 422);
        }

        $payload = json_decode($rawJson, true);
        if (! is_array($payload) || empty($payload['license_key']) || empty($payload['machine_fingerprint'])) {
            throw new DomainException('Estructura del certificado de licencia incompleta.', 422);
        }

        return $payload;
    }
}
