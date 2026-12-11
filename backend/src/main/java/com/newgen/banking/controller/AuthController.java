package com.newgen.banking.controller;

import com.newgen.banking.dto.ChangePasswordRequest;
import com.newgen.banking.dto.CustomerSignupRequest;
import com.newgen.banking.dto.EmailOtpSendResponse;
import com.newgen.banking.dto.EmailOtpVerifyResponse;
import com.newgen.banking.dto.LoginRequest;
import com.newgen.banking.dto.LoginResponse;
import com.newgen.banking.dto.SendEmailOtpRequest;
import com.newgen.banking.dto.UserSummaryDto;
import com.newgen.banking.dto.VerifyEmailOtpRequest;
import com.newgen.banking.service.AuthService;
import com.newgen.banking.service.EmailVerificationService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * Authentication endpoints for login, JWT validation, current-user inspection, and logout revocation.
 * Public user signup is intentionally disabled.
 */
@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService authService;
    private final EmailVerificationService emailVerificationService;

    public AuthController(AuthService authService, EmailVerificationService emailVerificationService) {
        this.authService = authService;
        this.emailVerificationService = emailVerificationService;
    }

    @PostMapping("/login")
    public ResponseEntity<LoginResponse> login(@Valid @RequestBody LoginRequest request) {
        return ResponseEntity.ok(authService.login(request));
    }

    @PostMapping("/customer/email-otp/send")
    public ResponseEntity<EmailOtpSendResponse> sendCustomerSignupOtp(
            @Valid @RequestBody SendEmailOtpRequest request) {
        return ResponseEntity.ok(emailVerificationService.sendSignupOtp(request));
    }

    @PostMapping("/customer/email-otp/verify")
    public ResponseEntity<EmailOtpVerifyResponse> verifyCustomerSignupOtp(
            @Valid @RequestBody VerifyEmailOtpRequest request) {
        return ResponseEntity.ok(emailVerificationService.verifySignupOtp(request));
    }

    @PostMapping("/customer/signup")
    public ResponseEntity<LoginResponse> customerSignup(@Valid @RequestBody CustomerSignupRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(authService.customerSignup(request));
    }

    @GetMapping("/me")
    public ResponseEntity<UserSummaryDto> me(Authentication authentication) {
        return ResponseEntity.ok(authService.getCurrentUser(authentication.getName()));
    }

    @GetMapping("/validate")
    public ResponseEntity<Map<String, Object>> validate(Authentication authentication) {
        UserSummaryDto user = authService.getCurrentUser(authentication.getName());
        return ResponseEntity.ok(Map.of(
                "valid", true,
                "user", user
        ));
    }

    @PostMapping("/logout")
    public ResponseEntity<Map<String, String>> logout(Authentication authentication) {
        authService.logout(authentication.getName());
        return ResponseEntity.ok(Map.of("message", "Logged out successfully"));
    }

    @PostMapping("/change-password")
    public ResponseEntity<Map<String, String>> changePassword(
            Authentication authentication,
            @Valid @RequestBody ChangePasswordRequest request) {
        authService.changePassword(authentication.getName(), request);
        return ResponseEntity.ok(Map.of("message", "Password updated successfully."));
    }
}
