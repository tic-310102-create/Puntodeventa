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

Schedule::command('license:heartbeat')->everySixHours();
