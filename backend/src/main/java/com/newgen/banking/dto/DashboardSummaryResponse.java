package com.newgen.banking.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/**
 * Real-time database-backed analytics summary for the BankCore dashboard.
 */
public record DashboardSummaryResponse(
        long totalCustomers,
        long totalAccounts,
        long activeAccounts,
        long frozenAccounts,
        long inactiveAccounts,
        long totalTransactions,
        long successfulTransactions,
        long failedTransactions,
        long rejectedTransactions,
        BigDecimal totalDepositAmount,
        BigDecimal totalWithdrawalAmount,
        BigDecimal totalTransferAmount,
        List<DailyTrendPoint> dailyTrends,
        List<TypeDistributionItem> typeDistribution,
        List<TransactionDetailResponse> recentTransactions,
        List<FailedTransactionDetailResponse> recentFailures,
        List<ReportDtos.TopAccountVolumeRow> topActiveAccounts,
        List<FailedCategorySummaryItem> failedCategories,
        long totalFailedCategoryCount
) {
    public record FailedCategorySummaryItem(
            String errorCategory,
            long transactionCount,
            BigDecimal attemptedAmount,
            BigDecimal percentageOfFailures
    ) {}

    public record DailyTrendPoint(
            LocalDate date,
            long totalCount,
            long successfulCount,
            long failedOrRejectedCount,
            BigDecimal depositAmount,
            BigDecimal withdrawalAmount,
            BigDecimal transferAmount
    ) {}

    public record TypeDistributionItem(
            String transactionType,
            long count,
            BigDecimal totalAmount
    ) {}
}
