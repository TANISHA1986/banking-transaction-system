package com.newgen.banking.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Admin payload when rejecting a customer's account opening request.
 */
public record RejectAccountRequestPayload(
        @NotBlank(message = "Rejection reason is required")
        @Size(min = 3, max = 500, message = "Rejection reason must be between 3 and 500 characters")
        String rejectionReason
) {
}
