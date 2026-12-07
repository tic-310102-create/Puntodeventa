<?php

use App\Http\Controllers\Api\V1\AuthController;
use App\Http\Controllers\Api\V1\BusinessSettingsController;
use App\Http\Controllers\Api\V1\CashSessionController;
use App\Http\Controllers\Api\V1\CategoryController;
use App\Http\Controllers\Api\V1\CustomerController;
use App\Http\Controllers\Api\V1\DashboardController;
use App\Http\Controllers\Api\V1\InventoryController;
use App\Http\Controllers\Api\V1\LicenseController;
use App\Http\Controllers\Api\V1\PosSaleController;
use App\Http\Controllers\Api\V1\ProductController;
use App\Http\Controllers\Api\V1\PurchaseController;
use App\Http\Controllers\Api\V1\SupplierController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function () {
    Route::get('/health', fn () => response()->json(['success' => true, 'status' => 'ok']));

    // Autenticación y Licenciamiento (accesibles incluso sin licencia activa para poder activar/renovar)
    Route::post('/auth/login', [AuthController::class, 'login']);
    Route::get('/license/status', [LicenseController::class, 'status']);
    Route::post('/license/activate', [LicenseController::class, 'activate']);

    Route::middleware('auth:sanctum')->group(function () {
        Route::get('/auth/me', [AuthController::class, 'me']);
        Route::post('/auth/logout', [AuthController::class, 'logout']);
        Route::post('/license/sync', [LicenseController::class, 'sync']);

        // Rutas operativas protegidas por Licencia Comercial + Permisos RBAC
        Route::middleware('licensed')->group(function () {
            // Dashboard y Reportes
            Route::get('/dashboard/summary', [DashboardController::class, 'summary'])
                ->middleware('permission:reports.view,pos.access,inventory.view');

            // Catálogo de Productos y Categorías
            Route::get('/products/meta', [ProductController::class, 'catalogsMeta'])
                ->middleware('permission:catalog.view,pos.access,purchases.create');
            Route::get('/products/lookup', [ProductController::class, 'lookupByCode'])
                ->middleware('permission:catalog.view,pos.access,purchases.create');
            Route::get('/products', [ProductController::class, 'index'])
                ->middleware('permission:catalog.view,pos.access,purchases.create');
            Route::post('/products', [ProductController::class, 'store'])
                ->middleware('permission:catalog.manage');
            Route::put('/products/{product}', [ProductController::class, 'update'])
                ->middleware('permission:catalog.manage');

            Route::get('/categories', [CategoryController::class, 'index'])
                ->middleware('permission:catalog.view,pos.access');
            Route::post('/categories', [CategoryController::class, 'store'])
                ->middleware('permission:catalog.manage');
            Route::put('/categories/{category}', [CategoryController::class, 'update'])
                ->middleware('permission:catalog.manage');
            Route::delete('/categories/{category}', [CategoryController::class, 'destroy'])
                ->middleware('permission:catalog.manage');

            // Inventario y Kardex
            Route::get('/inventory/kardex', [InventoryController::class, 'kardex'])
                ->middleware('permission:inventory.view');
            Route::post('/inventory/adjustments', [InventoryController::class, 'adjust'])
                ->middleware('permission:inventory.adjust');

            // Punto de Venta (POS / Ventas)
            Route::get('/sales', [PosSaleController::class, 'index'])
                ->middleware('permission:pos.access,reports.view');
            Route::get('/sales/{sale}', [PosSaleController::class, 'show'])
                ->middleware('permission:pos.access,reports.view');
            Route::post('/sales', [PosSaleController::class, 'store'])
                ->middleware('permission:pos.access');
            Route::post('/sales/{sale}/cancel', [PosSaleController::class, 'cancel'])
                ->middleware('permission:pos.cancel_sale');

            // Control, Cajas Físicas y Corte de Caja
            Route::post('/cash-registers', [CashSessionController::class, 'storeRegister'])
                ->middleware('permission:cash.manage');
            Route::put('/cash-registers/{cashRegister}', [CashSessionController::class, 'updateRegister'])
                ->middleware('permission:cash.manage');
            Route::delete('/cash-registers/{cashRegister}', [CashSessionController::class, 'destroyRegister'])
                ->middleware('permission:cash.manage');
            Route::get('/cash-sessions/status', [CashSessionController::class, 'status'])
                ->middleware('permission:cash.manage,pos.access');
            Route::get('/cash-sessions', [CashSessionController::class, 'index'])
                ->middleware('permission:cash.manage,reports.view');
            Route::post('/cash-sessions/open', [CashSessionController::class, 'open'])
                ->middleware('permission:cash.manage');
            Route::post('/cash-sessions/{cashSession}/movements', [CashSessionController::class, 'addMovement'])
                ->middleware('permission:cash.manage');
            Route::post('/cash-sessions/{cashSession}/close', [CashSessionController::class, 'close'])
                ->middleware('permission:cash.manage');

            // Compras y Proveedores
            Route::get('/suppliers', [SupplierController::class, 'index'])
                ->middleware('permission:suppliers.manage,purchases.view,purchases.create');
            Route::post('/suppliers', [SupplierController::class, 'store'])
                ->middleware('permission:suppliers.manage');
            Route::put('/suppliers/{supplier}', [SupplierController::class, 'update'])
                ->middleware('permission:suppliers.manage');

            Route::get('/purchases', [PurchaseController::class, 'index'])
                ->middleware('permission:purchases.view');
            Route::post('/purchases', [PurchaseController::class, 'store'])
                ->middleware('permission:purchases.create');

            // Clientes
            Route::get('/customers', [CustomerController::class, 'index'])
                ->middleware('permission:customers.view,pos.access');
            Route::post('/customers', [CustomerController::class, 'store'])
                ->middleware('permission:customers.manage');
            Route::put('/customers/{customer}', [CustomerController::class, 'update'])
                ->middleware('permission:customers.manage');

            // Configuración del Negocio y Ticket
            Route::get('/settings/business', [BusinessSettingsController::class, 'show'])
                ->middleware('permission:settings.manage');
            Route::put('/settings/business', [BusinessSettingsController::class, 'update'])
                ->middleware('permission:settings.manage');
        });
    });
});
