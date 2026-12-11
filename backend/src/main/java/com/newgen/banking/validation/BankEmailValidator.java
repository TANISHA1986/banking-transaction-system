package com.newgen.banking.validation;

import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;

import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Shared email normalization and strict format validator rejecting incomplete domains (e.g. user@gmail),
 * missing local parts (@gmail.com), missing @ (user.com), and trailing/consecutive dots.
 */
public class BankEmailValidator implements ConstraintValidator<ValidBankEmail, String> {

    private static final Pattern STRICT_EMAIL_PATTERN = Pattern.compile(
            "^[A-Za-z0-9](?:[A-Za-z0-9._%+-]*[A-Za-z0-9])?@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*\\.[A-Za-z]{2,}$"
    );

    @Override
    public boolean isValid(String value, ConstraintValidatorContext context) {
        if (value == null || value.isBlank()) {
            return true; // @NotBlank owns null/blank handling
        }
        return isValidEmail(value);
    }

    public static boolean isValidEmail(String raw) {
        if (raw == null) {
            return false;
        }
        String trimmed = raw.trim();
        if (trimmed.isEmpty() || trimmed.length() > 150) {
            return false;
        }
        if (trimmed.contains("..") || trimmed.chars().anyMatch(Character::isWhitespace)) {
            return false;
        }
        return STRICT_EMAIL_PATTERN.matcher(trimmed).matches();
    }

    public static String normalizeEmail(String raw) {
        return raw == null ? null : raw.trim().toLowerCase(Locale.ROOT);
    }

    public static String maskEmail(String email) {
        if (email == null || !email.contains("@")) {
            return "***";
        }
        int at = email.indexOf('@');
        if (at <= 1) {
            return "***" + email.substring(at);
        }
        return email.charAt(0) + "***" + email.substring(at);
    }
}
