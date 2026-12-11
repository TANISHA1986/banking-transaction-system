package com.newgen.banking.service;

import com.newgen.banking.dto.ChangePasswordRequest;
import com.newgen.banking.dto.CreateUserRequest;
import com.newgen.banking.dto.CustomerSignupRequest;
import com.newgen.banking.dto.LoginRequest;
import com.newgen.banking.dto.LoginResponse;
import com.newgen.banking.dto.UserSummaryDto;
import com.newgen.banking.entity.BankUser;
import com.newgen.banking.entity.Customer;
import com.newgen.banking.entity.UserRole;
import com.newgen.banking.exception.DuplicateResourceException;
import com.newgen.banking.exception.InvalidTransactionException;
import com.newgen.banking.repository.BankUserRepository;
import com.newgen.banking.repository.CustomerRepository;
import com.newgen.banking.security.JwtService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.time.Instant;
import java.time.LocalDateTime;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AuthServiceAndAdminUserServiceTest {

    @Mock
    private BankUserRepository bankUserRepository;

    @Mock
    private CustomerRepository customerRepository;

    @Mock
    private AuthenticationManager authenticationManager;

    @Mock
    private JwtService jwtService;

    @Mock
    private EmailVerificationService emailVerificationService;

    private final PasswordEncoder passwordEncoder = new BCryptPasswordEncoder();

    @Test
    void createUser_ShouldHashPasswordWithBcryptAndCreateOperator() {
        AdminUserService adminUserService =
                new AdminUserService(bankUserRepository, customerRepository, passwordEncoder);
        when(bankUserRepository.existsByUsernameIgnoreCase("ops.teller")).thenReturn(false);
        when(bankUserRepository.existsByEmailIgnoreCase("teller@bankcore.local")).thenReturn(false);
        when(bankUserRepository.save(any(BankUser.class))).thenAnswer(inv -> {
            BankUser u = inv.getArgument(0);
            u.setId(7L);
            u.setCreatedAt(LocalDateTime.now());
            return u;
        });

        UserSummaryDto created = adminUserService.createUser(
                new CreateUserRequest(
                        "Ops.Teller",
                        "Meera Joshi",
                        "TELLER@BankCore.local",
                        "StrongPass#2026",
                        "StrongPass#2026",
                        UserRole.OPERATOR
                ),
                "admin"
        );

        ArgumentCaptor<BankUser> captor = ArgumentCaptor.forClass(BankUser.class);
        verify(bankUserRepository).save(captor.capture());
        BankUser persisted = captor.getValue();

        assertEquals("ops.teller", created.username());
        assertEquals(UserRole.OPERATOR, created.role());
        assertNotEquals("StrongPass#2026", persisted.getPasswordHash());
        assertTrue(passwordEncoder.matches("StrongPass#2026", persisted.getPasswordHash()));
    }

    @Test
    void createUser_ShouldRejectDuplicateUsername() {
        AdminUserService adminUserService =
                new AdminUserService(bankUserRepository, customerRepository, passwordEncoder);
        when(bankUserRepository.existsByUsernameIgnoreCase("dup")).thenReturn(true);

        assertThrows(DuplicateResourceException.class, () ->
                adminUserService.createUser(
                        new CreateUserRequest("dup", "Dup User", "dup@bankcore.local",
                                "Password#1", "Password#1", UserRole.OPERATOR),
                        "admin"));

        assertThrows(IllegalArgumentException.class, () ->
                adminUserService.createUser(
                        new CreateUserRequest("bad.pwd", "Mismatch User", "mismatch@bankcore.local",
                                "Password#1", "Different#2", UserRole.ADMIN),
                        "admin"));
    }

    @Test
    void changePassword_ShouldValidateCurrentAndConfirmPasswordAndHashWithBcrypt() {
        AuthService authService = new AuthService(
                authenticationManager, bankUserRepository, customerRepository, passwordEncoder, jwtService, emailVerificationService);
        BankUser admin = buildUser(1L, "admin", UserRole.ADMIN, 1L);
        admin.setPasswordHash(passwordEncoder.encode("CurrentPass#2026"));

        assertThrows(IllegalArgumentException.class, () ->
                authService.changePassword("admin",
                        new ChangePasswordRequest("CurrentPass#2026", "NewSecret#2026", "Mismatch#2026")));

        when(bankUserRepository.findByUsernameIgnoreCase("admin")).thenReturn(Optional.of(admin));
        assertThrows(InvalidTransactionException.class, () ->
                authService.changePassword("admin",
                        new ChangePasswordRequest("WrongPass#999", "NewSecret#2026", "NewSecret#2026")));

        when(bankUserRepository.save(any(BankUser.class))).thenAnswer(inv -> inv.getArgument(0));
        authService.changePassword("admin",
                new ChangePasswordRequest("CurrentPass#2026", "NewSecret#2026", "NewSecret#2026"));

        assertTrue(passwordEncoder.matches("NewSecret#2026", admin.getPasswordHash()));
        assertFalse(passwordEncoder.matches("CurrentPass#2026", admin.getPasswordHash()));
        verify(bankUserRepository).save(admin);
    }

    @Test
    void updateUserStatus_ShouldIncrementTokenVersionWhenDisablingAndPreventSelfDisable() {
        AdminUserService adminUserService =
                new AdminUserService(bankUserRepository, customerRepository, passwordEncoder);
        BankUser operator = buildUser(3L, "op1", UserRole.OPERATOR, 2L);
        when(bankUserRepository.findById(3L)).thenReturn(Optional.of(operator));
        when(bankUserRepository.save(any(BankUser.class))).thenAnswer(inv -> inv.getArgument(0));

        UserSummaryDto updated = adminUserService.updateUserStatus(3L, false, "admin");
        assertFalse(updated.enabled());
        assertEquals(3L, operator.getTokenVersion());

        BankUser admin = buildUser(1L, "admin", UserRole.ADMIN, 1L);
        when(bankUserRepository.findById(1L)).thenReturn(Optional.of(admin));
        assertThrows(InvalidTransactionException.class,
                () -> adminUserService.updateUserStatus(1L, false, "admin"));
    }

    @Test
    void loginAndLogout_ShouldIssueJwtAndIncrementTokenVersionOnLogout() {
        AuthService authService = new AuthService(
                authenticationManager, bankUserRepository, customerRepository, passwordEncoder, jwtService, emailVerificationService);
        BankUser admin = buildUser(1L, "admin", UserRole.ADMIN, 1L);

        when(authenticationManager.authenticate(any(UsernamePasswordAuthenticationToken.class)))
                .thenReturn(new UsernamePasswordAuthenticationToken("admin", null));
        when(bankUserRepository.findByUsernameIgnoreCase("admin")).thenReturn(Optional.of(admin));
        when(jwtService.generateToken(admin)).thenReturn("signed.jwt.token");
        when(jwtService.extractExpiration("signed.jwt.token")).thenReturn(Instant.now().plusSeconds(3600));

        LoginResponse response = authService.login(new LoginRequest("ADMIN", "secret123"));
        assertEquals("Bearer", response.tokenType());
        assertEquals("signed.jwt.token", response.token());
        assertEquals(UserRole.ADMIN, response.user().role());

        authService.logout("admin");
        assertEquals(2L, admin.getTokenVersion());
        verify(bankUserRepository).save(admin);
    }

    @Test
    void login_ShouldThrowBadCredentials_WhenAuthenticationFails() {
        AuthService authService = new AuthService(
                authenticationManager, bankUserRepository, customerRepository, passwordEncoder, jwtService, emailVerificationService);
        when(authenticationManager.authenticate(any()))
                .thenThrow(new BadCredentialsException("Bad credentials"));

        assertThrows(BadCredentialsException.class,
                () -> authService.login(new LoginRequest("admin", "wrong")));
    }

    @Test
    void customerSignup_ShouldCreateLinkedCustomerAndRejectExistingCustomerEmail() {
        AuthService authService = new AuthService(
                authenticationManager, bankUserRepository, customerRepository, passwordEncoder, jwtService, emailVerificationService);

        when(bankUserRepository.existsByUsernameIgnoreCase("ananya.rao")).thenReturn(false);
        when(bankUserRepository.existsByEmailIgnoreCase("ananya@example.com")).thenReturn(false);
        when(customerRepository.existsByEmailIgnoreCase("ananya@example.com")).thenReturn(false);
        when(customerRepository.save(any(Customer.class))).thenAnswer(inv -> {
            Customer c = inv.getArgument(0);
            c.setId(44L);
            return c;
        });
        when(bankUserRepository.save(any(BankUser.class))).thenAnswer(inv -> {
            BankUser u = inv.getArgument(0);
            u.setId(88L);
            u.setCreatedAt(LocalDateTime.now());
            return u;
        });
        when(jwtService.generateToken(any(BankUser.class))).thenReturn("customer.jwt.token");
        when(jwtService.extractExpiration("customer.jwt.token")).thenReturn(Instant.now().plusSeconds(3600));

        LoginResponse signup = authService.customerSignup(new CustomerSignupRequest(
                "Ananya.Rao", "Ananya Rao", "Ananya@Example.com", "9876543210",
                "CustSecret#2026", "CustSecret#2026", "verify-tok-1"));

        assertEquals(UserRole.CUSTOMER, signup.user().role());
        assertEquals(44L, signup.user().customerId());
        assertEquals("customer.jwt.token", signup.token());
        verify(emailVerificationService).consumeVerifiedEmailToken("ananya@example.com", "verify-tok-1");

        // Mismatched confirm password must be rejected before touching database
        assertThrows(IllegalArgumentException.class, () -> authService.customerSignup(
                new CustomerSignupRequest("mismatch", "Mismatch User", "mismatch@example.com", "9999999998",
                        "Secret#2026", "Different#2026", "verify-tok-2")));

        // Existing customer email in `customers` must be blocked from public signup takeover
        when(bankUserRepository.existsByUsernameIgnoreCase("attacker")).thenReturn(false);
        when(bankUserRepository.existsByEmailIgnoreCase("seeded@example.com")).thenReturn(false);
        when(customerRepository.existsByEmailIgnoreCase("seeded@example.com")).thenReturn(true);

        assertThrows(DuplicateResourceException.class, () -> authService.customerSignup(
                new CustomerSignupRequest("attacker", "Attacker", "seeded@example.com", "9999999999",
                        "Secret#2026", "Secret#2026", "verify-tok-3")));

        // Unverified CUSTOMER login must be blocked
        BankUser unverifiedCustomer = buildUser(90L, "unverified.cust", UserRole.CUSTOMER, 1L);
        unverifiedCustomer.setEmailVerified(false);
        when(authenticationManager.authenticate(any(UsernamePasswordAuthenticationToken.class)))
                .thenReturn(new UsernamePasswordAuthenticationToken("unverified.cust", null));
        when(bankUserRepository.findByUsernameIgnoreCase("unverified.cust"))
                .thenReturn(Optional.of(unverifiedCustomer));
        assertThrows(org.springframework.security.authentication.DisabledException.class, () ->
                authService.login(new LoginRequest("unverified.cust", "Secret#2026")));
    }

    private BankUser buildUser(Long id, String username, UserRole role, long tokenVersion) {
        BankUser user = new BankUser();
        user.setId(id);
        user.setUsername(username);
        user.setFullName("Test User");
        user.setEmail(username + "@bankcore.local");
        user.setPasswordHash("hashed");
        user.setRole(role);
        user.setEnabled(true);
        user.setEmailVerified(true);
        user.setTokenVersion(tokenVersion);
        return user;
    }
}
