<?php

use App\Domains\Licensing\LicenseService;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('license:heartbeat', function (LicenseService $licenseService) {
    $status = $licenseService->syncWithServer(false);
    $this->info("Estado de licencia Kobra POS: [{$status['state']}] - {$status['message']}");
})->purpose('Sincroniza en segundo plano el pase digital de suscripción Kobra POS');

Artisan::command('license:activate {key}', function (string $key, LicenseService $licenseService) {
    $status = $licenseService->activate($key);
    $this->info("Licencia activada: [{$status['state']}] - {$status['customer_name']} ({$status['paid_until_date']})");
})->purpose('Activa y vincula una clave de licencia Kobra POS desde terminal');

Schedule::command('license:heartbeat')->everySixHours();
