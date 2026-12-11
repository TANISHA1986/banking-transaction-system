package com.newgen.banking.service;

import com.newgen.banking.dto.ChangePasswordRequest;
import com.newgen.banking.dto.CustomerSignupRequest;
import com.newgen.banking.dto.LoginRequest;
import com.newgen.banking.dto.LoginResponse;
import com.newgen.banking.dto.UserSummaryDto;
import com.newgen.banking.entity.BankUser;
import com.newgen.banking.entity.Customer;
import com.newgen.banking.entity.UserRole;
import com.newgen.banking.exception.DuplicateResourceException;
import com.newgen.banking.repository.BankUserRepository;
import com.newgen.banking.repository.CustomerRepository;
import com.newgen.banking.security.JwtService;
import com.newgen.banking.validation.BankEmailValidator;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.DisabledException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Locale;

/**
 * Handles credential verification, public customer signup, JWT issuance,
 * current-user inspection, and server-side token revocation.
 */
@Service
public class AuthService {

    private static final Logger log = LoggerFactory.getLogger(AuthService.class);

    private final AuthenticationManager authenticationManager;
    private final BankUserRepository bankUserRepository;
    private final CustomerRepository customerRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final EmailVerificationService emailVerificationService;

    public AuthService(
            AuthenticationManager authenticationManager,
            BankUserRepository bankUserRepository,
            CustomerRepository customerRepository,
            PasswordEncoder passwordEncoder,
            JwtService jwtService,
            EmailVerificationService emailVerificationService) {
        this.authenticationManager = authenticationManager;
        this.bankUserRepository = bankUserRepository;
        this.customerRepository = customerRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.emailVerificationService = emailVerificationService;
    }

    @Transactional(readOnly = true)
    public LoginResponse login(LoginRequest request) {
        String normalizedUsername = request.username().trim().toLowerCase(Locale.ROOT);
        String prevOp = MDC.get("op");
        MDC.put("op", "AUTH_LOGIN");
        try {
            try {
                authenticationManager.authenticate(
                        new UsernamePasswordAuthenticationToken(normalizedUsername, request.password()));
            } catch (AuthenticationException ex) {
                log.warn("op=AUTH_LOGIN username={} result=FAILED reason=INVALID_OR_DISABLED_CREDENTIALS",
                        normalizedUsername);
                throw new BadCredentialsException("Invalid username or password");
            }

            BankUser user = bankUserRepository.findByUsernameIgnoreCase(normalizedUsername)
                    .orElseThrow(() -> new BadCredentialsException("Invalid username or password"));

            if (user.getRole() == UserRole.CUSTOMER && !user.isEmailVerified()) {
                log.warn("op=AUTH_LOGIN username={} result=REJECTED reason=EMAIL_NOT_VERIFIED",
                        user.getUsername());
                throw new DisabledException("Email verification is required before signing in.");
            }

            String token = jwtService.generateToken(user);
            Instant expiresAt = jwtService.extractExpiration(token);
            log.info("op=AUTH_LOGIN username={} role={} result=SUCCESS", user.getUsername(), user.getRole());
            return new LoginResponse(token, "Bearer", expiresAt, UserSummaryDto.from(user));
        } finally {
            restoreOpMdc(prevOp);
        }
    }

    @Transactional(rollbackFor = Exception.class)
    public LoginResponse customerSignup(CustomerSignupRequest request) {
        if (request.confirmPassword() == null || !request.password().equals(request.confirmPassword())) {
            log.warn("op=AUTH_CUSTOMER_SIGNUP username={} result=REJECTED reason=PASSWORD_MISMATCH",
                    request.username() != null ? request.username().trim().toLowerCase(Locale.ROOT) : "UNKNOWN");
            throw new IllegalArgumentException("Passwords do not match.");
        }
        String normalizedUsername = request.username().trim().toLowerCase(Locale.ROOT);
        String normalizedFullName = request.fullName().trim();
        if (!BankEmailValidator.isValidEmail(request.email())) {
            throw new IllegalArgumentException("Enter a valid email address");
        }
        String normalizedEmail = BankEmailValidator.normalizeEmail(request.email());
        String normalizedPhone = (request.phone() == null || request.phone().isBlank())
                ? null
                : request.phone().trim();

        if (bankUserRepository.existsByUsernameIgnoreCase(normalizedUsername)) {
            throw new DuplicateResourceException("Username '" + normalizedUsername + "' already exists");
        }
        if (bankUserRepository.existsByEmailIgnoreCase(normalizedEmail)) {
            throw new DuplicateResourceException("Email '" + normalizedEmail + "' is already registered");
        }
        // Account-takeover prevention: public signup must never attach to a pre-existing Customer profile.
        if (customerRepository.existsByEmailIgnoreCase(normalizedEmail)) {
            log.warn("op=AUTH_CUSTOMER_SIGNUP email={} result=REJECTED reason=EXISTING_CUSTOMER_TAKEOVER_GUARD",
                    BankEmailValidator.maskEmail(normalizedEmail));
            throw new DuplicateResourceException(
                    "A customer profile with email '" + normalizedEmail
                            + "' already exists. Please contact a BankCore administrator to link portal access.");
        }

        // Enforce email ownership verification before persisting customer or portal account.
        emailVerificationService.consumeVerifiedEmailToken(normalizedEmail, request.verificationToken());

        Customer customer = new Customer();
        customer.setFullName(normalizedFullName);
        customer.setEmail(normalizedEmail);
        customer.setPhone(normalizedPhone);
        Customer savedCustomer = customerRepository.save(customer);

        BankUser user = new BankUser();
        user.setUsername(normalizedUsername);
        user.setFullName(normalizedFullName);
        user.setEmail(normalizedEmail);
        user.setPasswordHash(passwordEncoder.encode(request.password()));
        user.setRole(UserRole.CUSTOMER);
        user.setCustomer(savedCustomer);
        user.setEnabled(true);
        user.setEmailVerified(true);
        user.setTokenVersion(1L);
        BankUser savedUser = bankUserRepository.save(user);

        String token = jwtService.generateToken(savedUser);
        Instant expiresAt = jwtService.extractExpiration(token);
        log.info("op=AUTH_CUSTOMER_SIGNUP username={} customerId={} role=CUSTOMER result=SUCCESS",
                savedUser.getUsername(), savedCustomer.getId());
        return new LoginResponse(token, "Bearer", expiresAt, UserSummaryDto.from(savedUser));
    }

    @Transactional
    public void logout(String username) {
        if (username == null || username.isBlank()) {
            return;
        }
        bankUserRepository.findByUsernameIgnoreCase(username.trim())
                .ifPresent(user -> {
                    user.setTokenVersion(user.getTokenVersion() + 1L);
                    bankUserRepository.save(user);
                    log.info("op=AUTH_LOGOUT username={} role={} result=SUCCESS",
                            user.getUsername(), user.getRole());
                });
    }

    @Transactional(readOnly = true)
    public UserSummaryDto getCurrentUser(String username) {
        BankUser user = bankUserRepository.findByUsernameIgnoreCase(username)
                .orElseThrow(() -> new BadCredentialsException("Authenticated user not found"));
        return UserSummaryDto.from(user);
    }

    @Transactional(rollbackFor = Exception.class)
    public void changePassword(String username, ChangePasswordRequest request) {
        if (request == null || request.confirmPassword() == null
                || !request.newPassword().equals(request.confirmPassword())) {
            log.warn("op=AUTH_CHANGE_PASSWORD username={} result=REJECTED reason=PASSWORD_MISMATCH",
                    username != null ? username.trim().toLowerCase(Locale.ROOT) : "UNKNOWN");
            throw new IllegalArgumentException("Passwords do not match.");
        }

        String normalizedUsername = username != null ? username.trim().toLowerCase(Locale.ROOT) : "";
        BankUser user = bankUserRepository.findByUsernameIgnoreCase(normalizedUsername)
                .orElseThrow(() -> new BadCredentialsException("Authenticated user not found"));

        if (!passwordEncoder.matches(request.currentPassword(), user.getPasswordHash())) {
            log.warn("op=AUTH_CHANGE_PASSWORD username={} result=FAILED reason=INVALID_CURRENT_PASSWORD",
                    user.getUsername());
            throw new com.newgen.banking.exception.InvalidTransactionException("Current password is incorrect.");
        }

        if (request.currentPassword().equals(request.newPassword())) {
            throw new IllegalArgumentException("New password must be different from your current password.");
        }

        user.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        bankUserRepository.save(user);
        log.info("op=AUTH_CHANGE_PASSWORD username={} role={} result=SUCCESS",
                user.getUsername(), user.getRole());
    }

    private static void restoreOpMdc(String prevOp) {
        if (prevOp == null) {
            MDC.remove("op");
        } else {
            MDC.put("op", prevOp);
        }
    }
}
