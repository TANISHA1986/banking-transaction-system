package com.newgen.banking.dto;

/**
 * Response returned upon successful email OTP verification with a single-use signup verification token.
 */
public record EmailOtpVerifyResponse(
        boolean verified,
        String verificationToken,
        long expiresInSeconds,
        String message
) {
}
