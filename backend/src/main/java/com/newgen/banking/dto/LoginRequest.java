package com.newgen.banking.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Request payload for authenticating an administrator or operator.
 */
public record LoginRequest(
        @NotBlank(message = "Username is required")
        @Size(max = 64, message = "Username cannot exceed 64 characters")
        String username,

        @NotBlank(message = "Password is required")
        @Size(max = 128, message = "Password cannot exceed 128 characters")
        String password
) {
}
