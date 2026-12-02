package com.newgen.banking.dto;

import com.newgen.banking.entity.Account;
import com.newgen.banking.entity.BankTransaction;
import com.newgen.banking.entity.TransactionStatus;
import com.newgen.banking.entity.TransactionType;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

/**
 * Extended transaction projection including processing duration, worker thread,
 * failure category, and audit trail events.
 */
public record TransactionDetailResponse(
        Long id,
        String transactionId,
        TransactionType transactionType,
        BigDecimal amount,
        Long sourceAccountId,
        String sourceAccountNumber,
        Long destinationAccountId,
        String destinationAccountNumber,
        TransactionStatus status,
        String description,
        String errorCategory,
        String failureReason,
        Long durationMs,
        String threadName,
        LocalDateTime createdAt,
        List<AuditEventDto> audits
) {
    public static TransactionDetailResponse from(
            BankTransaction tx,
            String errorCategory,
            AuditEventDto latestAudit,
            List<AuditEventDto> audits) {
        Account source = tx.getSourceAccount();
        Account destination = tx.getDestinationAccount();
        return new TransactionDetailResponse(
                tx.getId(),
                tx.getTransactionId(),
                tx.getTransactionType(),
                tx.getAmount(),
                source != null ? source.getId() : null,
                source != null ? source.getAccountNumber() : null,
                destination != null ? destination.getId() : null,
                destination != null ? destination.getAccountNumber() : null,
                tx.getStatus(),
                tx.getDescription(),
                errorCategory,
                tx.getFailureReason(),
                latestAudit != null ? latestAudit.durationMs() : null,
                latestAudit != null ? latestAudit.threadName() : null,
                tx.getCreatedAt(),
                audits != null ? audits : List.of()
        );
    }
}
