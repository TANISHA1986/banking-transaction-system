package com.newgen.banking.dto;

import com.newgen.banking.entity.AccountStatus;
import jakarta.validation.constraints.NotNull;

/**
 * Request payload for updating the operational status of a bank account
 * ({@code ACTIVE}, {@code INACTIVE}, or {@code FROZEN}).
 */
public record AccountStatusUpdateRequest(

        @NotNull(message = "Account status is required")
        AccountStatus status
) {
}
