package com.newgen.banking.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

/**
 * Strongly typed DTO projections corresponding to the five assignment SQL reports.
 */
public final class ReportDtos {

    private ReportDtos() {
    }

    public record TopAccountVolumeRow(
            Long accountId,
            String accountNumber,
            String accountType,
            String accountStatus,
            String customerName,
            BigDecimal currentBalance,
            long totalTransactions,
            BigDecimal totalMonetaryVolume
    ) {}

    public record FailedByReasonRow(
            String errorCategory,
            String failureReason,
            String transactionStatus,
            long failureCount,
            BigDecimal attemptedAmount,
            BigDecimal percentageOfFailures,
            LocalDateTime firstOccurredAt,
            LocalDateTime lastOccurredAt
    ) {}

    public record FailedByCategoryRow(
            String errorCategory,
            long transactionCount,
            BigDecimal attemptedAmount,
            BigDecimal percentageOfFailures
    ) {}

    public record FailedCategoryAnalyticsResponse(
            long totalFailedTransactions,
            List<FailedByCategoryRow> categories
    ) {}

    public record DailyVolumeRow(
            LocalDate transactionDate,
            String transactionType,
            long transactionCount,
            BigDecimal totalAmount,
            BigDecimal averageAmount,
            BigDecimal minAmount,
            BigDecimal maxAmount
    ) {}

    public record HighActivityAccountRow(
            Long accountId,
            String accountNumber,
            String accountType,
            String customerName,
            String customerEmail,
            BigDecimal currentBalance,
            long transactionCount,
            BigDecimal totalAmountTransacted
    ) {}

    public record CustomerHistoryRow(
            Long customerId,
            String customerName,
            String transactionId,
            String transactionType,
            BigDecimal amount,
            String status,
            String sourceAccountNumber,
            String destinationAccountNumber,
            String description,
            String failureCategory,
            String failureReason,
            String processedByThread,
            Long processingDurationMs,
            LocalDateTime transactionTimestamp
    ) {}
}
