package com.newgen.banking.service;

import com.newgen.banking.dto.EmailOtpSendResponse;
import com.newgen.banking.dto.EmailOtpVerifyResponse;
import com.newgen.banking.dto.SendEmailOtpRequest;
import com.newgen.banking.dto.VerifyEmailOtpRequest;
import com.newgen.banking.entity.EmailVerification;
import com.newgen.banking.entity.NotificationStatus;
import com.newgen.banking.exception.DuplicateResourceException;
import com.newgen.banking.exception.EmailDeliveryException;
import com.newgen.banking.exception.InvalidTransactionException;
import com.newgen.banking.exception.RateLimitException;
import com.newgen.banking.repository.BankUserRepository;
import com.newgen.banking.repository.CustomerRepository;
import com.newgen.banking.repository.EmailVerificationRepository;
import com.newgen.banking.service.AccountOpeningEmailService.NotificationResult;
import com.newgen.banking.validation.BankEmailValidator;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.UUID;

/**
 * Coordinates email ownership verification via 6-digit OTPs before customer self-registration.
 * Enforces strict email validation/normalization, duplicate checks, expiry windows, resend
 * cooldowns, attempt limits, and single-use verification tokens without ever logging OTP values.
 */
@Service
public class EmailVerificationService {

    private static final Logger log = LoggerFactory.getLogger(EmailVerificationService.class);

    public static final long OTP_EXPIRY_MINUTES = 10L;
    public static final long RESEND_COOLDOWN_SECONDS = 60L;
    public static final int MAX_ATTEMPTS = 5;
    public static final long VERIFIED_TOKEN_TTL_MINUTES = 30L;

    private final SecureRandom secureRandom = new SecureRandom();
    private final EmailVerificationRepository emailVerificationRepository;
    private final BankUserRepository bankUserRepository;
    private final CustomerRepository customerRepository;
    private final PasswordEncoder passwordEncoder;
    private final AccountOpeningEmailService emailService;

    public EmailVerificationService(
            EmailVerificationRepository emailVerificationRepository,
            BankUserRepository bankUserRepository,
            CustomerRepository customerRepository,
            PasswordEncoder passwordEncoder,
            AccountOpeningEmailService emailService) {
        this.emailVerificationRepository = emailVerificationRepository;
        this.bankUserRepository = bankUserRepository;
        this.customerRepository = customerRepository;
        this.passwordEncoder = passwordEncoder;
        this.emailService = emailService;
    }

    @Transactional(rollbackFor = Exception.class)
    public EmailOtpSendResponse sendSignupOtp(SendEmailOtpRequest request) {
        String normalizedEmail = validateAndNormalizeEmail(request != null ? request.email() : null);

        if (bankUserRepository.existsByEmailIgnoreCase(normalizedEmail)
                || customerRepository.existsByEmailIgnoreCase(normalizedEmail)) {
            throw new DuplicateResourceException("Email '" + normalizedEmail + "' is already registered");
        }

        LocalDateTime now = LocalDateTime.now();
        EmailVerification record = emailVerificationRepository.findByEmailIgnoreCase(normalizedEmail)
                .orElseGet(EmailVerification::new);

        if (record.getId() != null && record.getLastSentAt() != null) {
            long elapsedSeconds = Duration.between(record.getLastSentAt(), now).getSeconds();
            if (elapsedSeconds >= 0 && elapsedSeconds < RESEND_COOLDOWN_SECONDS) {
                long remaining = RESEND_COOLDOWN_SECONDS - elapsedSeconds;
                throw new RateLimitException(
                        "Please wait " + remaining + " second(s) before requesting a new verification code.",
                        remaining
                );
            }
        }

        String otp = String.format("%06d", secureRandom.nextInt(1_000_000));
        record.setEmail(normalizedEmail);
        record.setOtpHash(passwordEncoder.encode(otp));
        record.setExpiresAt(now.plusMinutes(OTP_EXPIRY_MINUTES));
        record.setLastSentAt(now);
        record.setAttemptCount(0);
        record.setMaxAttempts(MAX_ATTEMPTS);
        record.setVerified(false);
        record.setVerifiedAt(null);
        record.setVerificationToken(null);
        record.setVerificationExpiresAt(null);

        emailVerificationRepository.saveAndFlush(record);

        NotificationResult result = emailService.sendVerificationOtpEmail(
                normalizedEmail, otp, OTP_EXPIRY_MINUTES);
        if (result.status() != NotificationStatus.SENT) {
            log.warn("op=EMAIL_OTP_SEND email={} result=FAILED", BankEmailValidator.maskEmail(normalizedEmail));
            throw new EmailDeliveryException(
                    "Unable to send verification code email. Please verify SMTP mail configuration and try again.");
        }

        log.info("op=EMAIL_OTP_SEND email={} result=SENT", BankEmailValidator.maskEmail(normalizedEmail));
        return new EmailOtpSendResponse(
                "Verification code sent to " + BankEmailValidator.maskEmail(normalizedEmail) + ".",
                BankEmailValidator.maskEmail(normalizedEmail),
                OTP_EXPIRY_MINUTES * 60L,
                RESEND_COOLDOWN_SECONDS
        );
    }

    @Transactional(noRollbackFor = {InvalidTransactionException.class, RateLimitException.class})
    public EmailOtpVerifyResponse verifySignupOtp(VerifyEmailOtpRequest request) {
        String normalizedEmail = validateAndNormalizeEmail(request != null ? request.email() : null);
        String otp = request != null && request.otp() != null ? request.otp().trim() : "";
        if (!otp.matches("^[0-9]{6}$")) {
            throw new InvalidTransactionException("Enter a valid 6-digit verification code.");
        }

        EmailVerification record = emailVerificationRepository.findByEmailIgnoreCase(normalizedEmail)
                .orElseThrow(() -> new InvalidTransactionException(
                        "No active verification code found for this email. Please request a new OTP."));

        LocalDateTime now = LocalDateTime.now();
        if (record.getExpiresAt() == null || now.isAfter(record.getExpiresAt())) {
            throw new InvalidTransactionException(
                    "Verification code has expired. Please request a new OTP.");
        }

        if (record.getAttemptCount() >= record.getMaxAttempts()) {
            throw new RateLimitException(
                    "Maximum verification attempts exceeded. Please request a new OTP.",
                    RESEND_COOLDOWN_SECONDS
            );
        }

        if (!passwordEncoder.matches(otp, record.getOtpHash())) {
            int nextAttempts = record.getAttemptCount() + 1;
            record.setAttemptCount(nextAttempts);
            emailVerificationRepository.saveAndFlush(record);

            int remaining = Math.max(0, record.getMaxAttempts() - nextAttempts);
            log.warn("op=EMAIL_OTP_VERIFY email={} result=FAILED attemptsUsed={}",
                    BankEmailValidator.maskEmail(normalizedEmail), nextAttempts);
            if (remaining == 0) {
                throw new RateLimitException(
                        "Maximum verification attempts exceeded. Please request a new OTP.",
                        RESEND_COOLDOWN_SECONDS
                );
            }
            throw new InvalidTransactionException(
                    "Invalid verification code. " + remaining + " attempt(s) remaining.");
        }

        String token = UUID.randomUUID().toString();
        record.setVerified(true);
        record.setVerifiedAt(now);
        record.setVerificationToken(token);
        record.setVerificationExpiresAt(now.plusMinutes(VERIFIED_TOKEN_TTL_MINUTES));
        // Replace OTP hash so the verified code cannot be replayed
        record.setOtpHash(passwordEncoder.encode(UUID.randomUUID().toString()));
        emailVerificationRepository.saveAndFlush(record);

        log.info("op=EMAIL_OTP_VERIFY email={} result=VERIFIED", BankEmailValidator.maskEmail(normalizedEmail));
        return new EmailOtpVerifyResponse(
                true,
                token,
                VERIFIED_TOKEN_TTL_MINUTES * 60L,
                "Email verified successfully."
        );
    }

    @Transactional(rollbackFor = Exception.class)
    public void consumeVerifiedEmailToken(String normalizedEmail, String verificationToken) {
        if (normalizedEmail == null || normalizedEmail.isBlank()
                || verificationToken == null || verificationToken.isBlank()) {
            throw new InvalidTransactionException(
                    "Please verify your email address with the OTP before completing signup.");
        }

        EmailVerification record = emailVerificationRepository.findByEmailIgnoreCase(normalizedEmail)
                .orElseThrow(() -> new InvalidTransactionException(
                        "Please verify your email address with the OTP before completing signup."));

        LocalDateTime now = LocalDateTime.now();
        if (!record.isVerified()
                || record.getVerificationToken() == null
                || !record.getVerificationToken().equals(verificationToken.trim())
                || record.getVerificationExpiresAt() == null
                || now.isAfter(record.getVerificationExpiresAt())) {
            throw new InvalidTransactionException(
                    "Email verification is invalid or expired. Please verify your email address again.");
        }

        // Consume single-use token upon account creation
        record.setVerificationToken(null);
        record.setVerificationExpiresAt(null);
        emailVerificationRepository.saveAndFlush(record);
    }

    private String validateAndNormalizeEmail(String rawEmail) {
        if (!BankEmailValidator.isValidEmail(rawEmail)) {
            throw new InvalidTransactionException("Enter a valid email address");
        }
        return BankEmailValidator.normalizeEmail(rawEmail);
    }
}
