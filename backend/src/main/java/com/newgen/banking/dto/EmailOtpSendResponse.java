package com.newgen.banking.dto;

/**
 * Safe API response after sending an email verification OTP (never includes the OTP itself).
 */
public record EmailOtpSendResponse(
        String message,
        String maskedEmail,
        long expiresInSeconds,
        long resendCooldownSeconds
) {
}
