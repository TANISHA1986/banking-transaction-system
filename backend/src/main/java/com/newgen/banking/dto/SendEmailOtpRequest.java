package com.newgen.banking.dto;

import com.newgen.banking.validation.ValidBankEmail;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Request payload to issue or resend a 6-digit email verification OTP.
 */
public record SendEmailOtpRequest(
        @NotBlank(message = "Email is required")
        @ValidBankEmail
        @Size(max = 150, message = "Email cannot exceed 150 characters")
        String email
) {
}
