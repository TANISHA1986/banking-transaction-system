package com.newgen.banking.dto;

import java.time.Instant;

/**
 * Authentication response issuing a short-lived signed JWT bearer token.
 */
public record LoginResponse(
        String token,
        String tokenType,
        Instant expiresAt,
        UserSummaryDto user
) {
}
