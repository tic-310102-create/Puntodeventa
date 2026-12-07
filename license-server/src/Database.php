<?php

declare(strict_types=1);

namespace KobraLicense;

use PDO;

class Database
{
    private static ?PDO $pdo = null;

    public static function connection(): PDO
    {
        if (self::$pdo !== null) {
            return self::$pdo;
        }

        $host = Config::get('DB_HOST', '127.0.0.1');
        $port = Config::get('DB_PORT', '3306');
        $dbName = Config::get('DB_DATABASE', 'kobra_license_server');
        $user = Config::get('DB_USERNAME', 'root');
        $pass = Config::get('DB_PASSWORD', '');

        $rootPdo = new PDO("mysql:host={$host};port={$port};charset=utf8mb4", $user, $pass, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        ]);
        $rootPdo->exec("CREATE DATABASE IF NOT EXISTS `{$dbName}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");

        self::$pdo = new PDO("mysql:host={$host};port={$port};dbname={$dbName};charset=utf8mb4", $user, $pass, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        ]);

        self::migrate(self::$pdo);

        return self::$pdo;
    }

    private static function migrate(PDO $pdo): void
    {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS licenses (
                id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
                license_key VARCHAR(40) NOT NULL UNIQUE,
                customer_name VARCHAR(160) NOT NULL,
                contact_phone VARCHAR(40) NULL,
                contact_email VARCHAR(120) NULL,
                plan_name VARCHAR(80) NOT NULL DEFAULT 'Mensual Estándar',
                monthly_fee DECIMAL(10,2) NOT NULL DEFAULT 499.00,
                status VARCHAR(20) NOT NULL DEFAULT 'active',
                paid_until DATE NOT NULL,
                grace_days INT NOT NULL DEFAULT 3,
                offline_lease_days INT NOT NULL DEFAULT 5,
                bound_fingerprint VARCHAR(128) NULL,
                bound_machine_label VARCHAR(120) NULL,
                bound_at DATETIME NULL,
                last_heartbeat_at DATETIME NULL,
                last_ip VARCHAR(45) NULL,
                app_version VARCHAR(30) NULL,
                notes VARCHAR(255) NULL,
                created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_status_paid (status, paid_until),
                INDEX idx_fingerprint (bound_fingerprint)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");

        $pdo->exec("
            CREATE TABLE IF NOT EXISTS license_payments (
                id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
                license_id BIGINT UNSIGNED NOT NULL,
                amount DECIMAL(10,2) NOT NULL,
                months_added INT NOT NULL DEFAULT 1,
                previous_paid_until DATE NOT NULL,
                new_paid_until DATE NOT NULL,
                reference VARCHAR(120) NULL,
                created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                CONSTRAINT fk_pay_license FOREIGN KEY (license_id) REFERENCES licenses(id) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");

        $pdo->exec("
            CREATE TABLE IF NOT EXISTS license_events (
                id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
                license_id BIGINT UNSIGNED NOT NULL,
                event_type VARCHAR(40) NOT NULL,
                machine_fingerprint VARCHAR(128) NULL,
                ip_address VARCHAR(45) NULL,
                details VARCHAR(255) NULL,
                created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                CONSTRAINT fk_evt_license FOREIGN KEY (license_id) REFERENCES licenses(id) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");
    }
}
