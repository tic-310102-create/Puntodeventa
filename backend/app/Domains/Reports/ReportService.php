<?php

namespace App\Domains\Reports;

use App\Domains\CashRegister\CashSessionService;
use App\Domains\Catalog\CatalogService;
use App\Models\Product;
use App\Models\Sale;
use App\Models\SaleItem;
use App\Models\SalePayment;
use App\Models\User;
use Carbon\Carbon;

class ReportService
{
    public function __construct(
        private readonly CatalogService $catalogService,
        private readonly CashSessionService $cashSessionService,
    ) {}

    public function getDashboardData(User $actor): array
    {
        $branchId = $actor->branch_id;
        $todayStart = Carbon::today()->startOfDay();
        $todayEnd = Carbon::today()->endOfDay();
        $monthStart = Carbon::today()->startOfMonth();

        // 1. KPIs del día (solo ventas completadas)
        $todayStats = Sale::query()
            ->selectRaw('
                COUNT(*) as tickets_count,
                COALESCE(SUM(total), 0) as sales_total,
                COALESCE(SUM(subtotal), 0) as net_subtotal,
                COALESCE(SUM(cost_total), 0) as cost_total
            ')
            ->where('branch_id', $branchId)
            ->where('status', 'completed')
            ->whereBetween('sold_at', [$todayStart, $todayEnd])
            ->first();

        $ticketsCount = (int) ($todayStats->tickets_count ?? 0);
        $todaySales = round((float) ($todayStats->sales_total ?? 0), 2);
        $netSubtotal = round((float) ($todayStats->net_subtotal ?? 0), 2);
        $todayCost = round((float) ($todayStats->cost_total ?? 0), 2);
        $estimatedProfit = round($netSubtotal - $todayCost, 2);
        $averageTicket = $ticketsCount > 0 ? round($todaySales / $ticketsCount, 2) : 0.0;
        $marginPercent = $netSubtotal > 0 ? round(($estimatedProfit / $netSubtotal) * 100, 1) : 0.0;

        $monthSales = round((float) Sale::where('branch_id', $branchId)
            ->where('status', 'completed')
            ->whereBetween('sold_at', [$monthStart, $todayEnd])
            ->sum('total'), 2);

        // 2. Desglose por método de pago hoy
        $paymentBreakdown = SalePayment::query()
            ->selectRaw('sale_payments.payment_method, COALESCE(SUM(sale_payments.amount), 0) as total')
            ->join('sales', 'sales.id', '=', 'sale_payments.sale_id')
            ->where('sales.branch_id', $branchId)
            ->where('sales.status', 'completed')
            ->whereBetween('sales.sold_at', [$todayStart, $todayEnd])
            ->groupBy('sale_payments.payment_method')
            ->get()
            ->map(fn ($r) => [
                'payment_method' => $r->payment_method,
                'total' => round((float) $r->total, 2),
            ])
            ->values()
            ->all();

        // 3. Tendencia de los últimos 7 días
        $sevenDaysAgo = Carbon::today()->subDays(6)->startOfDay();
        $rawDaily = Sale::query()
            ->selectRaw('DATE(sold_at) as sale_date, COUNT(*) as tickets, COALESCE(SUM(total), 0) as total, COALESCE(SUM(subtotal - cost_total), 0) as profit')
            ->where('branch_id', $branchId)
            ->where('status', 'completed')
            ->whereBetween('sold_at', [$sevenDaysAgo, $todayEnd])
            ->groupByRaw('DATE(sold_at)')
            ->get()
            ->keyBy('sale_date');

        $dailyTrend = [];
        for ($i = 6; $i >= 0; $i--) {
            $d = Carbon::today()->subDays($i)->format('Y-m-d');
            $row = $rawDaily->get($d);
            $dailyTrend[] = [
                'date' => $d,
                'total' => $row ? round((float) $row->total, 2) : 0.0,
                'profit' => $row ? round((float) $row->profit, 2) : 0.0,
                'tickets' => $row ? (int) $row->tickets : 0,
            ];
        }

        // 4. Top productos más vendidos (últimos 30 días)
        $topProducts = SaleItem::query()
            ->selectRaw('
                sale_items.product_id,
                sale_items.product_sku,
                sale_items.product_name,
                sale_items.unit_code,
                SUM(sale_items.quantity) as qty_sold,
                SUM(sale_items.total) as revenue,
                SUM(sale_items.subtotal - (sale_items.unit_cost * sale_items.quantity)) as profit
            ')
            ->join('sales', 'sales.id', '=', 'sale_items.sale_id')
            ->where('sales.branch_id', $branchId)
            ->where('sales.status', 'completed')
            ->where('sales.sold_at', '>=', Carbon::today()->subDays(30)->startOfDay())
            ->groupBy('sale_items.product_id', 'sale_items.product_sku', 'sale_items.product_name', 'sale_items.unit_code')
            ->orderByDesc('revenue')
            ->limit(8)
            ->get()
            ->map(fn ($r) => [
                'product_id' => (int) $r->product_id,
                'product_sku' => $r->product_sku,
                'product_name' => $r->product_name,
                'unit_code' => $r->unit_code,
                'qty_sold' => round((float) $r->qty_sold, 3),
                'revenue' => round((float) $r->revenue, 2),
                'profit' => round((float) $r->profit, 2),
            ])
            ->values()
            ->all();

        // 5. Alertas de bajo stock
        $lowStockQuery = Product::with(['category', 'unit', 'priceTiers', 'branchStocks' => fn ($q) => $q->where('branch_id', $branchId)])
            ->where('tenant_id', $actor->tenant_id)
            ->where('is_active', true)
            ->where('track_stock', true)
            ->whereHas('branchStocks', function ($sq) use ($branchId) {
                $sq->where('branch_id', $branchId)
                    ->where('min_stock', '>', 0)
                    ->whereColumn('stock', '<=', 'min_stock');
            });

        $lowStockCount = (clone $lowStockQuery)->count();
        $lowStockProducts = $lowStockQuery->limit(10)->get()->map(
            fn (Product $p) => $this->catalogService->formatProduct($p, $branchId)
        )->values()->all();

        // 6. Ventas recientes
        $recentSales = Sale::with(['customer:id,code,name,is_default', 'user:id,name', 'payments'])
            ->where('branch_id', $branchId)
            ->orderByDesc('id')
            ->limit(8)
            ->get();

        return [
            'kpis' => [
                'today_sales_total' => $todaySales,
                'today_tickets_count' => $ticketsCount,
                'today_average_ticket' => $averageTicket,
                'today_estimated_profit' => $estimatedProfit,
                'today_margin_percent' => $marginPercent,
                'month_sales_total' => $monthSales,
                'low_stock_count' => $lowStockCount,
            ],
            'payment_breakdown' => $paymentBreakdown,
            'daily_trend' => $dailyTrend,
            'top_products' => $topProducts,
            'low_stock_products' => $lowStockProducts,
            'recent_sales' => $recentSales,
            'active_cash_session' => $this->cashSessionService->getActiveSession($actor),
        ];
    }
}
