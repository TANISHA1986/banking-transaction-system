package com.newgen.banking.dto;

import com.newgen.banking.entity.BankUser;
import com.newgen.banking.entity.UserRole;

import java.time.LocalDateTime;

/**
 * Sanitized user projection that never exposes password hashes or token secrets.
 */
public record UserSummaryDto(
        Long id,
        String username,
        String fullName,
        String email,
        UserRole role,
        boolean enabled,
        Long customerId,
        LocalDateTime createdAt
) {
    public UserSummaryDto(
            Long id,
            String username,
            String fullName,
            String email,
            UserRole role,
            boolean enabled,
            LocalDateTime createdAt) {
        this(id, username, fullName, email, role, enabled, null, createdAt);
    }

    public static UserSummaryDto from(BankUser user) {
        return new UserSummaryDto(
                user.getId(),
                user.getUsername(),
                user.getFullName(),
                user.getEmail(),
                user.getRole(),
                user.isEnabled(),
                user.getCustomer() != null ? user.getCustomer().getId() : null,
                user.getCreatedAt()
        );
    }
}
