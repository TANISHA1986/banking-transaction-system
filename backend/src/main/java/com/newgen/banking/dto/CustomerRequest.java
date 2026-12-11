package com.newgen.banking.dto;

import com.newgen.banking.validation.ValidBankEmail;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * Request payload for creating a customer.
 */
public record CustomerRequest(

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
        String phone
) {
}
