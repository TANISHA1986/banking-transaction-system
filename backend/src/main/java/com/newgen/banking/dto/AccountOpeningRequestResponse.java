package com.newgen.banking.dto;

import com.newgen.banking.entity.AccountOpeningRequest;
import com.newgen.banking.entity.AccountOpeningRequestStatus;
import com.newgen.banking.entity.AccountType;
import com.newgen.banking.entity.NotificationStatus;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * Response DTO representing a customer's bank account opening request and its review outcome.
 */
public record AccountOpeningRequestResponse(
        Long id,
        String requestId,
        Long customerId,
        String customerName,
        String customerEmail,
        AccountType accountType,
        BigDecimal initialBalance,
        AccountOpeningRequestStatus status,
        String rejectionReason,
        LocalDateTime requestedAt,
        LocalDateTime reviewedAt,
        Long reviewedById,
        String reviewedByUsername,
        Long createdAccountId,
        String createdAccountNumber,
        NotificationStatus notificationStatus,
        String notificationError,
        LocalDateTime notificationSentAt
) {
    public static AccountOpeningRequestResponse from(AccountOpeningRequest request) {
        return new AccountOpeningRequestResponse(
                request.getId(),
                request.getRequestId(),
                request.getCustomer() != null ? request.getCustomer().getId() : null,
                request.getCustomer() != null ? request.getCustomer().getFullName() : null,
                request.getCustomer() != null ? request.getCustomer().getEmail() : null,
                request.getAccountType(),
                request.getInitialBalance(),
                request.getStatus(),
                request.getRejectionReason(),
                request.getRequestedAt(),
                request.getReviewedAt(),
                request.getReviewedBy() != null ? request.getReviewedBy().getId() : null,
                request.getReviewedBy() != null ? request.getReviewedBy().getUsername() : null,
                request.getCreatedAccount() != null ? request.getCreatedAccount().getId() : null,
                request.getCreatedAccount() != null ? request.getCreatedAccount().getAccountNumber() : null,
                request.getNotificationStatus(),
                request.getNotificationError(),
                request.getNotificationSentAt()
        );
    }
}
