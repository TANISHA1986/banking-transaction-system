package com.newgen.banking.dto;

import com.newgen.banking.entity.TransactionType;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;

/**
 * A single transaction item inside a {@link BatchTransactionRequest}.
 *
 * <p>The {@code type} field controls which operation is executed:</p>
 * <ul>
 *   <li>{@code DEPOSIT}  — requires {@code destinationAccountId} (and {@code sourceAccountId} omitted)</li>
 *   <li>{@code WITHDRAWAL} — requires {@code sourceAccountId} (and {@code destinationAccountId} omitted)</li>
 *   <li>{@code TRANSFER} — requires both {@code sourceAccountId} and
 *       {@code destinationAccountId}, and they must be distinct</li>
 * </ul>
 */
public record BatchTransactionItem(

        @Size(max = 64, message = "Transaction ID cannot exceed 64 characters")
        String transactionId,

        @NotNull(message = "Transaction type is required")
        TransactionType type,

        @Positive(message = "Source account ID must be a positive number")
        Long sourceAccountId,

        @Positive(message = "Destination account ID must be a positive number")
        Long destinationAccountId,

        @NotNull(message = "Amount is required")
        @DecimalMin(value = "0.01", inclusive = true, message = "Amount must be greater than zero")
        @Digits(integer = 17, fraction = 2,
                message = "Amount must have at most 17 integer digits and 2 decimal places")
        BigDecimal amount,

        @Size(max = 255, message = "Description cannot exceed 255 characters")
        String description
) {

    @AssertTrue(message = "Destination account ID is required for DEPOSIT and source account ID must be omitted")
    public boolean isDepositAccountsValid() {
        if (type != TransactionType.DEPOSIT) {
            return true;
        }
        return destinationAccountId != null && sourceAccountId == null;
    }

    @AssertTrue(message = "Source account ID is required for WITHDRAWAL and destination account ID must be omitted")
    public boolean isWithdrawalAccountsValid() {
        if (type != TransactionType.WITHDRAWAL) {
            return true;
        }
        return sourceAccountId != null && destinationAccountId == null;
    }

    @AssertTrue(message = "Both source and destination account IDs are required and must be different for TRANSFER")
    public boolean isTransferAccountsValid() {
        if (type != TransactionType.TRANSFER) {
            return true;
        }
        return sourceAccountId != null
                && destinationAccountId != null
                && !sourceAccountId.equals(destinationAccountId);
    }
}
