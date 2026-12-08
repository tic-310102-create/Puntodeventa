<?php

namespace Database\Seeders;

use App\Models\Branch;
use App\Models\BranchProductStock;
use App\Models\CashMovement;
use App\Models\CashRegister;
use App\Models\CashSession;
use App\Models\Category;
use App\Models\Customer;
use App\Models\InventoryMovement;
use App\Models\Product;
use App\Models\ProductPriceTier;
use App\Models\Purchase;
use App\Models\PurchaseItem;
use App\Models\Sale;
use App\Models\SaleItem;
use App\Models\SalePayment;
use App\Models\Supplier;
use App\Models\Tenant;
use App\Models\Unit;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class DemoShowcaseSeeder extends Seeder
{
    public function run(): void
    {
        DB::transaction(function () {
            $tenant = Tenant::firstOrFail();
            $branch = Branch::firstOrFail();
            $admin = User::where('email', 'admin@pos.mx')->firstOrFail();
            $cashier = User::where('email', 'cajero@pos.mx')->first() ?? $admin;
            $warehouse = User::where('email', 'almacen@pos.mx')->first() ?? $admin;

            // 1. Personalizar Identidad Comercial Realista para el Video
            $tenant->update([
                'name' => 'Minisúper y Abarrotes El Roble',
                'legal_name' => 'Comercializadora El Roble del Centro S.A. de C.V.',
                'rfc' => 'CRC2204189K2',
                'address' => 'Av. Juárez 415, Col. Centro, CP 06010, CDMX',
                'phone' => '55-4829-1040',
                'email' => 'ventas@minisuperelroble.mx',
                'ticket_header' => '¡Calidad, frescura y precios de mayoreo todos los días!',
                'ticket_footer' => 'Gracias por su compra. Conserve su ticket para cualquier cambio (máx. 7 días).',
            ]);

            $branch->update([
                'code' => 'MAT-01',
                'name' => 'Sucursal Centro (Matriz)',
                'address' => 'Av. Juárez 415, Col. Centro, CDMX',
                'phone' => '55-4829-1040',
            ]);

            $units = Unit::where('tenant_id', $tenant->id)->get()->keyBy('code');

            // 2. Categorías con colores vivos
            $categoriesConfig = [
                ['name' => 'Bebidas y Refrescos', 'color' => '#dc2626', 'description' => 'Refrescos, aguas, jugos e hidratantes'],
                ['name' => 'Abarrotes y Despensa', 'color' => '#d97706', 'description' => 'Aceites, granos, café, pastas y enlatados'],
                ['name' => 'Cremería y Granel', 'color' => '#2563eb', 'description' => 'Jamón, quesos, huevo y semillas por kilo'],
                ['name' => 'Botanas y Dulcería', 'color' => '#9333ea', 'description' => 'Papas, galletas, pan dulce y chocolates'],
                ['name' => 'Lácteos y Refrigerados', 'color' => '#0891b2', 'description' => 'Leches, yoghurt, mantequilla y crema'],
                ['name' => 'Limpieza y Hogar', 'color' => '#059669', 'description' => 'Detergentes, limpiadores y papel higiénico'],
            ];

            $categories = [];
            foreach ($categoriesConfig as $c) {
                $categories[$c['name']] = Category::create([
                    'tenant_id' => $tenant->id,
                    'name' => $c['name'],
                    'description' => $c['description'],
                    'color' => $c['color'],
                    'is_active' => true,
                ]);
            }

            // 3. Catálogo de 20 productos reales mexicanos (códigos EAN-13 reales, escalas de mayoreo, granel y bajo stock)
            $productsCatalog = [
                [
                    'sku' => 'BEB-001', 'barcode' => '7501055300075', 'name' => 'Coca-Cola Original 600 ml',
                    'cat' => 'Bebidas y Refrescos', 'unit' => 'PZA', 'cost' => 13.80, 'price' => 20.00,
                    'w_price' => 18.00, 'w_qty' => 6, 'tax' => 16, 'stock' => 96, 'min' => 24, 'loc' => 'Enfriador 1',
                    'tiers' => [
                        ['name' => 'Six Pack (6+)', 'min_quantity' => 6, 'unit_price' => 18.00],
                        ['name' => 'Charola (24+)', 'min_quantity' => 24, 'unit_price' => 16.50],
                    ],
                ],
                [
                    'sku' => 'BEB-002', 'barcode' => '7501055310883', 'name' => 'Coca-Cola Retornable 2.5 L',
                    'cat' => 'Bebidas y Refrescos', 'unit' => 'PZA', 'cost' => 24.50, 'price' => 35.00,
                    'w_price' => 32.00, 'w_qty' => 6, 'tax' => 16, 'stock' => 48, 'min' => 12, 'loc' => 'Enfriador 2',
                ],
                [
                    'sku' => 'BEB-003', 'barcode' => '7501086801046', 'name' => 'Agua Bonafont Natural 1 L',
                    'cat' => 'Bebidas y Refrescos', 'unit' => 'PZA', 'cost' => 8.20, 'price' => 14.00,
                    'w_price' => 11.80, 'w_qty' => 12, 'tax' => 0, 'stock' => 64, 'min' => 18, 'loc' => 'Enfriador 1',
                ],
                [
                    'sku' => 'BEB-004', 'barcode' => '7501055354672', 'name' => 'Electrolit Suero Fresa-Kiwi 625 ml',
                    'cat' => 'Bebidas y Refrescos', 'unit' => 'PZA', 'cost' => 18.50, 'price' => 27.00,
                    'w_price' => 24.50, 'w_qty' => 6, 'tax' => 0, 'stock' => 42, 'min' => 12, 'loc' => 'Enfriador 3',
                ],
                [
                    'sku' => 'ABA-001', 'barcode' => '7501005110143', 'name' => 'Aceite Vegetal Nutrioli 946 ml',
                    'cat' => 'Abarrotes y Despensa', 'unit' => 'PZA', 'cost' => 34.50, 'price' => 47.00,
                    'w_price' => 43.50, 'w_qty' => 6, 'tax' => 0, 'stock' => 38, 'min' => 12, 'loc' => 'Pasillo A1',
                ],
                [
                    'sku' => 'ABA-002', 'barcode' => '7501001155209', 'name' => 'Café Nescafé Clásico Frasco 200 g',
                    'cat' => 'Abarrotes y Despensa', 'unit' => 'PZA', 'cost' => 84.00, 'price' => 116.00,
                    'w_price' => 106.00, 'w_qty' => 4, 'tax' => 0, 'stock' => 26, 'min' => 8, 'loc' => 'Pasillo A2',
                ],
                [
                    'sku' => 'ABA-003', 'barcode' => '7501045403014', 'name' => 'Atún Dolores en Agua 140 g',
                    'cat' => 'Abarrotes y Despensa', 'unit' => 'PZA', 'cost' => 16.20, 'price' => 23.50,
                    'w_price' => 21.00, 'w_qty' => 6, 'tax' => 0, 'stock' => 7, 'min' => 15, 'loc' => 'Pasillo A2', // Alerta bajo stock
                ],
                [
                    'sku' => 'ABA-004', 'barcode' => '7501003123107', 'name' => 'Arroz SOS Súper Extra 1 kg',
                    'cat' => 'Abarrotes y Despensa', 'unit' => 'PZA', 'cost' => 21.00, 'price' => 30.00,
                    'w_price' => 27.50, 'w_qty' => 5, 'tax' => 0, 'stock' => 45, 'min' => 12, 'loc' => 'Pasillo A1',
                ],
                [
                    'sku' => 'ABA-005', 'barcode' => '7501058617729', 'name' => 'Pan Blanco Bimbo Grande 680 g',
                    'cat' => 'Abarrotes y Despensa', 'unit' => 'PZA', 'cost' => 37.50, 'price' => 49.00,
                    'w_price' => null, 'w_qty' => null, 'tax' => 0, 'stock' => 5, 'min' => 10, 'loc' => 'Exhibidor Bimbo', // Alerta bajo stock
                ],
                [
                    'sku' => 'GRA-001', 'barcode' => '2500001000005', 'name' => 'Jamón de Pierna FUD Virginia (Granel)',
                    'cat' => 'Cremería y Granel', 'unit' => 'KG', 'cost' => 132.00, 'price' => 188.00,
                    'w_price' => 172.00, 'w_qty' => 3, 'tax' => 0, 'stock' => 18.500, 'min' => 5.000, 'loc' => 'Vitrina Fría',
                ],
                [
                    'sku' => 'GRA-002', 'barcode' => '2500002000002', 'name' => 'Queso Oaxaca Artesanal (Granel)',
                    'cat' => 'Cremería y Granel', 'unit' => 'KG', 'cost' => 146.00, 'price' => 205.00,
                    'w_price' => 188.00, 'w_qty' => 3, 'tax' => 0, 'stock' => 14.750, 'min' => 4.000, 'loc' => 'Vitrina Fría',
                ],
                [
                    'sku' => 'GRA-003', 'barcode' => '2500003000009', 'name' => 'Huevo Blanco Seleccionado (Granel)',
                    'cat' => 'Cremería y Granel', 'unit' => 'KG', 'cost' => 38.00, 'price' => 52.00,
                    'w_price' => 48.50, 'w_qty' => 5, 'tax' => 0, 'stock' => 62.000, 'min' => 15.000, 'loc' => 'Mostrador Central',
                ],
                [
                    'sku' => 'GRA-004', 'barcode' => '2500004000006', 'name' => 'Frijol Peruano Limpio (Granel)',
                    'cat' => 'Cremería y Granel', 'unit' => 'KG', 'cost' => 32.00, 'price' => 46.00,
                    'w_price' => 42.00, 'w_qty' => 5, 'tax' => 0, 'stock' => 40.000, 'min' => 10.000, 'loc' => 'Contenedor 2',
                ],
                [
                    'sku' => 'BOT-001', 'barcode' => '7501011115613', 'name' => 'Papas Sabritas Original 45 g',
                    'cat' => 'Botanas y Dulcería', 'unit' => 'PZA', 'cost' => 13.50, 'price' => 19.00,
                    'w_price' => 17.50, 'w_qty' => 10, 'tax' => 16, 'stock' => 55, 'min' => 15, 'loc' => 'Rack Sabritas',
                ],
                [
                    'sku' => 'BOT-002', 'barcode' => '7501000630363', 'name' => 'Galletas Emperador Chocolate 109 g',
                    'cat' => 'Botanas y Dulcería', 'unit' => 'PZA', 'cost' => 15.00, 'price' => 22.00,
                    'w_price' => 19.80, 'w_qty' => 8, 'tax' => 16, 'stock' => 48, 'min' => 12, 'loc' => 'Pasillo B1',
                ],
                [
                    'sku' => 'BOT-003', 'barcode' => '7501011167650', 'name' => 'Doritos Nacho 62 g',
                    'cat' => 'Botanas y Dulcería', 'unit' => 'PZA', 'cost' => 14.20, 'price' => 20.00,
                    'w_price' => 18.20, 'w_qty' => 10, 'tax' => 16, 'stock' => 50, 'min' => 15, 'loc' => 'Rack Sabritas',
                ],
                [
                    'sku' => 'LAC-001', 'barcode' => '7501020526066', 'name' => 'Leche Lala Entera 1 L',
                    'cat' => 'Lácteos y Refrigerados', 'unit' => 'PZA', 'cost' => 22.50, 'price' => 29.50,
                    'w_price' => 27.50, 'w_qty' => 12, 'tax' => 0, 'stock' => 72, 'min' => 20, 'loc' => 'Cámara Lácteos',
                ],
                [
                    'sku' => 'LAC-002', 'barcode' => '7501020515121', 'name' => 'Crema Ácida Lala 450 ml',
                    'cat' => 'Lácteos y Refrigerados', 'unit' => 'PZA', 'cost' => 27.00, 'price' => 37.00,
                    'w_price' => 34.50, 'w_qty' => 6, 'tax' => 0, 'stock' => 25, 'min' => 8, 'loc' => 'Cámara Lácteos',
                ],
                [
                    'sku' => 'LIM-001', 'barcode' => '7501035903203', 'name' => 'Detergente Ariel Doble Poder 1 kg',
                    'cat' => 'Limpieza y Hogar', 'unit' => 'PZA', 'cost' => 39.00, 'price' => 54.00,
                    'w_price' => 49.50, 'w_qty' => 5, 'tax' => 16, 'stock' => 34, 'min' => 10, 'loc' => 'Pasillo C1',
                ],
                [
                    'sku' => 'LIM-002', 'barcode' => '7501023112143', 'name' => 'Multiusos Pinol El Original 1 L',
                    'cat' => 'Limpieza y Hogar', 'unit' => 'PZA', 'cost' => 24.00, 'price' => 34.00,
                    'w_price' => 31.00, 'w_qty' => 6, 'tax' => 16, 'stock' => 4, 'min' => 10, 'loc' => 'Pasillo C1', // Alerta bajo stock
                ],
                [
                    'sku' => 'LIM-003', 'barcode' => '7501943412408', 'name' => 'Papel Higiénico Pétalo 4 Rollos',
                    'cat' => 'Limpieza y Hogar', 'unit' => 'PAQ', 'cost' => 26.00, 'price' => 36.00,
                    'w_price' => 33.00, 'w_qty' => 6, 'tax' => 16, 'stock' => 32, 'min' => 10, 'loc' => 'Pasillo C2',
                ],
            ];

            $products = [];
            $sevenDaysAgo = Carbon::now()->subDays(7);

            foreach ($productsCatalog as $item) {
                $p = Product::create([
                    'tenant_id' => $tenant->id,
                    'category_id' => $categories[$item['cat']]->id,
                    'unit_id' => $units[$item['unit']]->id,
                    'sku' => $item['sku'],
                    'barcode' => $item['barcode'],
                    'name' => $item['name'],
                    'cost_price' => $item['cost'],
                    'sale_price' => $item['price'],
                    'wholesale_price' => $item['w_price'],
                    'wholesale_min_qty' => $item['w_qty'],
                    'tax_rate' => $item['tax'],
                    'tax_included' => true,
                    'track_stock' => true,
                    'is_active' => true,
                ]);

                if (! empty($item['tiers'])) {
                    foreach ($item['tiers'] as $tier) {
                        ProductPriceTier::create([
                            'product_id' => $p->id,
                            'name' => $tier['name'],
                            'min_quantity' => $tier['min_quantity'],
                            'unit_price' => $tier['unit_price'],
                        ]);
                    }
                }

                BranchProductStock::create([
                    'branch_id' => $branch->id,
                    'product_id' => $p->id,
                    'stock' => $item['stock'],
                    'min_stock' => $item['min'],
                    'location' => $item['loc'],
                ]);

                InventoryMovement::create([
                    'tenant_id' => $tenant->id,
                    'branch_id' => $branch->id,
                    'product_id' => $p->id,
                    'user_id' => $admin->id,
                    'movement_type' => 'initial',
                    'quantity' => $item['stock'],
                    'previous_stock' => 0,
                    'new_stock' => $item['stock'],
                    'unit_cost' => $item['cost'],
                    'reference_type' => 'ProductCreate',
                    'reference_id' => $p->id,
                    'reference_folio' => 'INV-INI',
                    'notes' => 'Carga inicial de inventario físico',
                    'created_at' => $sevenDaysAgo,
                ]);

                $products[$item['sku']] = $p;
            }

            // 4. Clientes con líneas de crédito
            $walkIn = Customer::where('tenant_id', $tenant->id)->where('is_default', true)->firstOrFail();

            $taqueria = Customer::create([
                'tenant_id' => $tenant->id,
                'code' => 'CLI-0002',
                'name' => 'Taquería Los Compadres',
                'rfc' => 'TLC190312AB8',
                'phone' => '55-3321-8890',
                'email' => 'compras@loscompadres.mx',
                'address' => 'Calle Bolívar 88, Col. Centro',
                'credit_limit' => 8000.00,
                'current_balance' => 540.00,
                'is_default' => false,
                'is_active' => true,
            ]);

            $cafeteria = Customer::create([
                'tenant_id' => $tenant->id,
                'code' => 'CLI-0003',
                'name' => 'Cafetería Aroma y Grano',
                'rfc' => 'CAG2011047H1',
                'phone' => '55-6109-4420',
                'email' => 'admin@aromaygrano.mx',
                'address' => 'Av. Madero 120, Local 4',
                'credit_limit' => 10000.00,
                'current_balance' => 0.00,
                'is_default' => false,
                'is_active' => true,
            ]);

            $fondita = Customer::create([
                'tenant_id' => $tenant->id,
                'code' => 'CLI-0004',
                'name' => 'Cocina Económica Doña Mary',
                'rfc' => 'MAMG7805229J4',
                'phone' => '55-7741-2099',
                'address' => 'Calle Regina 54, Col. Centro',
                'credit_limit' => 5000.00,
                'current_balance' => 376.00,
                'is_default' => false,
                'is_active' => true,
            ]);

            Customer::create([
                'tenant_id' => $tenant->id,
                'code' => 'CLI-0005',
                'name' => 'Miscelánea San Juan (Mayorista)',
                'rfc' => 'MSJ160830KP9',
                'phone' => '55-8920-1154',
                'address' => 'Eje Central 210, CDMX',
                'credit_limit' => 15000.00,
                'current_balance' => 0.00,
                'is_default' => false,
                'is_active' => true,
            ]);

            // 5. Proveedores y Compras Reales (Entradas de Almacén)
            $supFemsa = Supplier::create([
                'tenant_id' => $tenant->id,
                'name' => 'Coca-Cola FEMSA Distribución',
                'business_name' => 'Propimex S. de R.L. de C.V.',
                'rfc' => 'PRO840423SG8',
                'contact_name' => 'Jorge Ramírez (Preventa)',
                'phone' => '800-704-4400',
                'email' => 'pedidos@kof.com.mx',
                'address' => 'Parque Industrial Vallejo, CDMX',
                'is_active' => true,
            ]);

            $supCentral = Supplier::create([
                'tenant_id' => $tenant->id,
                'name' => 'Abarrotera Mayorista La Central',
                'business_name' => 'Grupo Mayorista Central S.A. de C.V.',
                'rfc' => 'GMC100219K21',
                'contact_name' => 'Mariana Torres',
                'phone' => '55-5694-1120',
                'email' => 'ventas@abarroteracentral.mx',
                'address' => 'Central de Abasto Nave I-14, CDMX',
                'is_active' => true,
            ]);

            $supLacteos = Supplier::create([
                'tenant_id' => $tenant->id,
                'name' => 'Cremería y Lácteos del Bajío',
                'business_name' => 'Lácteos Bajío S.A. de C.V.',
                'rfc' => 'LEB1506087P3',
                'contact_name' => 'Héctor Salgado',
                'phone' => '55-4190-6632',
                'email' => 'pedidos@lacteosbajio.mx',
                'address' => 'Av. Ceylán 540, Azcapotzalco',
                'is_active' => true,
            ]);

            Supplier::create([
                'tenant_id' => $tenant->id,
                'name' => 'Comercializadora Sabritas / PepsiCo',
                'business_name' => 'Sabritas S. de R.L. de C.V.',
                'rfc' => 'SAB730510K44',
                'contact_name' => 'Luis Fernando Vega',
                'phone' => '800-901-9500',
                'email' => 'preventa@pepsico.com',
                'address' => 'Calz. Vallejo 734, CDMX',
                'is_active' => true,
            ]);

            // Registrar 2 compras recibidas en almacén con impacto en Kardex
            $purchasesSeed = [
                [
                    'folio' => 'C-000001',
                    'supplier' => $supFemsa,
                    'invoice' => 'FAC-KOF-88412',
                    'date' => Carbon::now()->subDays(4)->setTime(10, 15),
                    'lines' => [
                        ['sku' => 'BEB-001', 'qty' => 48, 'cost' => 13.80, 'tax' => 16],
                        ['sku' => 'BEB-002', 'qty' => 24, 'cost' => 24.50, 'tax' => 16],
                    ],
                ],
                [
                    'folio' => 'C-000002',
                    'supplier' => $supCentral,
                    'invoice' => 'REM-99201',
                    'date' => Carbon::now()->subDays(2)->setTime(11, 40),
                    'lines' => [
                        ['sku' => 'ABA-001', 'qty' => 24, 'cost' => 34.50, 'tax' => 0],
                        ['sku' => 'ABA-002', 'qty' => 12, 'cost' => 84.00, 'tax' => 0],
                        ['sku' => 'LIM-001', 'qty' => 18, 'cost' => 39.00, 'tax' => 16],
                    ],
                ],
            ];

            foreach ($purchasesSeed as $pData) {
                $sub = 0;
                $tax = 0;
                foreach ($pData['lines'] as $l) {
                    $ls = round($l['qty'] * $l['cost'], 2);
                    $lt = round($ls * ($l['tax'] / 100), 2);
                    $sub += $ls;
                    $tax += $lt;
                }
                $purchase = Purchase::create([
                    'tenant_id' => $tenant->id,
                    'branch_id' => $branch->id,
                    'supplier_id' => $pData['supplier']->id,
                    'user_id' => $warehouse->id,
                    'folio' => $pData['folio'],
                    'invoice_number' => $pData['invoice'],
                    'status' => 'completed',
                    'subtotal' => $sub,
                    'tax_total' => $tax,
                    'total' => round($sub + $tax, 2),
                    'notes' => 'Mercancía recibida completa en almacén',
                    'purchased_at' => $pData['date'],
                ]);

                foreach ($pData['lines'] as $l) {
                    $prod = $products[$l['sku']];
                    $ls = round($l['qty'] * $l['cost'], 2);
                    $lt = round($ls * ($l['tax'] / 100), 2);
                    PurchaseItem::create([
                        'purchase_id' => $purchase->id,
                        'product_id' => $prod->id,
                        'quantity' => $l['qty'],
                        'unit_cost' => $l['cost'],
                        'tax_rate' => $l['tax'],
                        'tax_amount' => $lt,
                        'subtotal' => $ls,
                        'total' => round($ls + $lt, 2),
                    ]);

                    $stockRow = BranchProductStock::where('branch_id', $branch->id)->where('product_id', $prod->id)->first();
                    $prev = (float) $stockRow->stock;
                    $next = round($prev + $l['qty'], 3);
                    $stockRow->update(['stock' => $next]);

                    InventoryMovement::create([
                        'tenant_id' => $tenant->id,
                        'branch_id' => $branch->id,
                        'product_id' => $prod->id,
                        'user_id' => $warehouse->id,
                        'movement_type' => 'purchase',
                        'quantity' => $l['qty'],
                        'previous_stock' => $prev,
                        'new_stock' => $next,
                        'unit_cost' => $l['cost'],
                        'reference_type' => 'Purchase',
                        'reference_id' => $purchase->id,
                        'reference_folio' => $purchase->folio,
                        'notes' => "Recepción factura {$purchase->invoice_number}",
                        'created_at' => $pData['date'],
                    ]);
                }
            }

            // Registrar 1 merma real para que se vea en el Kardex
            $mermaProd = $products['LAC-001'];
            $mStock = BranchProductStock::where('branch_id', $branch->id)->where('product_id', $mermaProd->id)->first();
            $prevM = (float) $mStock->stock;
            $mStock->update(['stock' => $prevM - 2]);
            InventoryMovement::create([
                'tenant_id' => $tenant->id,
                'branch_id' => $branch->id,
                'product_id' => $mermaProd->id,
                'user_id' => $warehouse->id,
                'movement_type' => 'waste',
                'quantity' => 2,
                'previous_stock' => $prevM,
                'new_stock' => $prevM - 2,
                'unit_cost' => $mermaProd->cost_price,
                'reference_type' => 'ManualAdjustment',
                'reference_folio' => 'MERMA-001',
                'notes' => 'Envase dañado en maniobra de descarga',
                'created_at' => Carbon::now()->subDays(1)->setTime(16, 20),
            ]);

            // 6. Cajas Físicas + 1 Corte Cerrado de Ayer + 1 Turno Abierto Hoy
            $reg1 = CashRegister::firstOrFail();
            $reg1->update(['name' => 'Caja 1 - Mostrador Principal']);

            CashRegister::create([
                'tenant_id' => $tenant->id,
                'branch_id' => $branch->id,
                'code' => 'CAJA-02',
                'name' => 'Caja 2 - Cobro Rápido',
                'is_active' => true,
            ]);

            $closedYesterday = CashSession::create([
                'tenant_id' => $tenant->id,
                'branch_id' => $branch->id,
                'cash_register_id' => $reg1->id,
                'opened_by' => $cashier->id,
                'closed_by' => $admin->id,
                'folio' => 'CAJ-000001',
                'status' => 'closed',
                'opening_amount' => 1200.00,
                'sales_cash_total' => 0,
                'sales_card_total' => 0,
                'sales_transfer_total' => 0,
                'sales_credit_total' => 0,
                'cash_in_total' => 0,
                'cash_out_total' => 150.00,
                'expected_cash' => 1050.00,
                'counted_cash' => 1050.00,
                'difference' => 0.00,
                'opening_notes' => 'Apertura turno matutino',
                'closing_notes' => 'Corte cuadrado exacto sin diferencias',
                'opened_at' => Carbon::yesterday()->setTime(8, 0),
                'closed_at' => Carbon::yesterday()->setTime(21, 30),
            ]);

            $openToday = CashSession::create([
                'tenant_id' => $tenant->id,
                'branch_id' => $branch->id,
                'cash_register_id' => $reg1->id,
                'opened_by' => $admin->id,
                'folio' => 'CAJ-000002',
                'status' => 'open',
                'opening_amount' => 1500.00,
                'cash_in_total' => 300.00,
                'cash_out_total' => 120.00,
                'expected_cash' => 1680.00,
                'opening_notes' => 'Fondo inicial en billetes de $20, $50 y morralla',
                'opened_at' => Carbon::today()->setTime(8, 0),
            ]);

            CashMovement::create([
                'cash_session_id' => $openToday->id,
                'user_id' => $admin->id,
                'type' => 'in',
                'amount' => 300.00,
                'concept' => 'Ingreso de cambio adicional en monedas',
                'created_at' => Carbon::today()->setTime(9, 15),
            ]);

            CashMovement::create([
                'cash_session_id' => $openToday->id,
                'user_id' => $admin->id,
                'type' => 'out',
                'amount' => 120.00,
                'concept' => 'Pago de 3 garrafones de agua para tienda',
                'created_at' => Carbon::today()->setTime(10, 40),
            ]);

            // 7. Ventas históricas de los últimos 6 días (para que la gráfica de 7 días en Dashboard luzca increíble)
            $folioSeq = 1;
            $historicalPlans = [
                ['days_ago' => 6, 'customer' => $walkIn, 'method' => 'cash', 'items' => [['BEB-001', 12, 18.00, 'Six Pack (6+)'], ['ABA-001', 4, 47.00, null], ['GRA-001', 1.5, 188.00, null]]],
                ['days_ago' => 5, 'customer' => $cafeteria, 'method' => 'card', 'items' => [['ABA-002', 4, 106.00, 'Mayoreo'], ['LAC-001', 12, 27.50, 'Mayoreo'], ['BOT-002', 6, 22.00, null]]],
                ['days_ago' => 4, 'customer' => $walkIn, 'method' => 'cash', 'items' => [['GRA-002', 2.0, 205.00, null], ['GRA-003', 5.0, 48.50, 'Mayoreo'], ['LIM-001', 3, 54.00, null], ['BEB-002', 4, 35.00, null]]],
                ['days_ago' => 3, 'customer' => $taqueria, 'method' => 'transfer', 'items' => [['BEB-001', 24, 16.50, 'Charola (24+)'], ['GRA-001', 3.0, 172.00, 'Mayoreo'], ['ABA-001', 6, 43.50, 'Mayoreo']]],
                ['days_ago' => 2, 'customer' => $walkIn, 'method' => 'cash', 'items' => [['ABA-002', 3, 116.00, null], ['LIM-003', 6, 33.00, 'Mayoreo'], ['BOT-001', 10, 17.50, 'Mayoreo'], ['GRA-004', 4.0, 46.00, null], ['BEB-004', 6, 24.50, 'Mayoreo']]],
                ['days_ago' => 1, 'customer' => $cafeteria, 'method' => 'cash', 'session' => $closedYesterday, 'items' => [['LAC-001', 15, 27.50, 'Mayoreo'], ['ABA-002', 4, 106.00, 'Mayoreo'], ['GRA-002', 2.5, 205.00, null]]],
            ];

            // Y 5 ventas de HOY en el turno activo (efectivo, tarjeta, transferencia y crédito)
            $todaySalesPlans = [
                ['hour' => 8, 'min' => 45, 'customer' => $walkIn, 'method' => 'cash', 'tendered_extra' => 24.00, 'items' => [['BEB-001', 6, 18.00, 'Six Pack (6+)'], ['ABA-004', 2, 30.00, null], ['BOT-001', 3, 19.00, null], ['GRA-003', 1.0, 52.00, null]]],
                ['hour' => 9, 'min' => 30, 'customer' => $cafeteria, 'method' => 'card', 'ref' => 'AUT-784512', 'items' => [['ABA-002', 4, 106.00, 'Mayoreo'], ['LAC-001', 12, 27.50, 'Mayoreo'], ['LAC-002', 3, 37.00, null]]],
                ['hour' => 10, 'min' => 15, 'customer' => $taqueria, 'method' => 'credit', 'items' => [['BEB-001', 12, 18.00, 'Six Pack (6+)'], ['GRA-002', 1.5, 205.00, null]]],
                ['hour' => 11, 'min' => 05, 'customer' => $walkIn, 'method' => 'transfer', 'ref' => 'SPEI-992014', 'items' => [['GRA-001', 1.25, 188.00, null], ['ABA-001', 3, 47.00, null], ['LIM-001', 2, 54.00, null], ['LIM-003', 2, 36.00, null]]],
                ['hour' => 11, 'min' => 50, 'customer' => $fondita, 'method' => 'cash', 'tendered_extra' => 32.00, 'items' => [['GRA-003', 5.0, 48.50, 'Mayoreo'], ['GRA-004', 3.0, 46.00, null], ['BEB-002', 6, 32.00, 'Mayoreo'], ['BOT-003', 5, 20.00, null]]],
            ];

            $createSeededSale = function (array $plan, Carbon $soldAt, ?CashSession $session) use (
                &$folioSeq,
                $tenant,
                $branch,
                $admin,
                $products
            ): array {
                $folio = 'V-'.str_pad((string) $folioSeq++, 6, '0', STR_PAD_LEFT);
                $subtotal = 0.0;
                $taxTotal = 0.0;
                $total = 0.0;
                $costTotal = 0.0;
                $builtLines = [];

                foreach ($plan['items'] as [$sku, $qty, $unitPrice, $tierName]) {
                    $prod = $products[$sku];
                    $lineGross = round($qty * $unitPrice, 2);
                    $rate = (float) $prod->tax_rate;
                    $lineBase = $rate > 0 ? round($lineGross / (1 + ($rate / 100)), 2) : $lineGross;
                    $lineTax = round($lineGross - $lineBase, 2);
                    $lineCost = round($qty * (float) $prod->cost_price, 4);

                    $subtotal = round($subtotal + $lineBase, 2);
                    $taxTotal = round($taxTotal + $lineTax, 2);
                    $total = round($total + $lineGross, 2);
                    $costTotal = round($costTotal + $lineCost, 4);

                    $builtLines[] = compact('prod', 'qty', 'unitPrice', 'tierName', 'lineBase', 'lineTax', 'lineGross', 'rate');
                }

                $sale = Sale::create([
                    'tenant_id' => $tenant->id,
                    'branch_id' => $branch->id,
                    'cash_session_id' => $session?->id,
                    'customer_id' => $plan['customer']->id,
                    'user_id' => $admin->id,
                    'folio' => $folio,
                    'status' => 'completed',
                    'subtotal' => $subtotal,
                    'discount_total' => 0,
                    'tax_total' => $taxTotal,
                    'total' => $total,
                    'cost_total' => $costTotal,
                    'sold_at' => $soldAt,
                ]);

                foreach ($builtLines as $bl) {
                    /** @var Product $prod */
                    $prod = $bl['prod'];
                    SaleItem::create([
                        'sale_id' => $sale->id,
                        'product_id' => $prod->id,
                        'product_sku' => $prod->sku,
                        'product_barcode' => $prod->barcode,
                        'product_name' => $prod->name,
                        'unit_code' => $prod->unit->code,
                        'quantity' => $bl['qty'],
                        'unit_price' => $bl['unitPrice'],
                        'unit_cost' => $prod->cost_price,
                        'discount_amount' => 0,
                        'tax_rate' => $bl['rate'],
                        'tax_amount' => $bl['lineTax'],
                        'subtotal' => $bl['lineBase'],
                        'total' => $bl['lineGross'],
                        'applied_tier_name' => $bl['tierName'],
                    ]);

                    $stockRow = BranchProductStock::where('branch_id', $branch->id)->where('product_id', $prod->id)->first();
                    $prev = (float) $stockRow->stock;
                    $next = max(0, round($prev - $bl['qty'], 3));
                    $stockRow->update(['stock' => $next]);

                    InventoryMovement::create([
                        'tenant_id' => $tenant->id,
                        'branch_id' => $branch->id,
                        'product_id' => $prod->id,
                        'user_id' => $admin->id,
                        'movement_type' => 'sale',
                        'quantity' => $bl['qty'],
                        'previous_stock' => $prev,
                        'new_stock' => $next,
                        'unit_cost' => $prod->cost_price,
                        'reference_type' => 'Sale',
                        'reference_id' => $sale->id,
                        'reference_folio' => $sale->folio,
                        'notes' => "Venta POS {$sale->folio}",
                        'created_at' => $soldAt,
                    ]);
                }

                $extra = (float) ($plan['tendered_extra'] ?? 0);
                $tendered = $plan['method'] === 'cash' ? round($total + $extra, 2) : $total;

                SalePayment::create([
                    'sale_id' => $sale->id,
                    'payment_method' => $plan['method'],
                    'amount' => $total,
                    'amount_tendered' => $tendered,
                    'change_given' => $plan['method'] === 'cash' ? $extra : 0,
                    'reference' => $plan['ref'] ?? null,
                ]);

                return ['total' => $total, 'method' => $plan['method']];
            };

            $yesterdayCashSales = 0.0;
            foreach ($historicalPlans as $hp) {
                $dt = Carbon::today()->subDays($hp['days_ago'])->setTime(14, 20);
                $sess = $hp['session'] ?? null;
                $res = $createSeededSale($hp, $dt, $sess);
                if ($sess && $res['method'] === 'cash') {
                    $yesterdayCashSales = round($yesterdayCashSales + $res['total'], 2);
                }
            }

            // Ajustar el corte cerrado de ayer con su venta real cuadrada
            $expectedYesterday = round(1200.00 + $yesterdayCashSales - 150.00, 2);
            $closedYesterday->update([
                'sales_cash_total' => $yesterdayCashSales,
                'expected_cash' => $expectedYesterday,
                'counted_cash' => $expectedYesterday,
                'difference' => 0.00,
            ]);

            $todayByMethod = ['cash' => 0.0, 'card' => 0.0, 'transfer' => 0.0, 'credit' => 0.0];
            foreach ($todaySalesPlans as $tp) {
                $dt = Carbon::today()->setTime($tp['hour'], $tp['min']);
                $res = $createSeededSale($tp, $dt, $openToday);
                $todayByMethod[$res['method']] = round($todayByMethod[$res['method']] + $res['total'], 2);
            }

            // Asegurar que los 3 productos de alerta de bajo stock queden exactamente debajo de su mínimo para el Dashboard
            foreach (['ABA-003' => 6, 'ABA-005' => 4, 'LIM-002' => 3] as $lowSku => $lowQty) {
                BranchProductStock::where('branch_id', $branch->id)
                    ->where('product_id', $products[$lowSku]->id)
                    ->update(['stock' => $lowQty]);
            }

            $openToday->update([
                'sales_cash_total' => $todayByMethod['cash'],
                'sales_card_total' => $todayByMethod['card'],
                'sales_transfer_total' => $todayByMethod['transfer'],
                'sales_credit_total' => $todayByMethod['credit'],
                'expected_cash' => round(1500.00 + $todayByMethod['cash'] + 300.00 - 120.00, 2),
            ]);
        });
    }
}
