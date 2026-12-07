<?php

declare(strict_types=1);

require_once __DIR__.'/../src/Config.php';
require_once __DIR__.'/../src/Database.php';
require_once __DIR__.'/../src/CryptoSigner.php';
require_once __DIR__.'/../src/LicenseRepository.php';

use KobraLicense\Config;
use KobraLicense\Database;
use KobraLicense\LicenseRepository;

$envFile = __DIR__.'/../.env';

if (! is_file($envFile)) {
    $kp = sodium_crypto_sign_keypair();
    $pubB64 = base64_encode(sodium_crypto_sign_publickey($kp));
    $secB64 = base64_encode(sodium_crypto_sign_secretkey($kp));

    $envContent = <<<ENV
APP_NAME="Kobra POS - Servidor Central de Licencias"
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=kobra_license_server
DB_USERNAME=root
DB_PASSWORD=

# Credenciales privadas de tu Panel de Control Comercial (http://127.0.0.1:8100)
OWNER_EMAIL=dueno@kobrapos.mx
OWNER_PASSWORD=KobraMaster2026*
SUPPORT_CONTACT="WhatsApp Soporte Kobra POS: 55-0000-0000"

# Par criptográfico Ed25519 (NUNCA compartas ED25519_SECRET_KEY con clientes)
ED25519_PUBLIC_KEY={$pubB64}
ED25519_SECRET_KEY={$secB64}
ENV;
    file_put_contents($envFile, $envContent.PHP_EOL);
}

Config::load($envFile);
$pdo = Database::connection();
$repo = new LicenseRepository($pdo);

$existing = $repo->listAll();
if (count($existing) === 0) {
    $repo->createLicense([
        'license_key' => 'KOBRA-LOCAL-2026-0001',
        'customer_name' => 'Sucursal Principal (Mi Negocio)',
        'contact_phone' => '55-1234-5678',
        'plan_name' => 'Mensual Comercial',
        'monthly_fee' => 599.00,
        'paid_until' => (new DateTimeImmutable('+30 days'))->format('Y-m-d'),
        'grace_days' => 3,
        'offline_lease_days' => 5,
        'notes' => 'Licencia inicial lista para activar en Kobra POS',
    ]);
}

echo 'PUBLIC_KEY='.Config::get('ED25519_PUBLIC_KEY').PHP_EOL;
echo 'SETUP_OK'.PHP_EOL;
