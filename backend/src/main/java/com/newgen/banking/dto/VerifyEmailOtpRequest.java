package com.newgen.banking.dto;

import com.newgen.banking.validation.ValidBankEmail;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * Request payload to verify a 6-digit email ownership OTP.
 */
public record VerifyEmailOtpRequest(
        @NotBlank(message = "Email is required")
        @ValidBankEmail
        @Size(max = 150, message = "Email cannot exceed 150 characters")
        String email,

        @NotBlank(message = "Verification code is required")
        @Pattern(regexp = "^[0-9]{6}$", message = "Enter a valid 6-digit verification code")
        String otp
) {
}
