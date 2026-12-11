package com.newgen.banking.dto;

import com.newgen.banking.validation.ValidBankEmail;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * Request payload for public customer self-registration.
 * Server-side signup strictly enforces {@code UserRole.CUSTOMER}, email ownership verification,
 * and creates a linked Customer profile.
 */
public record CustomerSignupRequest(
        @NotBlank(message = "Username is required")
        @Size(min = 3, max = 64, message = "Username must be between 3 and 64 characters")
        @Pattern(
                regexp = "^[a-zA-Z0-9._-]+$",
                message = "Username may only contain letters, digits, dots, underscores, and hyphens"
        )
        String username,

        @NotBlank(message = "Full name is required")
        @Size(max = 100, message = "Full name cannot exceed 100 characters")
        String fullName,

        @NotBlank(message = "Email is required")
        @ValidBankEmail
        @Size(max = 150, message = "Email cannot exceed 150 characters")
        String email,

        @Pattern(
                regexp = "^[0-9]{10,15}$",
                message = "Phone must contain 10 to 15 digits"
        )
        String phone,

        @NotBlank(message = "Password is required")
        @Size(min = 8, max = 128, message = "Password must be between 8 and 128 characters")
        String password,

        @NotBlank(message = "Confirm password is required")
        String confirmPassword,

        @NotBlank(message = "Please verify your email address before completing signup")
        String verificationToken
) {
}
