<?php

namespace App\Http\Controllers\Api\V1;

use App\Domains\Reports\ReportService;
use App\Http\Controllers\Controller;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class DashboardController extends Controller
{
    public function __construct(
        private readonly ReportService $reportService
    ) {}

    public function summary(Request $request): JsonResponse
    {
        return ApiResponse::success($this->reportService->getDashboardData($request->user()));
    }
}
