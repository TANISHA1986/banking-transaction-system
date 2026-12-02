package com.newgen.banking.dto;

import com.newgen.banking.entity.AccountType;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;

/**
 * Request payload for an authenticated {@code CUSTOMER} opening an account under their own profile.
 * Customer identity is derived exclusively from the authenticated security context.
 */
public record CustomerOpenAccountRequest(
        @NotNull(message = "Account type is required")
        AccountType accountType,

        @DecimalMin(value = "0.00", inclusive = true, message = "Initial balance cannot be negative")
        @Digits(integer = 17, fraction = 2, message = "Initial balance must have at most 17 integer digits and 2 decimal places")
        BigDecimal initialBalance
) {
}
