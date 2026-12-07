<?php

return [
    'enforced' => (bool) env('LICENSE_ENFORCED', true),
    'server_url' => rtrim((string) env('LICENSE_SERVER_URL', 'http://127.0.0.1:8100'), '/'),
    'public_key' => (string) env('LICENSE_PUBLIC_KEY', 'XoEQkRtxK4RFVYI8z1gEpobWqBdUCmtLeo7idwPDRZk='),
    'storage_dir' => storage_path('app/licensing'),
    'clock_tolerance_seconds' => 600, // 10 minutos de tolerancia máxima hacia atrás
    'auto_sync_interval_seconds' => 43200, // Sincronización silenciosa cada 12 horas
    'use_windows_registry' => (bool) env('LICENSE_USE_WIN_REGISTRY', PHP_OS_FAMILY === 'Windows'),
];
