package com.newgen.banking.dto;

import com.newgen.banking.entity.TransactionStatus;
import com.newgen.banking.entity.TransactionType;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * Projection for failed and rejected transaction investigation.
 */
public record FailedTransactionDetailResponse(
        Long id,
        String transactionId,
        TransactionType transactionType,
        BigDecimal amount,
        TransactionStatus status,
        Long sourceAccountId,
        String sourceAccountNumber,
        Long destinationAccountId,
        String destinationAccountNumber,
        String errorCategory,
        String failureReason,
        String threadName,
        Long durationMs,
        LocalDateTime failedAt
) {
}
