package com.newgen.banking.dto;

import jakarta.validation.constraints.NotNull;

/**
 * Request payload to enable or disable an existing user account.
 */
public record UserStatusUpdateRequest(
        @NotNull(message = "Enabled status is required")
        Boolean enabled
) {
}
